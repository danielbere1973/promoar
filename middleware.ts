import { NextRequest, NextResponse } from 'next/server'
import { getToken } from 'next-auth/jwt'
import { createBotSignalNonce, verifyBotSignalNonce } from '@/lib/botNonce'

// Rutas completamente públicas
const PUBLIC_PATHS = [
  '/login',
  '/registro',
  '/recuperar',
  '/nueva-password',
  '/verificar',
  '/explorar',
  '/api/auth', // Crucial para NextAuth
  '/api/registro',
  '/api/recuperar',
  '/api/nueva-password',
  '/api/promos',
  '/api/search',
  '/api/categories',
  '/api/public',
  '/api/precios',
  '/api/internal',
  // Warm job de snapshots: auth propia (Bearer VTEX_SESSION_SECRET o sesión
  // ADMIN) en app/api/admin/snapshots/warm/route.ts — necesita quedar fuera del
  // gate de sesión de este middleware para que el trigger fire-and-forget
  // post-scraping (solo manda el header Bearer) no sea redirigido a /login.
  '/api/admin/snapshots/warm',
  // Auth propia (Bearer VTEX_SESSION_SECRET o sesión ADMIN) en
  // app/api/admin/scrape/route.ts — mismo motivo que snapshots/warm arriba:
  // llamados server-to-server internos (save-promos/run-scraper internal)
  // no tienen cookie de sesión y quedaban redirigidos a /login (17/9/2026).
  '/api/admin/scrape',
  // Webhook de Resend (eventos delivered/opened/clicked/bounced) — llamado
  // server-to-server por Resend, sin cookie de sesión. Auth propia vía firma
  // Svix (RESEND_WEBHOOK_SECRET) dentro de app/api/webhooks/resend/route.ts.
  '/api/webhooks',
  '/api/r',
  '/api/track',
  '/promos',
  '/precios',
  '/favicon.ico',
  '/sitemap.xml',
  '/sitemap',
  '/robots.txt',
  '/terminos',
  '/privacidad',
  '/contacto',
  '/quienes-somos',
  '/prototypes',
  '/api/contacto',
  '/comercios',
  '/bancos',
  '/finanzas',
  '/api/finanzas',
  '/api/push',
  '/api/events',
  '/api/site-config',
  // Resuelve el popup de campaña para visitantes sin sesión (PromoPopup.tsx).
  // Sin esto, el middleware redirigía a /login (HTML, no JSON) y el fetch
  // fallaba en silencio — el popup nunca llegaba a abrirse para deslogueados.
  '/api/popups/active',
  '/api/og',
  // Endpoint público (sin sesión) que consumen PromoPopup.tsx y
  // DynamicAdBanner.tsx — ver memoria "popup_middleware_fix": si falta acá,
  // el middleware redirige a /login (HTML) para visitantes sin sesión y el
  // fetch del cliente falla en silencio.
  '/api/popups/active',
  '/api/banners/active',
  '/ahorro_interactivo',
  '/ahorro-interactivo',
  // Trampa de honeypot (link oculto en fichas de detalle, nofollow +
  // disallow en robots.txt) y endpoint de aviso de huella de bot — ambos
  // manejados directo acá en el middleware (ver más abajo) porque necesitan
  // leer/escribir `bannedIps`, que vive en memoria del Edge Runtime y no es
  // compartible con un Route Handler normal (Node runtime aparte).
  '/api/internal/trap',
  '/api/bot-signal',
  '/api/bot-signal/nonce',
  '/api/internal/bot-stats',
]

// Rutas solo para ADMIN
const ADMIN_PATHS = ['/admin', '/api/admin']

// Crawlers de buscadores que sí queremos indexando el sitio (SEO), a diferir del
// resto de tráfico extranjero — estos no deben bloquearse pese a no ser de Argentina.
// Incluye toda la familia de Google (Googlebot, Google-InspectionTool de Search Console,
// Storebot-Google de Shopping, GoogleOther, Google-Extended, Lighthouse) y Applebot.
// Bing/Yandex/DuckDuckGo se sacaron el 21/7/2026: aportan tráfico marginal en Argentina
// pero sus crawlers (IPs Microsoft/Azure datacenter) despertaban Neon en cada hit a
// /promos/[slug] y /comercios/[slug] con UA que el rate-limit clasificaba como humano.
const ALLOWED_BOT_UA = /googlebot|google-|googleother|-google|chrome-lighthouse|applebot/i

// ── Verificación de IP para bots permitidos (29/12/2026) ───────────────────
// ALLOWED_BOT_UA solo mira el header User-Agent, que el cliente declara sin
// ninguna prueba — cualquier scraper puede mandar
// "Mozilla/5.0 (compatible; Googlebot/2.1; ...)" sin ser Google y así saltarse
// el geo-block completo (detectado 29/12/2026: tráfico de Europa/Asia en GA
// con patrón de scraping — 0s de engagement, sin scroll — que solo podía haber
// pasado el 403 declarándose como uno de estos bots). Google/Apple no dan una
// forma de validar esto en el Edge Runtime sin DNS (no disponible acá), así
// que se valida contra los bloques de IP publicados de cada uno. Cualquier
// request cuyo UA diga ser uno de estos bots pero cuya IP no caiga en su
// rango real se trata como impostor (sigue el camino normal del geo-block).
// Bloques:
// - 66.249.64.0/19: rango principal de Googlebot (confirmado por captura de
//   Vercel Bot Management 29/12/2026 — todas las IPs verificadas de Google
//   caen acá).
// - 17.0.0.0/8: todo el rango de Apple, usado por Applebot.
function ipToInt(ip: string): number | null {
  const parts = ip.split('.').map(Number)
  if (parts.length !== 4 || parts.some(p => Number.isNaN(p) || p < 0 || p > 255)) return null
  return ((parts[0] << 24) >>> 0) + (parts[1] << 16) + (parts[2] << 8) + parts[3]
}

function ipInCidr(ip: string, cidr: string): boolean {
  const [range, bitsStr] = cidr.split('/')
  const bits = Number(bitsStr)
  const ipInt = ipToInt(ip)
  const rangeInt = ipToInt(range)
  if (ipInt === null || rangeInt === null) return false
  const mask = bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0
  return (ipInt & mask) === (rangeInt & mask)
}

const GOOGLEBOT_CIDRS = ['66.249.64.0/19']
const APPLEBOT_CIDRS = ['17.0.0.0/8']

function isVerifiedBotIp(userAgent: string, ip: string): boolean {
  if (ip === 'unknown') return false
  if (/applebot/i.test(userAgent)) {
    return APPLEBOT_CIDRS.some(cidr => ipInCidr(ip, cidr))
  }
  // googlebot, google-, googleother, -google, chrome-lighthouse (Lighthouse
  // corre vía PageSpeed Insights, infraestructura de Google) — todos bajo el
  // mismo rango verificado.
  return GOOGLEBOT_CIDRS.some(cidr => ipInCidr(ip, cidr))
}

// ── INSTRUMENTACIÓN TEMPORAL RFC-003 (18-19/7/2026) ──────────────────────────
// Objetivo: medir distribución real de tráfico por ruta pública SSR antes de decidir
// dónde extender el cache de RFC-002. Solo logging, no cambia rate-limit ni caché ni
// lógica de negocio. Borrar este bloque (y su único console.log) una vez capturada
// la ventana de datos — no es instrumentación permanente.
// `likelyPrisma` es una heurística estática por prefijo de ruta (no una medición real:
// el middleware corre en Edge, antes del render, y no puede observar si la page terminó
// pegándole a Prisma) — sirve para separar de entrada rutas candidatas de las que no.
const TRAFFIC_DEBUG_PREFIXES = ['/promos/', '/comercios/', '/bancos/', '/precios', '/finanzas', '/api/promos', '/api/search']
function likelyPrisma(pathname: string): boolean {
  return pathname.startsWith('/promos/') || pathname.startsWith('/comercios/') || pathname.startsWith('/bancos/')
    || pathname.startsWith('/api/promos') || pathname.startsWith('/api/search')
}
// ──────────────────────────────────────────────────────────────────────────────

// Rate-limit en memoria por IP para rutas SSR pesadas (cada hit a un slug nuevo dispara
// una query a Neon). Best-effort: el Edge Runtime de Vercel puede tener múltiples instancias,
// así que esto no bloquea 100% un ataque distribuido, pero frena scrapers de una sola IP
// recorriendo el catálogo secuencialmente (caso real detectado 17/7/2026 — 2 IPs de AR
// haciendo ~2500 requests/día a /promos/[slug] y /comercios/[slug], manteniendo Neon sin
// idle toda la noche; luego se detectaron IPs adicionales con el mismo patrón el mismo día).
// Límite bajado a 15/min (de 40) tras confirmar cadencia de ~1 request/seg sostenida sin
// pausas — muy por encima de lo que genera un usuario navegando la grilla/detalle a mano.
const RATE_LIMITED_PREFIXES = ['/promos/', '/comercios/', '/api/promos', '/api/search']
// Fichas de detalle individuales (/promos/[slug], /comercios/[slug]): ningún
// usuario real navega 10+ fichas de detalle distintas por minuto a mano.
// Bajado de 60 a 10 el 27/12/2026 tras detectar un scraper con UA de Chrome
// real (headless) rotando IPs con geo-IP de Vercel no distinguible de AR,
// manteniendo Neon despierto toda la noche con "cache-miss" sostenido en
// fichas distintas y rebote 100%/tiempo nulo en GA.
const RATE_LIMITED_DETAIL_PREFIXES = ['/promos/', '/comercios/']
const RATE_LIMIT_WINDOW_MS = 60_000

// ── LOG TEMPORAL 24H cache hit/miss por IP+UA+slug (27/12/2026, sacar después) ──
// Pablo pidió saber cuántas visitas del bot detectado llegan a pegarle a Neon.
// El middleware (acá) corre en CADA request real, incluso cuando la página
// terminó sirviéndose desde el caché estático de Next.js (generateStaticParams +
// revalidate=false) — por eso es el único lugar donde se puede ver IP/UA sin
// forzar /promos/[slug] ni /comercios/[slug] a dynamic rendering (leer
// headers()/IP dentro de esas páginas rompería su SSG/ISR, exactamente lo que
// "no tocar el caché ya generado" pide evitar). El propio hit/miss real contra
// Neon se loguea por separado dentro de lib/cache/detailFetchers.ts
// ([cache-hit]/[cache-miss] <label> <slug>, sin IP/UA) — para saber qué IP
// causó un miss puntual, correlacionar ambos logs de Vercel por slug + timestamp
// cercano (no hay join en código, es deliberado: evita acoplar el Edge Runtime
// al runtime de Node de las páginas).
const DETAIL_IP_UA_LOG_ENABLED = true
const DETAIL_IP_UA_LOG_UNTIL = new Date('2027-01-15T00:00:00Z').getTime()

function logDetailRequestIpUa(req: NextRequest, pathname: string, ip: string) {
  if (!DETAIL_IP_UA_LOG_ENABLED || Date.now() > DETAIL_IP_UA_LOG_UNTIL) return
  const slug = pathname.split('/').filter(Boolean)[1] ?? ''
  const userAgent = req.headers.get('user-agent') || ''
  const referer = req.headers.get('referer') || ''
  const ja4 = req.headers.get('x-vercel-ja4-digest') || 'unknown'
  const ipMasked = ip === 'unknown' ? 'unknown' : ip.split('.').slice(0, 3).join('.') + '.x'
  console.log(`[detail-request] path=${pathname} slug=${slug} ip=${ipMasked} ja4=${ja4} referer=${JSON.stringify(referer)} ua=${JSON.stringify(userAgent)}`)
}
// ──────────────────────────────────────────────────────────────────────────────

// ── Contador agregado en memoria para fichas de detalle (28/12/2026) ────────
// Pablo necesita saber cuántos hits totales/bloqueados llegan a /promos/[slug]
// y /comercios/[slug] durante la ventana de 24h del log de arriba, pero Vercel
// Hobby solo retiene 1h de logs — no se puede contar leyendo el dashboard.
// Alternativa sin costo: un contador en memoria (mismo patrón que
// googlebotHits/hitLog), expuesto vía GET /api/internal/bot-stats. Cero writes
// a Neon, cero invocaciones extra — solo suma sobre el request que ya corre.
// Trade-off aceptado: si Vercel recicla la instancia de Edge Runtime, este
// contador se resetea a 0 (no sobrevive un restart) — para una medición
// aproximada de 24h es un costo razonable a cambio de no tocar la DB.
const detailTrafficStats = {
  total: 0,
  blocked429: 0,
  passed: 0,
  since: Date.now(),
}

function recordDetailTraffic(outcome: 'blocked' | 'passed') {
  detailTrafficStats.total += 1
  if (outcome === 'blocked') detailTrafficStats.blocked429 += 1
  else detailTrafficStats.passed += 1
}
// ──────────────────────────────────────────────────────────────────────────────
// Límites diferenciados por tipo de cliente:
// - Navegadores reales en listado/búsqueda (/api/promos, /api/search): 60 req/min
//   (permite búsquedas debounced, filtros rápidos y múltiples usuarios detrás de
//   una misma IP móvil CGNAT en 4G/5G).
// - Navegadores reales en fichas de detalle (/promos/[slug], /comercios/[slug]): 10 req/min.
// - Bots/scripts no identificados: 6 req/min.
const RATE_LIMIT_BROWSER_MAX = 60
const RATE_LIMIT_BROWSER_DETAIL_MAX = 10
const RATE_LIMIT_BOT_MAX = 6
const hitLog = new Map<string, number[]>()

// Ban temporal por IP: solo para bots/scrapers que superen su cuota.
// Los navegadores reales NO se banean por tiempo prolongado para no perjudicar
// a usuarios legítimos ni a IPs compartidas (CGNAT).
const BAN_DURATION_MS = 5 * 60_000
const bannedIps = new Map<string, number>()

function isBanned(ip: string): boolean {
  const bannedUntil = bannedIps.get(ip)
  if (!bannedUntil) return false
  if (Date.now() > bannedUntil) {
    bannedIps.delete(ip)
    return false
  }
  return true
}

function banIp(ip: string, durationMs: number = BAN_DURATION_MS) {
  bannedIps.set(ip, Date.now() + durationMs)
  if (bannedIps.size > 2000) {
    const now = Date.now()
    bannedIps.forEach((until, key) => {
      if (now > until) bannedIps.delete(key)
    })
  }
}

// ── Contador de slugs distintos por IP en ventana larga (29/12/2026) ───────
// RATE_LIMIT_BROWSER_DETAIL_MAX (10/min) frena ráfagas, pero un scraper que
// pacea por debajo de eso (ej. 1 slug cada 7-8seg, ~8/min sostenido) nunca lo
// dispara, y puede recorrer cientos de fichas distintas en una sola sesión
// larga sin levantar sospecha minuto a minuto. Ningún usuario real navega a
// mano decenas de fichas de detalle *distintas* en una ventana de horas — la
// cantidad de slugs únicos vistos por la misma IP en esa ventana es la señal,
// no la velocidad. Ventana de 3h, umbral generoso (60 slugs distintos) para
// no castigar a alguien que de verdad compara muchas promos un rato largo.
const DISTINCT_SLUG_WINDOW_MS = 3 * 60 * 60_000
const DISTINCT_SLUG_MAX = 60
const DISTINCT_SLUG_BAN_DURATION_MS = 30 * 60_000
const distinctSlugsByIp = new Map<string, { slugs: Set<string>; windowStart: number }>()

function isDistinctSlugAbuse(ip: string, slug: string): boolean {
  if (ip === 'unknown' || !slug) return false
  const now = Date.now()
  const entry = distinctSlugsByIp.get(ip)
  if (!entry || now - entry.windowStart > DISTINCT_SLUG_WINDOW_MS) {
    distinctSlugsByIp.set(ip, { slugs: new Set([slug]), windowStart: now })
    return false
  }
  entry.slugs.add(slug)
  if (distinctSlugsByIp.size > 5000) {
    distinctSlugsByIp.forEach((v, key) => {
      if (now - v.windowStart > DISTINCT_SLUG_WINDOW_MS) distinctSlugsByIp.delete(key)
    })
  }
  return entry.slugs.size > DISTINCT_SLUG_MAX
}
// ──────────────────────────────────────────────────────────────────────────

// ── Honeypot (27/12/2026) ────────────────────────────────────────────────
// Link oculto (display:none, no visibility:hidden — algunos bots sí evalúan
// visibility) inyectado en las fichas de detalle, con rel="nofollow" y
// Disallow en robots.txt. Ningún humano ni crawler legítimo (Googlebot
// respeta robots.txt + nofollow) llega nunca a pedir esta ruta — cualquier
// request acá es, por definición, un bot ignorando ambas señales. Ban propio
// de 15 minutos (no el BAN_DURATION_MS de 5 min de arriba, que es para
// scrapers que exceden cuota de rate-limit, un caso menos concluyente que
// "pisó la trampa") — ni tan corto que el bot vuelva a entrar enseguida con
// la misma IP, ni tan largo como para castigar de más una IP compartida
// (CGNAT) si el "bot" resultara ser, por error de implementación propia,
// un crawler real que no está respetando robots.txt.
const HONEYPOT_BAN_DURATION_MS = 15 * 60_000
const HONEYPOT_TRAP_PATH = '/api/internal/trap'

function banIpHoneypot(ip: string) {
  bannedIps.set(ip, Date.now() + HONEYPOT_BAN_DURATION_MS)
}

// ── Huella de bot vía fingerprint de cliente (27/12/2026) ──────────────────
// El servidor/Edge Middleware solo ve el User-Agent, nunca el viewport
// real renderizado — un bot con UA de Chrome de escritorio pero viewport
// 375x812 (dimensiones de iPhone) o navigator.webdriver===true solo se
// puede detectar en el cliente. PromoViewTracker/CommerceViewTracker llaman
// a POST /api/bot-signal (ver abajo) con un nonce firmado (lib/botNonce.ts)
// cuando detectan el patrón — acá solo se registra la IP en un Set para que
// el rate-limit de abajo pueda tratarla como "bot confirmado" aunque su UA
// diga lo contrario. No es un ban: solo graba la sospecha un rato para que
// el resto de esta request (y las próximas de la misma IP) hereden isLikelyBot=true.
const BOT_SIGNAL_TTL_MS = 60 * 60_000 // 1h — ventana para que el resto del rate-limit trate la IP como bot
const botSignaledIps = new Map<string, number>()

function markBotSignaled(ip: string) {
  botSignaledIps.set(ip, Date.now() + BOT_SIGNAL_TTL_MS)
  if (botSignaledIps.size > 2000) {
    const now = Date.now()
    botSignaledIps.forEach((until, key) => {
      if (now > until) botSignaledIps.delete(key)
    })
  }
}

function isBotSignaled(ip: string): boolean {
  const until = botSignaledIps.get(ip)
  if (!until) return false
  if (Date.now() > until) {
    botSignaledIps.delete(ip)
    return false
  }
  return true
}

function getClientIp(req: NextRequest): string {
  return (
    req.headers.get('x-real-ip') ??
    req.headers.get('x-vercel-forwarded-for')?.split(',')[0]?.trim() ??
    req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ??
    'unknown'
  )
}

// Googlebot rota IPs dentro de 66.249.64.0/19 (y rangos similares para otros bots
// permitidos) — el rate-limit por IP de arriba nunca lo frena porque cada IP individual
// se mantiene bajo el límite aunque el conjunto genere miles de hits/día a rutas SSR con
// Prisma (detectado 2/8/2026: ~17.8k requests de Google LLC en 24hs en Cloudflare, disparando
// consumo de Neon). Contador agregado (no por IP) solo para estas rutas pesadas: no bloquea
// indexación normal, pero evita que el crawl agregado de Google inunde la DB.
// Bajado de 60 a 20/min el 3/8/2026: 17.8k req/24h promedia ~12/min, pero el log de eventos
// mostró ráfagas sostenidas de ~1 req cada 2-4seg (15-30/min) — 60 dejaba pasar esas ráfagas
// completas sin cortar.
const GOOGLEBOT_RATE_LIMIT_WINDOW_MS = 60_000
const GOOGLEBOT_RATE_LIMIT_MAX = 20

// Plan SEO 18/11/2026 (Fase 1): /promos/categoria/[categoria] usa unstable_cache
// (revalidate=600s, pageSize acotado) — no golpea Prisma en cada hit como
// /promos/[slug]. Compartir el mismo contador agregado que las páginas de
// promo individual significa que el crawl de las nuevas páginas pilar puede
// agotar el presupuesto de Googlebot sobre /promos/[slug] (y viceversa) sin
// que ninguna de las dos esté realmente sobrecargando Neon. Se les da un
// contador propio, separado del de /promos/[slug]/comercios/api — cacheadas,
// toleran un crawl más generoso sin costo real de DB.
const GOOGLEBOT_CATEGORY_RATE_LIMIT_MAX = 60
let googlebotHits: number[] = []
let googlebotCategoryHits: number[] = []

function isGooglebotRateLimited(pathname: string): boolean {
  const now = Date.now()
  if (pathname.startsWith('/promos/categoria/')) {
    googlebotCategoryHits = googlebotCategoryHits.filter(t => now - t < GOOGLEBOT_RATE_LIMIT_WINDOW_MS)
    googlebotCategoryHits.push(now)
    return googlebotCategoryHits.length > GOOGLEBOT_CATEGORY_RATE_LIMIT_MAX
  }
  googlebotHits = googlebotHits.filter(t => now - t < GOOGLEBOT_RATE_LIMIT_WINDOW_MS)
  googlebotHits.push(now)
  return googlebotHits.length > GOOGLEBOT_RATE_LIMIT_MAX
}

// ── Contador agregado (no por IP) de tráfico anónimo en fichas de detalle
// (30/12/2026) ───────────────────────────────────────────────────────────
// isDistinctSlugAbuse y el rate-limit por IP de arriba asumen que un mismo
// atacante mantiene una IP el tiempo suficiente para acumular señal. Un
// scraper que rota de IP con la frecuencia suficiente (confirmado por Daniel:
// headless Chrome con viewport normal — no dispara useBotFingerprint —,
// alternando regiones de Vercel pdx1/gru1, geo-IP indistinguible de AR) nunca
// cruza ningún umbral por-IP porque cada IP individual hace pocos requests
// antes de rotar. Mismo problema de fondo que ya resolvió
// isGooglebotRateLimited para el crawl legítimo de Google (que también rota
// IPs dentro de su rango) — se reusa el mismo patrón: contar en agregado,
// sin IP, pero acá aplicado a tráfico NO verificado como bot bueno (todo lo
// que no sea Googlebot/Applebot con IP verificada), ya que cualquier IP
// rotation agresiva sobre /promos/[slug] o /comercios/[slug] que no sea un
// crawler de buscador legítimo es en sí misma la señal de abuso.
// Umbral generoso (300/min ~ 5/seg sostenido) para cubrir picos reales de
// tráfico simultáneo (ej. un posteo viral) sin frenar usuarios genuinos —
// muy por encima de lo que un día normal genera hoy (ver detailTrafficStats),
// pero muy por debajo de lo que un scraper con IP rotation necesita para
// recorrer cientos de slugs en poco tiempo.
const ANON_DETAIL_RATE_LIMIT_WINDOW_MS = 60_000
const ANON_DETAIL_RATE_LIMIT_MAX = 300
let anonDetailHits: number[] = []

function isAnonDetailRateLimited(): boolean {
  const now = Date.now()
  anonDetailHits = anonDetailHits.filter(t => now - t < ANON_DETAIL_RATE_LIMIT_WINDOW_MS)
  anonDetailHits.push(now)
  return anonDetailHits.length > ANON_DETAIL_RATE_LIMIT_MAX
}

// User-Agents típicos de navegador real. Un cliente sin UA de navegador (script/curl/bot
// sin identificarse, salvo los bots de búsqueda ya permitidos arriba) pegando a estas rutas
// es en sí mismo una señal fuerte de scraping — se le aplica un límite mucho más estricto.
const BROWSER_UA = /mozilla|chrome|safari|firefox|edg\//i

function isRateLimited(ip: string, isLikelyBot: boolean, isDetailRoute: boolean): boolean {
  const now = Date.now()
  const max = isLikelyBot
    ? RATE_LIMIT_BOT_MAX
    : isDetailRoute
      ? RATE_LIMIT_BROWSER_DETAIL_MAX
      : RATE_LIMIT_BROWSER_MAX
  const hits = (hitLog.get(ip) ?? []).filter(t => now - t < RATE_LIMIT_WINDOW_MS)
  hits.push(now)
  hitLog.set(ip, hits)
  // Poda ocasional para no crecer sin límite en memoria
  if (hitLog.size > 5000) {
    hitLog.forEach((times, key) => {
      if (times.every((t: number) => now - t > RATE_LIMIT_WINDOW_MS)) hitLog.delete(key)
    })
  }
  return hits.length > max
}

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl

  // 1. Saltarse archivos estáticos y rutas internas de Next.js de forma explícita
  if (
    pathname.includes('/_next/') ||
    pathname.includes('/static/') ||
    pathname.endsWith('.ico') ||
    pathname.endsWith('.png') ||
    pathname.endsWith('.svg') ||
    pathname.endsWith('.jpg') ||
    pathname.endsWith('.jpeg') ||
    pathname.endsWith('.webp') ||
    pathname === '/sw.js' ||
    pathname === '/manifest.json'
  ) {
    return NextResponse.next()
  }

  // -1. Honeypot: cualquiera que pida esta ruta ignoró robots.txt Disallow
  // y el rel="nofollow" del link oculto — ban directo de 15 minutos, antes
  // de cualquier otra lógica (geo-block incluido: no importa de qué país
  // venga, pisar la trampa ya es concluyente).
  if (pathname === HONEYPOT_TRAP_PATH) {
    const ip = getClientIp(req)
    if (ip !== 'unknown') {
      banIpHoneypot(ip)
      console.log(`[honeypot] IP baneada 15min ip=${ip.split('.').slice(0, 3).join('.')}.x path=${pathname}`)
    }
    return new NextResponse(null, { status: 404 })
  }

  // -0.6. Nonce fresco para /api/bot-signal. OJO: no generar este nonce desde
  // dentro de app/promos/[slug]/page.tsx ni app/comercios/[slug]/page.tsx —
  // esas páginas son estáticas (generateStaticParams + revalidate=false), así
  // que un nonce creado en su render body quedaría horneado en el HTML
  // cacheado y expiraría (TTL 10min) para casi todos los visitantes reales
  // que reciben esa copia cacheada. Por eso el nonce se pide acá, en un
  // endpoint propio que corre en cada visita real (nunca cacheado), desde el
  // cliente (useBotFingerprint) al montar.
  if (pathname === '/api/bot-signal/nonce' && req.method === 'GET') {
    return NextResponse.json({ nonce: createBotSignalNonce() })
  }

  // -0.55. Lectura del contador en memoria de tráfico a fichas de detalle
  // (ver detailTrafficStats arriba). Tiene que resolverse ACÁ, en el propio
  // middleware — un Route Handler normal corre en una instancia de Node
  // aparte y nunca vería este estado, que vive en el Edge Runtime de este
  // archivo. Mismo motivo por el que /api/internal/trap y /api/bot-signal
  // también se resuelven inline acá en vez de como route.ts.
  if (pathname === '/api/internal/bot-stats' && req.method === 'GET') {
    const auth = req.headers.get('Authorization')
    if (auth !== `Bearer ${process.env.VTEX_SESSION_SECRET}`) {
      return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
    }
    return NextResponse.json({
      ...detailTrafficStats,
      sinceIso: new Date(detailTrafficStats.since).toISOString(),
      nowIso: new Date().toISOString(),
    })
  }

  // -0.5. Aviso de huella de bot desde el cliente (viewport imposible para el
  // UA declarado, o navigator.webdriver===true) — requiere nonce firmado
  // válido (ver lib/botNonce.ts) para evitar que cualquiera reporte una IP
  // ajena. No banea: solo marca la IP como "bot confirmado" para que el
  // rate-limit de abajo la trate con el límite estricto aunque su UA diga
  // que es un navegador real.
  if (pathname === '/api/bot-signal' && req.method === 'POST') {
    const ip = getClientIp(req)
    let nonce: string | null = null
    try {
      const body = await req.json()
      nonce = typeof body?.nonce === 'string' ? body.nonce : null
    } catch {}
    if (verifyBotSignalNonce(nonce) && ip !== 'unknown') {
      markBotSignaled(ip)
      console.log(`[bot-signal] IP marcada ip=${ip.split('.').slice(0, 3).join('.')}.x`)
      return NextResponse.json({ ok: true })
    }
    return NextResponse.json({ ok: false }, { status: 401 })
  }

  // 0. Restringir tráfico fuera de Argentina (reduce compute-hours de bots/scrapers
  // extranjeros que disparan queries a la DB en SSR) — excepto crawlers de buscadores
  // legítimos, que necesitamos para SEO, y las rutas de auth/estáticas ya filtradas arriba.
  // /api/webhooks también queda afuera: son llamadas server-to-server de terceros
  // (ej. Resend, servers en EE.UU./Europa) sin cookie de sesión ni Bearer interno —
  // su autenticidad ya se valida con la firma Svix dentro de cada route handler
  // (confirmado 7/12/2026: Resend reintentando email.delivered contra
  // /api/webhooks/resend y recibiendo 403 "No disponible fuera de Argentina" acá,
  // nunca llegaba a verificar la firma).
  // NOTA 27/12/2026: se sacó la excepción "hasSession" — se detectó tráfico real
  // (Frankfurt, Chicago, Hong Kong, UK) registrando cuentas nuevas a diario para
  // obtener una cookie de sesión y así saltarse el geo-block (confirmado por
  // logs de Vercel con 200 + GA mostrando first_visit/page_view sin scroll ni
  // user_engagement — patrón de scraper, no de usuario real viajando). Ahora el
  // geo-block aplica siempre que el país no sea AR, tenga sesión o no.
  if (!pathname.startsWith('/api/auth') && !pathname.startsWith('/api/webhooks')) {
    const isInternalAuth = req.headers.get('Authorization') === `Bearer ${process.env.VTEX_SESSION_SECRET}`
    const country = req.geo?.country ?? req.headers.get('x-vercel-ip-country')
    const userAgent = req.headers.get('user-agent') || ''
    const geoBlockIp = getClientIp(req)
    // UA que dice ser un bot permitido, pero cuya IP no verifica contra el
    // rango real de ese bot, se trata como impostor — no exime del geo-block.
    const isAllowedBot = ALLOWED_BOT_UA.test(userAgent) && isVerifiedBotIp(userAgent, geoBlockIp)

    // Si es auth interna (scripts), salteamos el bloqueo. Tener sesión ya NO exime.
    if (country && country !== 'AR' && !isAllowedBot && !isInternalAuth) {
      if (pathname.startsWith('/api/')) {
        return NextResponse.json({ error: 'No disponible fuera de Argentina' }, { status: 403 })
      }
      return new NextResponse('No disponible fuera de Argentina', { status: 403 })
    }
  }

  // 1.4. INSTRUMENTACIÓN TEMPORAL RFC-003 — ver bloque de comentario arriba. Corre para
  // más rutas que el rate-limit (incluye /bancos/, que hoy no tiene ningún logging), y
  // nunca bloquea ni altera la request — solo observa.
  if (process.env.DEBUG_TRAFFIC && TRAFFIC_DEBUG_PREFIXES.some(p => pathname.startsWith(p))) {
    const ip =
      req.headers.get('x-real-ip') ??
      req.headers.get('x-vercel-forwarded-for')?.split(',')[0]?.trim() ??
      req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ??
      'unknown'
    const userAgent = req.headers.get('user-agent') || ''
    const uaShort = userAgent.slice(0, 60)
    const ipMasked = ip === 'unknown' ? 'unknown' : ip.split('.').slice(0, 3).join('.') + '.x'
    console.log(`[traffic-debug] path=${pathname} method=${req.method} ip=${ipMasked} ua="${uaShort}" prisma=${likelyPrisma(pathname)} ts=${Date.now()}`)
  }

  // 1.5. Rate-limit por IP en rutas SSR pesadas, antes de cualquier otra lógica
  if (RATE_LIMITED_PREFIXES.some(p => pathname.startsWith(p))) {
    const ip =
      req.headers.get('x-real-ip') ??
      req.headers.get('x-vercel-forwarded-for')?.split(',')[0]?.trim() ??
      req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ??
      'unknown'
    const userAgent = req.headers.get('user-agent') || ''
    // isBotSignaled: UA de navegador real pero viewport/navigator.webdriver
    // denunciado por el cliente vía /api/bot-signal — tratarlo igual que un
    // UA sin pinta de navegador (límite estricto, banjeable).
    const isLikelyBot = !BROWSER_UA.test(userAgent) || isBotSignaled(ip)
    // Mismo chequeo de IP verificada que el geo-block (ver sección "0."): un UA
    // que dice ser Googlebot/Applebot pero cuya IP no cae en su rango real no
    // debe recibir el límite laxo de isGooglebotRateLimited.
    const isAllowedBotUA = ALLOWED_BOT_UA.test(userAgent) && isVerifiedBotIp(userAgent, ip)
    const isDetailRoute = RATE_LIMITED_DETAIL_PREFIXES.some(p => pathname.startsWith(p))
    if (isDetailRoute) {
      logDetailRequestIpUa(req, pathname, ip)
      // Scraper pausado por debajo del límite por minuto, pero recorriendo
      // muchísimos slugs distintos en una ventana larga (ver sección arriba).
      // Se evalúa antes del límite por minuto: no depende de una ráfaga actual.
      if (!isAllowedBotUA && ip !== 'unknown') {
        const slug = pathname.split('/').filter(Boolean)[1] ?? ''
        if (isDistinctSlugAbuse(ip, slug)) {
          banIp(ip, DISTINCT_SLUG_BAN_DURATION_MS)
          console.log(`[distinct-slug-abuse] IP baneada 30min ip=${ip.split('.').slice(0, 3).join('.')}.x path=${pathname}`)
          recordDetailTraffic('blocked')
          return new NextResponse('Too Many Requests', { status: 429 })
        }
      }
      // Contador agregado (sin IP) — ver nota en isAnonDetailRateLimited.
      // No aplica a bots verificados buenos (Googlebot/Applebot real), que ya
      // tienen su propio contador agregado más arriba.
      if (!isAllowedBotUA && isAnonDetailRateLimited()) {
        console.log(`[anon-detail-rate-limit] corte agregado activado path=${pathname}`)
        recordDetailTraffic('blocked')
        return new NextResponse('Too Many Requests', { status: 429 })
      }
    }
    if (process.env.DEBUG_TRAFFIC) {
      const ipMaskedRL = ip === 'unknown' ? 'unknown' : ip.split('.').slice(0, 3).join('.') + '.x'
      console.log(`[rate-limit-debug] ip=${ipMaskedRL} bot=${isLikelyBot} path=${pathname} ua="${userAgent.slice(0, 60)}"`)
    }
    if (isAllowedBotUA) {
      if (isGooglebotRateLimited(pathname)) {
        return new NextResponse('Too Many Requests', { status: 429 })
      }
    } else if (ip !== 'unknown') {
      // El baneo de 5 minutos aplica únicamente a bots/scrapers confirmados.
      // Los navegadores reales nunca se banean por tiempo prolongado para no afectar
      // a usuarios legítimos ni IPs compartidas (CGNAT) — excepto en fichas de detalle,
      // donde superar 10/min ya es en sí mismo un patrón imposible para un humano
      // navegando a mano (ver nota 27/12/2026 en RATE_LIMITED_DETAIL_PREFIXES).
      if (isLikelyBot && isBanned(ip)) {
        if (isDetailRoute) recordDetailTraffic('blocked')
        return new NextResponse('Too Many Requests', { status: 429 })
      }
      if (isRateLimited(ip, isLikelyBot, isDetailRoute)) {
        if (isLikelyBot || isDetailRoute) {
          banIp(ip)
        }
        if (isDetailRoute) recordDetailTraffic('blocked')
        return new NextResponse('Too Many Requests', { status: 429 })
      }
      if (isDetailRoute) recordDetailTraffic('passed')
    }
  }

  // 2. Comprobar si es la Home o una ruta pública explícita
  const isHomePage = pathname === '/'
  const isPublicRoute = PUBLIC_PATHS.some(p => pathname.startsWith(p))

  if (isHomePage || isPublicRoute) {
    return NextResponse.next()
  }

  // 3. Obtener token para rutas protegidas
  // secureCookie explícito: getToken() por defecto lo deriva de si
  // NEXTAUTH_URL empieza con "https://", y NEXTAUTH_URL en Vercel quedó en
  // "http://localhost:3000" — sin esto busca la cookie sin prefijo __Secure-
  // y nunca encuentra la que sí setea authOptions (ver nota en lib/authOptions.ts).
  const token = await getToken({
    req,
    secret: process.env.NEXTAUTH_SECRET,
    secureCookie: process.env.NODE_ENV === 'production',
  })

  // 4. No autenticado -> redirigir al login
  if (!token) {
    const loginUrl = new URL('/login', req.url)
    loginUrl.searchParams.set('callbackUrl', pathname)
    return NextResponse.redirect(loginUrl)
  }

  // 5. Ruta de admin -> verificar rol
  const isAdminPath = ADMIN_PATHS.some(p => pathname.startsWith(p))
  if (isAdminPath) {
    const role = token.role as string | undefined
    if (role !== 'ADMIN' && role !== 'MODERATOR') {
      const homeUrl = new URL('/', req.url)
      homeUrl.searchParams.set('error', 'no-autorizado')
      return NextResponse.redirect(homeUrl)
    }
  }

  return NextResponse.next()
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|sitemap.xml|robots.txt).*)'],
}