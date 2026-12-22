export const dynamic = 'force-dynamic';
export const maxDuration = 300;
import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { prisma } from '@/lib/prisma';
import { ALL_SCRAPERS } from '@/lib/scrapers';
import { generatePromoSlug } from '@/lib/utils/promoSlug';
import { detectCategoria, detectSalesChannel, normalizeSalesChannel } from '@/lib/scrapers/bank-helpers';
import { invalidatePublicPromosCache } from '@/lib/cache/promosCache';
import { invalidateCategoriesCache } from '@/lib/cache/filtersCache';
import { invalidatePromoDetailBySlugs, invalidateCommerceDetailBySlugs, invalidateBankDetailCache } from '@/lib/cache/detailCache';

// Cache in-memory de tablas estáticas (no se mutan durante el procesamiento de un batch).
// TTL corto: solo busca aprovechar reuso de instancia serverless entre batches
// consecutivos de una misma corrida de scraper, no reemplaza la DB como fuente de verdad.
const STATIC_ENTITIES_TTL_MS = 5 * 60 * 1000;

async function fetchStaticEntities() {
  const [categories, banks, wallets, cardNetworks, cardSegments] = await Promise.all([
    prisma.category.findMany(),
    prisma.bank.findMany({ include: { cardNetworks: { select: { id: true } }, segments: true } }),
    prisma.wallet.findMany(),
    prisma.cardNetwork.findMany(),
    prisma.cardSegment.findMany({ include: { cardNetwork: true } }),
  ]);
  return { categories, banks, wallets, cardNetworks, cardSegments };
}

let staticEntitiesCache: { data: Awaited<ReturnType<typeof fetchStaticEntities>>; expiresAt: number } | null = null;

// Cache de comercios/alias con TTL corto (10/10/2026): sin esto, cada uno de los N
// batches HTTP de una corrida de scraper grande (ej. Macro, 20 batches de 200 promos)
// repetía un findMany() sin límite sobre TODA la tabla de comercios (13000+ filas) —
// esa query lenta mantenía ocupada una conexión del pool de Prisma (connection_limit=10)
// en cada batch, degradando la capacidad de respuesta hasta agotar el pool a mitad de
// corrida ("Timed out fetching a new connection from the connection pool", visto en
// Macro 2 repetidamente). TTL corto (no 5min como las demás estáticas) porque esta
// tabla sí se muta durante la corrida — se invalida explícitamente en los dos puntos
// donde el código crea/actualiza un Commerce, así el próximo batch (2s después) ya ve
// el cambio sin tener que re-consultar toda la tabla.
const COMMERCES_CACHE_TTL_MS = 30 * 1000;
let commercesCache: { commerces: any[]; aliases: any[]; expiresAt: number } | null = null;

async function getCachedCommerces() {
  if (commercesCache && commercesCache.expiresAt > Date.now()) {
    return commercesCache;
  }
  const [commerces, aliases] = await Promise.all([
    (prisma.commerce as any).findMany({ select: { id: true, name: true, slug: true, logoUrl: true, active: true, website: true, defaultCategoryId: true } }),
    (prisma.commerceAlias as any).findMany({ select: { alias: true, commerceId: true } }),
  ]);
  commercesCache = { commerces, aliases, expiresAt: Date.now() + COMMERCES_CACHE_TTL_MS };
  return commercesCache;
}

function invalidateCommercesCache() {
  commercesCache = null;
}

async function getCachedStaticEntities() {
  if (staticEntitiesCache && staticEntitiesCache.expiresAt > Date.now()) {
    return staticEntitiesCache.data;
  }
  const data = await fetchStaticEntities();
  staticEntitiesCache = { data, expiresAt: Date.now() + STATIC_ENTITIES_TTL_MS };
  return data;
}

// Se agregó a PUBLIC_PATHS en middleware.ts (17/9/2026) porque el gate de sesión
// redirigía a /login los llamados server-to-server internos (save-promos/run-scraper
// internal → aquí, sin cookie), incluso pasando el firewall bypass. Mismo patrón que
// app/api/admin/snapshots/warm/route.ts: Bearer VTEX_SESSION_SECRET o sesión ADMIN.
async function isAuthorized(req: NextRequest): Promise<boolean> {
  const auth = req.headers.get('Authorization') || ''
  const secret = process.env.VTEX_SESSION_SECRET
  if (secret && auth === `Bearer ${secret}`) return true

  const session = await getServerSession()
  if (!session?.user?.email) return false
  const user = await prisma.user.findUnique({
    where: { email: session.user.email },
    select: { role: true },
  })
  return user?.role === 'ADMIN'
}

function normalizeStr(s: string): string {
  return (s ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

function toSlug(s: string): string {
  return s.toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

// Nombres genéricos de "Cencosud" que los scrapers traen como storeName pero
// no son comercios reales — se reparten entre Jumbo/Disco/Vea (ver CLAUDE.md punto 4).
const CENCOSUD_GENERIC_NAMES = new Set([
  'cencosud productos seleccionados',
  'especial cencosud',
]);

// Palabras gen\u00e9ricas que pueden preceder el nombre de un comercio sin ser parte de su identidad
// (ej. "Supermercados Disco" \u2192 comercio "Disco"; pero "Morena Disco" \u2192 comercio distinto)
// 'farmacia'/'farmacias' se sacó de esta lista el 22/7/2026: "FARMACIA MITRE" (comercio
// real distinto) matcheaba al supermercado "MITRE" porque "farmacia" se trataba como
// prefijo genérico intercambiable con "tienda"/"mercado". A diferencia de esos prefijos
// (que describen el tipo de local sin aportar identidad), "farmacia" antepuesto a un
// nombre propio forma parte de la identidad del comercio (rubro salud, no supermercado).
const GENERIC_PREFIXES = new Set(['super', 'supermercado', 'supermercados', 'hipermercado', 'hipermercados', 'tienda', 'tiendas', 'mercado', 'mercados', 'local', 'locales'])

// Chequea que lo que rodea al nombre del comercio dentro del string completo
// sea solo prefijos/sufijos genéricos ("Supermercados Disco" → Disco) y no
// una palabra propia que indique un comercio distinto ("Jumbo Express" NO
// debe matchear "Jumbo" — "Express" es parte de la identidad de otro local).
function hasOnlyGenericPrefix(fullNorm: string, commerceNorm: string): boolean {
  const idx = fullNorm.indexOf(commerceNorm)
  const prefix = fullNorm.slice(0, idx).trim()
  const suffix = fullNorm.slice(idx + commerceNorm.length).trim()
  const prefixOk = prefix === '' || prefix.split(/\s+/).every(w => GENERIC_PREFIXES.has(w))
  const suffixOk = suffix === '' || suffix.split(/\s+/).every(w => GENERIC_PREFIXES.has(w))
  return prefixOk && suffixOk
}

// Busca un comercio existente por nombre exacto, substring (con word boundary,
// m\u00ednimo 4 chars) o alias conocido (CommerceAlias).
function matchCommerceByName(name: string, commerces: any[], aliases: any[]): any | undefined {
  const norm = normalizeStr(name);
  let match = commerces.find((c: any) => normalizeStr(c.name) === norm);
  if (!match) {
    match = commerces.find((c: any) => {
      const normC = normalizeStr(c.name);
      // Requiere m\u00ednimo 4 chars y word boundary para evitar falsos positivos ("vea" en "alvear")
      // Adem\u00e1s, si el nombre entrante tiene palabras ANTES del comercio, deben ser solo gen\u00e9ricas
      // (evita "Morena Disco" \u2192 "Disco", pero permite "Supermercados Disco" \u2192 "Disco")
      if (normC.length >= 4 && norm.includes(normC) && new RegExp(`\\b${normC}\\b`).test(norm) && hasOnlyGenericPrefix(norm, normC)) return true;
      // Igual para el caso inverso: "disco" no debe matchear "Morena Disco" (nombre propio antes)
      if (norm.length >= 4 && normC.includes(norm) && new RegExp(`\\b${norm}\\b`).test(normC) && hasOnlyGenericPrefix(normC, norm)) return true;
      return false;
    });
  }
  if (!match) {
    const aliasMatch = aliases.find((a: any) => normalizeStr(a.alias) === norm);
    if (aliasMatch) match = commerces.find((c: any) => c.id === aliasMatch.commerceId);
  }
  return match;
}

// Evita guardar placeholders de lazy-loading (data: URIs gigantes) u otras URLs
// inv\u00e1lidas como logoUrl de un comercio.
function isUsableLogoUrl(url?: string | null): url is string {
  if (!url) return false;
  if (url.length > 500) return false;
  return /^https?:\/\//i.test(url);
}

// Detecta logos "rotos": favicons genéricos de Google o data URIs que quedaron
// guardados de scrapes anteriores. Estos deben poder reemplazarse por un logo
// real cuando el scraper lo encuentre, a diferencia de un logoUrl ya bueno.
function isBrokenLogo(url?: string | null): boolean {
  if (!url) return true;
  return url.startsWith('data:') || url.includes('google.com/s2/favicons');
}

function distanceKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLng = (lng2 - lng1) * Math.PI / 180;
  const a = Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

interface CardNetworkWithType {
  network: string;
  type: 'CREDIT' | 'DEBIT' | null;
  cardNetworkName?: string;
  segmentName?: string;
}

// Fingerprint de promo: serializa los campos que el scraper puede cambiar.
// Si el fingerprint coincide con el existente en DB, se skippea el write.
// - validFrom se excluye: defaultea a new Date() cuando el scraper no lo provee → siempre difiere
// - validUntil se redondea a semana (÷7 días) para tolerar el default "fin de mes" que cambia cada mes
function promoFingerprint(data: any, reqs: any[]): string {
  const sortedReqs = [...new Set([...reqs]
    .map(r => [r.bankId ?? '', r.walletId ?? '', r.cardNetworkId ?? '',
               r.discountType, r.discountValue, r.paymentChannel ?? '', r.cardType ?? '',
               r.cap ?? '', r.capPeriod ?? '', r.minPurchase ?? '', r.note ?? ''].join('|'))
  )].sort()
  const validUntilMs = data.validUntil instanceof Date ? data.validUntil.getTime() : (data.validUntil ? new Date(data.validUntil).getTime() : 0)
  const validUntilWeek = validUntilMs ? String(Math.floor(validUntilMs / (7 * 24 * 3600 * 1000))) : ''
  return [
    validUntilWeek,
    String(data.validDays ?? ''),
    String(data.maxDiscountPct ?? ''),
    String(data.isCSIOnly ?? ''),
    String(data.salesChannel ?? ''),
    String(data.categoryId ?? ''),
    String(data.commerceNote ?? ''),
    String(data.validFromHour ?? ''),
    String(data.validToHour ?? ''),
    sortedReqs.join(';'),
  ].join('||')
}

export async function POST(req: NextRequest) {
  if (!(await isAuthorized(req))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  // Registro centralizado en ScraperRun — antes solo /api/admin/run-scraper lo hacía,
  // dejando ciego el historial cuando se corría desde "Ejecutar todos (local)" o
  // selección local del admin, que llaman directo a este endpoint (bug reportado por
  // Pablo 4/9/2026: corrió scrapers 31/7 y 1/9 y no quedó ningún rastro en ScraperRun).
  // Se crea acá, con scraperId real, sin importar qué UI lo disparó.
  let runId: string | null = null;
  let scraperFilterForLog: string | undefined;
  try {
    let scraperFilter: string | undefined;
    let categoriaFilter: string | undefined;
    let preScrapedPromos: any[] | undefined;
    let forceLocal = false;
    let skipWarmup = false;
    try {
      const body = await req.json();
      scraperFilter = body.scraper;
      categoriaFilter = body.categoria;
      preScrapedPromos = body.promos; // promos pre-scrapeadas desde GitHub Actions
      forceLocal = !!body.forceLocal; // solapa "Local" del admin — saltea guard Playwright
      skipWarmup = !!body.skipWarmup;
    } catch { /* body vacío */ }

    scraperFilterForLog = scraperFilter;
    if (scraperFilter) {
      const run = await prisma.scraperRun.create({
        data: {
          scraperId: scraperFilter.toLowerCase(),
          status: 'running',
          trigger: preScrapedPromos?.length ? 'gh_actions' : (forceLocal ? 'local' : 'http'),
        },
      });
      runId = run.id;
    }

    // Scrapers que requieren Playwright — no pueden correr en Vercel (Chromium no disponible)
    const PLAYWRIGHT_SCRAPER_NAMES = new Set([
      'jumbo', 'disco', 'vea', 'amex', 'cabal', 'changomas',
      'banco galicia', 'icbc', 'naranjax', 'banco provincia',
      'banco santander', 'banco supervielle', 'banco ciudad', 'visa', 'banco patagonia',
      'farmacity', 'simplicity',
      // BBVA es HTTP puro pero usa launchBrowser() internamente (túnel BrightData
      // por geo-IP) — sin Chromium disponible en Vercel, necesita el mismo guard.
      'bbva',
      // BNA: digiventures.la bloquea IPs de datacenter de AWS/Vercel
      'banco nación argentina',
    ])

    const flatPromos: any[] = [];

    if (preScrapedPromos?.length) {
      // Promos enviadas externamente (scrapers Playwright desde GitHub Actions)
      flatPromos.push(...preScrapedPromos);
      console.log(`[Scrape] Procesando ${flatPromos.length} promos pre-scrapeadas`);
    } else {
      // Bloquear scrapers Playwright si no es ejecución local explícita
      if (!forceLocal && scraperFilter && PLAYWRIGHT_SCRAPER_NAMES.has(scraperFilter.toLowerCase())) {
        return NextResponse.json({ error: `Scraper "${scraperFilter}" requiere Playwright — usar GitHub Actions` }, { status: 400 })
      }
      const scrapersToRun = ALL_SCRAPERS.filter(s =>
        !scraperFilter || s.name.toLowerCase() === scraperFilter.toLowerCase()
      );
      console.log(`[Scrape] Corriendo: ${scrapersToRun.map(s => s.name).join(', ')}${categoriaFilter ? ` | Categoría: ${categoriaFilter}` : ''}`);
      for (const scraper of scrapersToRun) {
        const result = await (scraper as any).run(categoriaFilter);
        flatPromos.push(...result);
      }
      console.log(`[Scrape] Total promos encontradas: ${flatPromos.length}`);
    }

    // ── Separar promos marcadas para revisión manual ──────────────────────────
    const flaggedPromos = flatPromos.filter((p: any) => p.discountType === 'PENDIENTE_REVISION');
    const processablePromos = flatPromos.filter((p: any) => p.discountType !== 'PENDIENTE_REVISION');
    if (flaggedPromos.length > 0) {
      console.log(`[Scrape] ⚠️ ${flaggedPromos.length} promo(s) sin descuento detectado: ${flaggedPromos.map((p: any) => p.title).join(', ')}`);
    }

    // ── PRE-PROCESAMIENTO: combinar % + CSI del mismo item de API ────────────
    // Cuando un scraper genera 2 ScrapedPromos del mismo item (misma sourceUrl
    // única) con distinto discountType (ej: 20% + 3 CSI), las renombra con un
    // título combinado para que el agrupador las fusione en una sola promo DB.
    const isUniqueSourceUrl = (url?: string) =>
      !!url && (url.includes('#') || /\/detalle\/\d+/.test(url));
    const bySourceUrl = new Map<string, any[]>();
    for (const p of processablePromos) {
      if (!isUniqueSourceUrl(p.sourceUrl)) continue;
      if (!bySourceUrl.has(p.sourceUrl!)) bySourceUrl.set(p.sourceUrl!, []);
      bySourceUrl.get(p.sourceUrl!)!.push(p);
    }
    for (const [, grp] of bySourceUrl) {
      if (grp.length < 2) continue;
      const types = new Set(grp.map((g: any) => g.discountType));
      const hasCSI = types.has('CUOTAS_SIN_INTERES');
      const hasPct = types.has('PERCENTAGE_DESCUENTO') || types.has('PERCENTAGE_REINTEGRO');
      if (!hasCSI || !hasPct) continue;
      const pctItem = grp.find((g: any) => g.discountType !== 'CUOTAS_SIN_INTERES');
      const csiItem = grp.find((g: any) => g.discountType === 'CUOTAS_SIN_INTERES');
      if (!pctItem || !csiItem) continue;
      // Extraer la parte del título después del " – " (nombre del comercio + sufijos)
      const storePart = pctItem.title.split(' – ').slice(1).join(' – ');
      const pctLabel = pctItem.discountType === 'PERCENTAGE_REINTEGRO' ? 'reintegro' : 'descuento';
      const combinedTitle = `${parseFloat(pctItem.discount)}% ${pctLabel} + ${parseFloat(csiItem.discount)} cuotas sin interés – ${storePart}`;
      for (const p of grp) p.title = combinedTitle;
    }

    // ── AGRUPACIÓN: title + sourceUrl → 1 Promo con N Requirements ───────────
    // Permite que "30% reintegro + 6 CSI" del mismo comercio genere
    // una sola Promo con dos PromoRequirements distintos.
    const grouped = new Map<string, any[]>();
    for (const p of processablePromos) {
      const key = `${p.title}|||${p.sourceUrl || p.storeName || 'NO_URL'}`;
      if (!grouped.has(key)) grouped.set(key, []);
      grouped.get(key)!.push(p);
    }
    console.log(`[Scrape] ${processablePromos.length} promos → ${grouped.size} promos únicas agrupadas`);

    // ── Fetch de entidades estáticas (categorías, bancos, billeteras, redes, segmentos) ──
    // Estas tablas no se modifican durante el procesamiento de un batch, así que se
    // cachean en memoria del proceso con TTL corto: si esta invocación serverless
    // reutiliza la misma instancia que un batch anterior (frecuente en corridas de
    // scraper con requests seguidas), evita repetir 5 findMany por cada uno de los
    // N batches de una corrida grande, aliviando la presión sobre el pool de Neon.
    // commerces/commerceAliases quedan afuera porque este mismo endpoint las puede
    // crear/mutar durante su ejecución (ver `commerces = [...commerces, comMatch]` abajo).
    const staticEntities = await getCachedStaticEntities();
    const { categories, banks, wallets, cardNetworks, cardSegments } = staticEntities;
    const commercesData = await getCachedCommerces();
    let commerces = commercesData.commerces;
    const commerceAliases = commercesData.aliases;
    const sinCategoria = categories.find(c => c.slug === 'sin-categoria');

    // Default de fin de mes para promos sin validUntil explícito
    const endOfMonth = new Date()
    endOfMonth.setMonth(endOfMonth.getMonth() + 1, 0)
    endOfMonth.setHours(23, 59, 59, 0)

    let processedCount = 0;
    let skippedNoCategory = 0;
    let skippedNoCommerce = 0;
    let skippedUnchanged = 0;
    let fpMismatchCount = 0;
    const changedCommerceIds = new Set<string>();

    // Cache de sucursales existentes por comercio (para no repetir queries ni duplicar pines)
    const branchesByCommerce = new Map<string, Array<{ lat: number; lng: number }>>();

    // ── FASE 1: Resolver entidades + crear comercios (secuencial) ─────────────
    type ResolvedItem = { promoData: any; reqData: any[]; baseSlug: string; sourceUrl?: string | null; source?: string | null; externalId?: string | null; title: string; commerceId: string };
    const resolvedItems: ResolvedItem[] = [];

    for (const [, group] of Array.from(grouped.entries())) {
      const p = group[0]; // base para datos de la promo y matching de entidades

      if (!p.title) continue;

      // Validar que al menos un item del grupo tenga descuento
      const hasDiscount = group.some((g: any) => g.discount);
      if (!hasDiscount) continue;

      // ── Categoría ─────────────────────────────────────────────────────────
      // Precedencia (fix 14/12/2026 — ver "Sincronización de categorías
      // comercio↔promo", regresión detectada): defaultCategoryId del comercio
      // (curación manual) pisa al scraper para la gran mayoría de los casos —
      // confirmado en DB que la precedencia "contenido primero" del RFC del
      // 12/8/2026 (commit 04f5858) generó 524 comercios con promos repartidas
      // en categorías distintas (ej. Farmacity con promos en "Salud y Belleza"
      // en vez de "Farmacias", Havanna repartido en 3 categorías), revirtiendo
      // sin querer el fix original del 17/6/2026.
      // Excepción explícita: Club La Nación (source === 'club-lanacion') sí
      // necesita que gane la señal de contenido, porque reparte beneficios de
      // un mismo comercio en rubros genuinamente distintos (ej. YPF:
      // combustible vs. lubricante vs. tienda) — ese caso puntual usa la
      // cascada propia del scraper (ver clublanacion.ts) en vez de forzar la
      // categoría curada del comercio.
      let catMatch: typeof categories[number] | undefined;
      const contentCategoryWins = p.source === 'club-lanacion';
      if (contentCategoryWins) {
        catMatch = categories.find(c =>
          normalizeStr(c.name) === normalizeStr(p.categoria ?? '')
        );
      }
      // 1. defaultCategoryId del comercio (curado manualmente)
      if (!catMatch && p.storeName) {
        const knownCom = (commerces as any[]).find((c: any) => normalizeStr(c.name) === normalizeStr(p.storeName ?? ''));
        if (knownCom?.defaultCategoryId) {
          catMatch = categories.find(c => c.id === knownCom.defaultCategoryId) ?? undefined;
        }
      }
      // 2. Categoría del scraper (si el comercio no tiene curación propia)
      if (!catMatch) {
        catMatch = categories.find(c =>
          normalizeStr(c.name) === normalizeStr(p.categoria ?? '')
        );
      }
      // 3. detectCategoria sobre comercio+título como fallback genérico
      if (!catMatch) {
        const detected = detectCategoria(`${p.storeName ?? ''} ${p.title ?? ''}`);
        if (detected) {
          catMatch = categories.find(c => normalizeStr(c.name) === normalizeStr(detected));
        }
      }
      if (!catMatch) {
        if (!sinCategoria) { skippedNoCategory++; continue; }
        catMatch = sinCategoria;
      }

      // ── Comercio ──────────────────────────────────────────────────────────
      let comMatch = commerces.find((c: any) =>
        normalizeStr(c.name) === normalizeStr(p.storeName ?? '')
      );

      // ── Promos genéricas "Cencosud" (no son comercios reales) ──────────────
      // Macro/AmEx etc. traen storeName "CENCOSUD PRODUCTOS SELECCIONADOS" o
      // "Especial Cencosud" para promos que aplican a todas las cadenas del
      // grupo → repartir entre Jumbo/Disco/Vea en vez de crear un comercio ficticio.
      let multiComMatches: any[] | undefined;
      if (!comMatch && p.storeName && CENCOSUD_GENERIC_NAMES.has(normalizeStr(p.storeName))) {
        const cencosudTargets = ['jumbo', 'disco', 'vea']
          .map(name => commerces.find((c: any) => normalizeStr(c.name) === name))
          .filter(Boolean) as any[];
        if (cencosudTargets.length === 3) {
          multiComMatches = cencosudTargets;
        }
      }

      // ── Detección de promos multi-comercio ("Disco y Vea", "X & Y") ────────
      // Si el nombre completo no matcheó un comercio exacto y ambas partes
      // separadas por "y"/"&" matchean comercios reales distintos, duplicar
      // la promo en cada uno en vez de crear/usar un comercio combinado ficticio.
      // Bug confirmado 25/11/2026 (reporte Pablo, promo BBVA id=88930): "Super Y
      // Combustible" matcheaba la mitad "Combustible" contra el comercio-placeholder
      // genérico "Combustible" (nombre = categoría, no una cadena real) y, en otra
      // corrida, "Supermercados Y Combustible" matcheaba "Supermercados" contra el
      // placeholder "supermercados" — generando 2-3 comercios/promos ficticios
      // distintos para la misma promo real. Fix: una mitad que matchea un comercio
      // cuyo nombre normalizado es igual al de una categoría real (son los
      // placeholders genéricos, no cadenas) nunca es válida como mitad de un split.
      const isGenericCategoryCommerce = (c: any) =>
        categories.some(cat => normalizeStr(cat.name) === normalizeStr(c.name));
      if (!comMatch && !multiComMatches && p.storeName && /\s(y|&)\s/i.test(p.storeName)) {
        const parts = p.storeName.split(/\s+(?:y|&)\s+/i).map((s: string) => s.trim()).filter(Boolean);
        if (parts.length === 2) {
          const matches = parts.map((part: string) => matchCommerceByName(part, commerces, commerceAliases));
          if (
            matches[0] && matches[1] && matches[0].id !== matches[1].id &&
            !isGenericCategoryCommerce(matches[0]) && !isGenericCategoryCommerce(matches[1])
          ) {
            multiComMatches = matches;
          }
        }
      }

      if (!comMatch && !multiComMatches && p.storeName) {
        comMatch = matchCommerceByName(p.storeName, commerces, commerceAliases);
      }

      if (comMatch && isBrokenLogo(comMatch.logoUrl) && isUsableLogoUrl(p.storeLogoUrl)) {
        comMatch = await prisma.commerce.update({
          where: { id: comMatch.id },
          data: { logoUrl: p.storeLogoUrl }
        });
        // Actualizar en la lista local para siguientes promos del mismo scrape
        const idx = commerces.findIndex((c: any) => c.id === comMatch!.id);
        if (idx !== -1) commerces[idx] = comMatch;
        invalidateCommercesCache();
      }

      if (!comMatch && !multiComMatches && p.storeName && toSlug(p.storeName)) {
        const slug = toSlug(p.storeName);
        comMatch = await prisma.commerce.upsert({
          where: { slug },
          update: {
            name: p.storeName,
            ...(isUsableLogoUrl(p.storeLogoUrl) ? { logoUrl: p.storeLogoUrl } : {})
          },
          create: {
            name: p.storeName,
            slug,
            active: true,
            ...(isUsableLogoUrl(p.storeLogoUrl) ? { logoUrl: p.storeLogoUrl } : {})
          },
        });
        commerces = [...commerces, comMatch];
        invalidateCommercesCache();
      }

      const commerceTargets: any[] = multiComMatches ?? (comMatch ? [comMatch] : []);
      if (commerceTargets.length === 0) {
        skippedNoCommerce++;
        continue;
      }
      comMatch = commerceTargets[0];

      // ── Sucursales (ej. BBVA trae canalesVenta.sucursales por promo) ───────
      if (p.branches && p.branches.length > 0) {
        let existing = branchesByCommerce.get(comMatch.id);
        if (!existing) {
          existing = await prisma.commerceBranch.findMany({
            where: { commerceId: comMatch.id },
            select: { lat: true, lng: true },
          });
          branchesByCommerce.set(comMatch.id, existing);
        }
        const branchSource = p.source ?? 'BBVA';
        for (const b of p.branches) {
          // Evitar duplicar un pin ya existente (OSM u otra fuente) a ~100m o menos
          const isDuplicate = existing.some(e => distanceKm(e.lat, e.lng, b.lat, b.lng) < 0.1);
          if (isDuplicate) continue;
          const osmId = `${b.lat.toFixed(5)},${b.lng.toFixed(5)}`;
          await prisma.commerceBranch.upsert({
            where: { source_osmId: { source: branchSource, osmId } },
            update: { address: b.address, city: b.city, commerceId: comMatch.id },
            create: { commerceId: comMatch.id, address: b.address, city: b.city, lat: b.lat, lng: b.lng, source: branchSource, osmId },
          });
          existing.push({ lat: b.lat, lng: b.lng });
        }
      }

      // ── Redes de tarjeta con tipo (crédito/débito) ────────────────────────
      // Mergear redes de todos los items del grupo (distintas redes pueden venir
      // en ScrapedPromos separadas con mismo title+sourceUrl, ej: Macro AmEx + Mastercard + Visa)
      const allGroupNetworks: CardNetworkWithType[] = group.flatMap((g: any) =>
        Array.isArray(g.cardNetworks) ? g.cardNetworks : []
      );

      const resolvedCardNetworks: Array<{ cardNetworkId: string | null; cardType: 'CREDIT' | 'DEBIT' | null; cardSegmentId: string | null }> = [];

      if (allGroupNetworks.length > 0) {
        const seen = new Set<string>();
        for (const item of allGroupNetworks) {
          // Si viene con nombre exacto de red y segmento (ej: Macro), buscar cardSegment directo
          let segmentId: string | null = null;
          let networkId: string | null = null;

          if (item.cardNetworkName && item.segmentName) {
            const segMatch = cardSegments.find(cs =>
              normalizeStr(cs.cardNetwork.name) === normalizeStr(item.cardNetworkName!) &&
              normalizeStr(cs.name) === normalizeStr(item.segmentName!)
            );
            segmentId = segMatch?.id ?? null;
            networkId = segMatch?.cardNetworkId ?? null;
          }

          // Fallback: buscar por nombre genérico de red
          if (!networkId) {
            const netMatch = cardNetworks.find(cn =>
              normalizeStr(cn.name).includes(normalizeStr(item.network)) ||
              normalizeStr(item.network).includes(normalizeStr(cn.name)) ||
              (normalizeStr(item.network) === 'american express' && normalizeStr(cn.name).includes('american'))
            );
            networkId = netMatch?.id ?? null;
          }

          const key = segmentId ? `seg:${segmentId}` : `net:${networkId ?? 'null'}|${item.type}`;
          if (seen.has(key)) continue;
          seen.add(key);
          resolvedCardNetworks.push({ cardNetworkId: networkId, cardType: item.type, cardSegmentId: segmentId });
        }
      } else {
        resolvedCardNetworks.push({ cardNetworkId: null, cardType: null, cardSegmentId: null });
      }


      // ── Bancos ────────────────────────────────────────────────────────────
      const resolvedBankIds: (string | null)[] = [];
      if (p.bankNames && p.bankNames.length > 0) {
        for (const bankItem of p.bankNames) {
          const bankName = typeof bankItem === 'string' ? bankItem : (bankItem?.name || '');
          const bankMatch = banks.find(b =>
            (bankName && (normalizeStr(b.name).includes(normalizeStr(bankName)) || normalizeStr(bankName).includes(normalizeStr(b.name)))) ||
            (bankItem?.bcraCode && (b.bcraCode === bankItem.bcraCode || b.codigoModo === bankItem.bcraCode))
          );
          resolvedBankIds.push(bankMatch?.id ?? null);
        }
      } else {
        resolvedBankIds.push(null);
      }

      // ── Wallets ───────────────────────────────────────────────────────────

      const resolvedWalletIds: (string | null)[] = [];
      if (p.walletNames && p.walletNames.length > 0) {
        for (const walletName of p.walletNames) {
          const walletMatch = wallets.find(w =>
            normalizeStr(w.name) === normalizeStr(walletName) ||
            normalizeStr(walletName).includes(normalizeStr(w.name))
          );
          console.log(`[WALLET MATCH] buscando: "${walletName}" → encontrado: ${walletMatch?.name ?? 'null'}`);
          resolvedWalletIds.push(walletMatch?.id ?? null);
        }
      } else {

        resolvedWalletIds.push(null);
      }

      // ── Descuentos únicos del grupo (30% reintegro + 6 CSI, etc.) ─────────
      const uniqueDiscounts: Array<{ discountValue: number; discountType: string; nxmN?: number | null; nxmM?: number | null }> = Array.from(
        new Map<string, { discountValue: number; discountType: string; nxmN?: number | null; nxmM?: number | null }>(
          group
            .filter((g: any) => g.discount)
            .map((g: any): [string, { discountValue: number; discountType: string; nxmN?: number | null; nxmM?: number | null }] => {
              const type: string = g.discountType || 'PERCENTAGE_REINTEGRO';
              if (type === 'NXM') {
                // "2x1", "3x2", etc. → nxmN compra, nxmM paga
                const m = String(g.discount || '').match(/(\d+)\s*[xX]\s*(\d+)/);
                const nxmN = m ? parseInt(m[1]) : 2;
                const nxmM = m ? parseInt(m[2]) : 1;
                return [`NXM-${nxmN}-${nxmM}`, { discountValue: 0, discountType: type, nxmN, nxmM }];
              }
              const val = parseFloat(String(g.discount || '0'));
              return [`${val}-${type}`, { discountValue: val, discountType: type }];
            })
        ).values()
      );
      console.log(`[Route DEBUG] "${p.title}" → ${uniqueDiscounts.length} descuento(s):`, uniqueDiscounts);

      // ── Requirements: banco × wallet × red × descuento ────────────────────
      // Cuando hay wallet, no asignar cardNetwork (la billetera define el pago).
      // Solo agregar entrada null si hay wallet para que wallet-only no quede sin requirement.
      // Si no hay wallet y ya hay redes específicas, NO agregar null (evita matchear cualquier tarjeta).
      const hasWallet = resolvedWalletIds.some(w => w !== null)
      const hasSpecificNetworks = resolvedCardNetworks.some(n => n.cardNetworkId !== null)
      // Si hay wallets Y redes específicas, agregar null wallet para crear requirements de tarjeta también
      const walletIdsForLoop = hasWallet && hasSpecificNetworks && !resolvedWalletIds.includes(null)
        ? [...resolvedWalletIds, null]
        : resolvedWalletIds;
      const networksForLoop = resolvedCardNetworks.some(n => n.cardNetworkId === null)
        ? resolvedCardNetworks
        : hasWallet
          ? [...resolvedCardNetworks, { cardNetworkId: null, cardType: null, cardSegmentId: null }]
          : resolvedCardNetworks;

      const reqData: any[] = [];
      for (const bankId of resolvedBankIds) {
        for (const walletId of walletIdsForLoop) {
          for (const networkWithType of networksForLoop) {
            // Evitar combinaciones imposibles: wallet + red de tarjeta específica
            if (walletId && networkWithType.cardNetworkId) continue;
            // Evitar requirement fantasma: sin banco, sin wallet, sin red
            // Excepción: accountType JUBILADO/HABERES/ANSES es un constraint válido sin entidad bancaria
            const hasAccountConstraint = p.accountType && p.accountType !== 'ANY'
            if (!bankId && !walletId && !networkWithType.cardNetworkId && !hasAccountConstraint) continue;
            for (const discount of uniqueDiscounts) {
              let segmentId = null;
              if (bankId && p.segment) {
                const bankObj = banks.find(b => b.id === bankId);
                if (bankObj && bankObj.segments) {
                  const segMatch = bankObj.segments.find(s => normalizeStr(s.name) === normalizeStr(p.segment));
                  if (segMatch) segmentId = segMatch.id;
                }
              }

              reqData.push({
                bankId,
                walletId,
                cardNetworkId: networkWithType.cardNetworkId,
                cardSegmentId: (networkWithType as any).cardSegmentId ?? null,
                cardType: networkWithType.cardType,
                paymentChannel: (['ANY', 'QR', 'NFC', 'TARJETA_FISICA', 'TRANSFERENCIA', 'DINERO_EN_CUENTA'].includes(p.paymentChannel) ? p.paymentChannel : 'ANY') as any,
                accountType: (p.accountType as any) ?? 'ANY',
                discountType: discount.discountType,
                discountValue: discount.discountValue,
                nxmN: discount.nxmN ?? null,
                nxmM: discount.nxmM ?? null,
                cap: p.cap != null ? parseFloat(String(p.cap)) : null,
                capUnlimited: p.capUnlimited ?? false,
                capPeriod: (p.capPeriod as any) ?? null,
                capTarget: (p.capTarget as any) ?? (p.cap ? 'USER' : null),
                minPurchase: p.minPurchase != null ? parseFloat(String(p.minPurchase)) : null,
                cardTier: (p.cardTier as any) ?? null,
                segment: p.segment ?? null,
                segmentId: segmentId,
                note: p.note ?? null,
              });
            }
          }
        }
      }

      if (p.title.includes('40%')) {
        console.log(`[Route DEBUG] reqData para "${p.title}":`, JSON.stringify(reqData.slice(0, 3), null, 2));
      }

      // Deduplicar requirements por combinación única de entidad + descuento
      // (evita duplicados cuando un scraper genera la misma entidad por múltiples variantes de tarjeta)
      {
        const seen = new Set<string>();
        const deduped: any[] = [];
        for (const r of reqData) {
          const key = [r.bankId, r.walletId, r.cardNetworkId, r.cardSegmentId, r.discountType, r.discountValue].join('|');
          if (!seen.has(key)) { seen.add(key); deduped.push(r); }
        }
        reqData.length = 0;
        reqData.push(...deduped);
      }

      // Generar slug descriptivo para SEO
      const firstDiscount = uniqueDiscounts[0]
      const firstBank = resolvedBankIds[0] ? banks.find(b => b.id === resolvedBankIds[0])?.name : null
      const firstWallet = resolvedWalletIds[0] ? wallets.find(w => w.id === resolvedWalletIds[0])?.name : null

      const salesChannel = p.salesChannel
        ?? detectSalesChannel(`${p.title} ${p.description} ${p.sourceText ?? ''}`)

      // ── Generar slug + promoData por cada comercio destino ────────────────
      // (normalmente 1, pero 2 si es una promo multi-comercio "Disco y Vea")
      for (const target of commerceTargets) {
        const baseSlug = generatePromoSlug({
          storeName: multiComMatches ? target.name : (p.storeName || target.name),
          discountValue: firstDiscount?.discountValue ?? 0,
          discountType: firstDiscount?.discountType ?? 'PERCENTAGE_DESCUENTO',
          bankName: firstBank,
          walletName: firstWallet,
          validDays: p.validDays,
          title: p.title,
        })

        // Desnormalizar campos de ordenamiento (mantenidos en sync con la DB)
        const pctReqsForSort = reqData.filter(r =>
          r.discountType !== 'CUOTAS_SIN_INTERES' &&
          r.discountType !== 'NXM' &&
          r.discountType !== 'FIXED_AMOUNT' &&
          (r.discountValue ?? 0) > 0
        )
        const maxDiscountPct = pctReqsForSort.length > 0
          ? Math.round(Math.max(...pctReqsForSort.map((r: any) => r.discountValue ?? 0)))
          : null
        const hasNxmReq = reqData.some((r: any) => r.discountType === 'NXM')
        const isCSIOnly = pctReqsForSort.length === 0 && !hasNxmReq

        const promoData = {
          title: p.title,
          description: p.description || '',
          // p.stackable=null significa "el scraper no encontró ninguna mención de
          // acumulable/no acumulable" (no significa "no acumulable"). Se deja undefined
          // para que en un update Prisma no toque el campo (conserva el valor existente,
          // por si fue corregido a mano), y solo en un create aplica el default false
          // — igual que antes, pero sin pisar datos ya buenos en cada re-scrape.
          stackable: p.stackable ?? undefined,
          validFrom: (() => {
            const d = p.validFrom ? new Date(p.validFrom) : new Date()
            return isNaN(d.getTime()) ? new Date() : d
          })(),
          validUntil: (() => {
            const d = p.validUntil ? new Date(p.validUntil) : endOfMonth
            return isNaN(d.getTime()) ? endOfMonth : d
          })(),
          validDays: p.validDays ?? 127,
          specificDates: p.specificDates ? JSON.stringify(p.specificDates) : null,
          categoryId: catMatch.id,
          commerceId: target.id,
          status: 'ACTIVE' as const,
          sourceUrl: p.sourceUrl ?? null,
          source: p.source ?? null,
          externalId: p.externalId ?? null,
          sourceText: p.sourceText ?? null,
          salesChannel: normalizeSalesChannel(salesChannel),
          commerceNote: p.commerceNote ?? p.note ?? null,
          validFromHour: p.validFromHour ?? null,
          validToHour: p.validToHour ?? null,
          maxDiscountPct,
          isCSIOnly,
        };

        resolvedItems.push({ promoData, reqData, baseSlug, sourceUrl: p.sourceUrl, source: p.source, externalId: p.externalId, title: p.title, commerceId: target.id });
      }
    }

    // ── FASE 2: Pre-cargar promos existentes con fingerprint ──────────────────
    // Cargamos todas las promos de los comercios involucrados (IN es mucho más eficiente
    // que un OR con 1000+ condiciones individuales que puede truncar o fallar en Neon).
    // Trocear en chunks (18/12/2026): con scrapers de alto volumen (ej. Macro, que puede
    // involucrar 3000+ comercios distintos en una sola corrida) un único IN con miles de
    // ids + requirements anidados generaba un resultset tan grande que Postgres tiraba
    // "out of memory" (code 53200) incluso en un compute de 1 CU — el problema no era
    // RAM insuficiente sino el tamaño del plan/resultset de una sola query. Pedirlo en
    // lotes de 300 ids mantiene cada query acotada sin cambiar el resultado final.
    const involvedCommerceIds = [...new Set(resolvedItems.map(i => i.commerceId))]
    const COMMERCE_CHUNK = 300;
    const selectExistingPromo = {
      id: true, title: true, commerceId: true, sourceUrl: true, source: true, externalId: true, slug: true, status: true,
      validFrom: true, validUntil: true, validDays: true, maxDiscountPct: true, isCSIOnly: true,
      salesChannel: true, categoryId: true, commerceNote: true, validFromHour: true, validToHour: true,
      requirements: {
        select: {
          bankId: true, walletId: true, cardNetworkId: true, cardSegmentId: true,
          discountType: true, discountValue: true, paymentChannel: true, cardType: true,
          cap: true, capPeriod: true, minPurchase: true,
        }
      }
    } as const;
    const existingPromos: Array<Awaited<ReturnType<typeof prisma.promo.findFirstOrThrow<{ select: typeof selectExistingPromo }>>>> = [];
    for (let i = 0; i < involvedCommerceIds.length; i += COMMERCE_CHUNK) {
      const chunk = involvedCommerceIds.slice(i, i + COMMERCE_CHUNK);
      const batch = await prisma.promo.findMany({
        where: {
          commerceId: { in: chunk }
        },
        select: selectExistingPromo
      });
      existingPromos.push(...batch);
    }

    // Una URL es clave única si tiene # (fragmento) O si contiene /detalle/ con un ID numérico
    const isUniqueUrl = (url?: string | null) =>
      !!url && (url.includes('#') || /\/detalle\/\d+/.test(url));
    const byUrl = new Map(existingPromos.filter(p => isUniqueUrl(p.sourceUrl)).map(p => [p.sourceUrl!, p]));
    // Normalizar sufijos de estado transitorio ("(Próximamente)", "(Eminent)") antes de
    // armar la clave de matching: el scraper reescribe el título sin el sufijo cuando una
    // promo pasa de "viene pronto" a "ya activa" (o viceversa), y sin esto el match por
    // título exacto fallaba, generando una fila duplicada en vez de actualizar la existente
    // (hallazgo 17/10/2026, 223 duplicados detectados en Galicia).
    const normalizeTitleKey = (t: string) => t.replace(/\s*\((Pr[oó]ximamente|Eminent)\)\s*$/i, '').trim();
    const byKey = new Map(existingPromos.map(p => [`${normalizeTitleKey(p.title)}|${p.commerceId}`, p]));
    // Identidad externa (source+externalId): clave primaria de matching cuando el scraper
    // la provee (ej. Club La Nación, benefit-card id). Necesario para páginas multi-beneficio
    // donde varias promos comparten el mismo sourceUrl y no pueden distinguirse por URL sola.
    const byExternalId = new Map(
      existingPromos.filter(p => p.source && p.externalId).map(p => [`${p.source}|${p.externalId}`, p])
    );
    // Acotado (18/12/2026): antes traía el slug de TODA la tabla Promo (78000+ filas)
    // sin filtro, sumando presión de memoria a la query de arriba en runs de alto volumen.
    // Solo hace falta chequear colisión contra los baseSlug que este run va a generar.
    const candidateBaseSlugs = [...new Set(resolvedItems.map(i => i.baseSlug))];
    const existingSlugs = new Set(
      (await prisma.promo.findMany({ where: { slug: { in: candidateBaseSlugs } }, select: { slug: true } }))
        .map(p => p.slug).filter(Boolean)
    );

    // Deduplicar resolvedItems: si el mismo (commerceId, título normalizado) aparece
    // varias veces (distintos slots MODO para el mismo comercio), quedarse con el primero.
    {
      const seen = new Set<string>();
      const deduped: typeof resolvedItems = [];
      for (const item of resolvedItems) {
        const key = `${item.commerceId}|${item.title.toLowerCase().trim()}`;
        if (!seen.has(key)) { seen.add(key); deduped.push(item); }
      }
      resolvedItems.length = 0;
      resolvedItems.push(...deduped);
    }

    // ── FASE 3: Guardar en batches paralelos de 10 ────────────────────────────
    const newPromoIds: string[] = []
    const updatedPromoIds: string[] = []
    const touchedPromoSlugs: string[] = []

    const savePromo = async (item: ResolvedItem) => {
      const { promoData, reqData, baseSlug, sourceUrl, source, externalId, title, commerceId } = item;
      // Precedencia de matching: identidad externa (source+externalId) > sourceUrl única > title+commerceId.
      // source+externalId es la más confiable (sobrevive cambios de título/descuento entre reruns),
      // necesaria para páginas multi-beneficio (ej. Club La Nación) donde varias promos comparten sourceUrl.
      const byExternalIdMatch = (source && externalId) ? byExternalId.get(`${source}|${externalId}`) : undefined;
      // byUrl puede mapear a una promo con distinto título si el scraper genera
      // múltiples promos del mismo item (misma URL, distinto discountType).
      // En ese caso ignorar byUrl y caer en byKey.
      const byUrlMatch = isUniqueUrl(sourceUrl) ? byUrl.get(sourceUrl!) : undefined;
      const existing = byExternalIdMatch
        ?? ((byUrlMatch && byUrlMatch.title === title) ? byUrlMatch : byKey.get(`${normalizeTitleKey(title)}|${commerceId}`));

      if (existing) {
        // Comparar fingerprint — si nada cambió, skip total (0 queries)
        const newFp = promoFingerprint(promoData, reqData);
        const existingFp = promoFingerprint(existing, (existing as any).requirements ?? []);
        if (newFp === existingFp) {
          skippedUnchanged++;
          processedCount++;
          return; // sin cambios, no tocar la DB
        }
        if (fpMismatchCount < 3) {
          console.log(`[FP DIFF] "${title}": new=${newFp} | old=${existingFp}`)
        }
        fpMismatchCount++;
        changedCommerceIds.add(commerceId);
        try {
          await prisma.promoRequirement.deleteMany({ where: { promoId: existing.id } });
          let slug = baseSlug;
          if (existingSlugs.has(slug) && existing.slug !== slug) slug = `${baseSlug}-${existing.id.slice(-4)}`;
          // Si el scraper trae un validUntil nuevo y vigente para una promo que había quedado
          // EXPIRED (venció y el sitio la volvió a publicar con fecha renovada), reactivarla.
          const newValidUntil = promoData.validUntil instanceof Date ? promoData.validUntil : (promoData.validUntil ? new Date(promoData.validUntil) : null)
          const renewedAndValid = existing.status === 'EXPIRED' && (!newValidUntil || newValidUntil >= new Date())
          const nextStatus = renewedAndValid ? 'ACTIVE' : existing.status;
          await prisma.promo.update({ where: { id: existing.id }, data: { ...promoData, slug, status: nextStatus, requirements: { create: reqData } } });
          updatedPromoIds.push(existing.id);
          touchedPromoSlugs.push(slug);
        } catch (e: any) {
          if (e?.code === 'P2002') {
            // Slug duplicado al actualizar — skipear, ya existe una promo con ese slug
          } else throw e;
        }
      } else {
        let slug = baseSlug;
        if (existingSlugs.has(slug)) slug = `${baseSlug}-${Date.now().toString(36)}`;
        existingSlugs.add(slug);
        try {
          const created = await prisma.promo.create({ data: { ...promoData, stackable: promoData.stackable ?? false, slug, status: 'DRAFT', requirements: { create: reqData } } });
          newPromoIds.push(created.id);
          touchedPromoSlugs.push(slug);
          changedCommerceIds.add(commerceId);
        } catch (e: any) {
          if (e?.code === 'P2002') {
            // Slug duplicado — skipear silenciosamente, es una promo duplicada
          } else throw e;
        }
      }
      processedCount++;
    };

    // BATCH bajado de 5 a 3 (9/10/2026): cada savePromo con cambios reales hace
    // hasta 2 queries secuenciales (deleteMany+update, o create) — con 5 en paralelo
    // más las queries de FASE 1/2 corriendo en la misma instancia serverless, se
    // llegaba a saturar el pool de Prisma (connection_limit=10 en DATABASE_URL) y
    // tirar "Timed out fetching a new connection from the connection pool" en
    // corridas grandes (ej. Macro, 500 promos nuevas por HTTP batch). Con 3 en
    // paralelo queda margen para las demás queries concurrentes de la misma request.
    const BATCH = 3;
    for (let i = 0; i < resolvedItems.length; i += BATCH) {
      await Promise.all(resolvedItems.slice(i, i + BATCH).map(savePromo));
      console.log(`[Scrape] Batch ${Math.floor(i / BATCH) + 1}/${Math.ceil(resolvedItems.length / BATCH)} — ${Math.min(i + BATCH, resolvedItems.length)}/${resolvedItems.length}`);
    }

    console.log(`[Scrape] ✅ Procesadas: ${processedCount} | Sin cambios (skip): ${skippedUnchanged} | Sin categoría: ${skippedNoCategory} | Sin comercio: ${skippedNoCommerce}`);

    // Actualizar activePromoCount solo en comercios que realmente cambiaron.
    // Un solo groupBy en vez de un count() por comercio: evita abrir N conexiones
    // extra al pool justo al final de cada batch del scraper (causa de los timeouts
    // de pool en corridas grandes como Macro).
    const affectedCommerceIds = Array.from(changedCommerceIds)
    if (affectedCommerceIds.length > 0) {
      const counts = await prisma.promo.groupBy({
        by: ['commerceId'],
        where: { commerceId: { in: affectedCommerceIds }, status: 'ACTIVE' },
        _count: { _all: true },
      })
      const countByCommerce = new Map(counts.map(c => [c.commerceId, c._count._all]))
      for (let i = 0; i < affectedCommerceIds.length; i += 5) {
        await Promise.all(affectedCommerceIds.slice(i, i + 5).map((cid) =>
          prisma.commerce.update({ where: { id: cid }, data: { activePromoCount: countByCommerce.get(cid) ?? 0 } })
        ))
      }
    }

    if (processedCount > 0) {
      await invalidatePublicPromosCache();
      invalidateCategoriesCache();

      // alwaysBySlug: true — el scraper es un flujo automático, nunca debe caer
      // al fallback global (incidente 25/11/2026, ver CLAUDE.md), aunque un run
      // toque miles de slugs.
      let affectedCommerceSlugs: string[] = []
      if (affectedCommerceIds.length > 0) {
        const affectedCommerces = await prisma.commerce.findMany({
          where: { id: { in: affectedCommerceIds } },
          select: { slug: true },
        })
        affectedCommerceSlugs = affectedCommerces.map(c => c.slug)
      }
      await invalidatePromoDetailBySlugs(touchedPromoSlugs, { alwaysBySlug: true, commerceSlugs: affectedCommerceSlugs });
      if (affectedCommerceSlugs.length > 0) {
        await invalidateCommerceDetailBySlugs(affectedCommerceSlugs, { alwaysBySlug: true })
      }
      // Bancos: se mantiene invalidación global — ningún caller trackea bankId por requirement tocado,
      // y el volumen de páginas de banco es chico (no justifica agregar ese tracking ahora).
      invalidateBankDetailCache();
    }

    // Invalidación incremental del Financial Match Index para las promos
    // tocadas en este run (fire-and-forget, no bloquea la respuesta del scraper).
    // Ver lib/financialMatchIndex.ts.
    const touchedPromoIds = [...newPromoIds, ...updatedPromoIds]
    if (touchedPromoIds.length > 0) {
      import('@/lib/financialMatchIndex')
        .then(({ invalidateForPromoIds }) => invalidateForPromoIds(touchedPromoIds))
        .then(({ profilesRecalculated, rows }) => {
          console.log(`[FinancialMatchIndex] Invalidación incremental: ${profilesRecalculated} perfiles recalculados, ${rows} filas`)
        })
        .catch((e) => console.error('[FinancialMatchIndex] Error en invalidación incremental:', e))
    }

    // Disparar notificaciones push para las promos nuevas (fire-and-forget)
    if (newPromoIds.length > 0) {
      const baseUrl = process.env.NEXTAUTH_URL || 'http://localhost:3000'
      fetch(`${baseUrl}/api/push/notify`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${process.env.VTEX_SESSION_SECRET}`,
        },
        body: JSON.stringify({ promoIds: newPromoIds }),
      }).catch((e) => console.error('[push/notify] Error:', e))
    }

    if (runId) {
      await prisma.scraperRun.update({
        where: { id: runId },
        data: {
          status: 'success',
          finishedAt: new Date(),
          found: flatPromos.length,
          processed: processedCount,
          skipped: skippedUnchanged,
        },
      }).catch((e) => console.error('[ScraperRun] Error actualizando a success:', e));
    }

    // Trigger post-scraping del batch warm de HomeDecisionSnapshot (Prioridad 2,
    // Parte A — cpo-a-cto-dictamen-arquitectura-snapshot-async-25-8-2026.md):
    // si hubo promos nuevas/actualizadas, promoPoolVersion cambió para todos los
    // usuarios con perfil, invalidando sus snapshots. Fire-and-forget para que la
    // DB "amanezca" con los snapshots recalculados antes del próximo login.
    if (processedCount > 0 && !skipWarmup) {
      const baseUrl = process.env.NEXTAUTH_URL || 'http://localhost:3000'
      fetch(`${baseUrl}/api/admin/snapshots/warm`, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${process.env.VTEX_SESSION_SECRET}` },
      }).catch((e) => console.error('[snapshots/warm] Error:', e))
    }



    return NextResponse.json({
      message: 'Scraping completado con éxito',
      totalFound: flatPromos.length,
      totalGrouped: grouped.size,
      processed: processedCount,
      skippedUnchanged,
      skippedNoCategory,
      skippedNoCommerce,
      flagged: flaggedPromos.map((p: any) => ({
        title: p.title,
        storeName: p.storeName,
        sourceUrl: p.sourceUrl,
        description: p.description,
      })),
    });

  } catch (error) {
    console.error('Error scrapeando:', error);
    if (runId) {
      await prisma.scraperRun.update({
        where: { id: runId },
        data: { status: 'error', finishedAt: new Date(), message: String(error).slice(0, 500) },
      }).catch((e) => console.error('[ScraperRun] Error actualizando a error:', e));
    }
    return NextResponse.json({ error: String(error), scraperId: scraperFilterForLog }, { status: 500 });
  }
}
