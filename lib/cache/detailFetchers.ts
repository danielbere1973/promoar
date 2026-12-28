import { unstable_cache } from 'next/cache'
import { prisma } from '@/lib/prisma'
import { PROMO_DETAIL_TAG, promoDetailIdTag, COMMERCE_DETAIL_TAG, commerceDetailIdTag, commerceAuxTag } from '@/lib/cache/detailCache'

// Logs de producción (29/11/2026) muestran [cache-miss] duplicado para las 3
// entradas (promo-detail, promo-aux-bundle, comercio-detail) DENTRO del mismo
// requestId de Vercel, a veces con timestamp idéntico al milisegundo — ej.
// comercio-detail supermercados-lec x2 en el mismo request. cache() de React
// (ver node_modules/next/dist/compiled/react/cjs/react.development.js,
// cache$1: busca por identidad de función en un Map vía
// ReactCurrentCache.current.getCacheForType) solo dedupea si ambas llamadas
// comparten el mismo dispatcher activo en ReactCurrentCache — generateMetadata
// se resuelve "eager" (ver node_modules/next/dist/lib/metadata/resolve-metadata.js,
// collectMetadataExportPreloading: llama cada generateMetadata de forma
// concurrente y guarda el resolver) y puede no compartir el mismo dispatcher
// que el render del componente de página — un thread sin resolver de Vercel
// Community (next@14.1.0) reporta el mismo síntoma (getItem logueado 2 veces
// en layout+page) sin causa confirmada. En vez de perseguir la causa exacta
// dentro del runtime de React/Next (código minificado, sin acceso al backend
// de FetchCache), se reemplaza cache() por un Map manual de promesas en
// vuelo, keyado por nombre+args — dedupea sin importar cuántas veces ni desde
// qué fase del render se llame, mientras las llamadas se pisen en el tiempo.
// Entradas se autoeliminan al resolver (OK u error), así que el Map nunca
// crece sin límite aunque haya tráfico concurrente a slugs distintos.
const inFlight = new Map<string, Promise<unknown>>()

function dedupeInFlight<T>(key: string, run: () => Promise<T>): Promise<T> {
  const existing = inFlight.get(key)
  if (existing) return existing as Promise<T>
  const promise = run().finally(() => {
    inFlight.delete(key)
  })
  inFlight.set(key, promise)
  return promise
}

// LOG TEMPORAL 24H (27/12/2026, sacar después de esa ventana) — Pablo pidió
// saber cuántas visitas del bot detectado llegan a pegarle a Neon (cache-miss
// real de unstable_cache) vs cuántas se sirven desde caché, para dimensionar
// el impacto. OJO: no se puede leer headers()/IP acá ni en el page.tsx de
// /promos/[slug] o /comercios/[slug] sin forzar esas rutas a dynamic
// rendering (headers() hace bailout del renderizado estático) — eso
// rompería el SSG/ISR existente (generateStaticParams + revalidate=false),
// que es justo lo que "no tocar el caché" pide preservar. Por eso el
// hit/miss se loguea acá (sin IP/UA, fiel a qué pasó con Neon) y el
// middleware loguea por separado, de forma incondicional en cada request
// real, IP+UA+slug con su propio prefijo — se correlacionan por slug y
// timestamp cercano entre ambos logs de Vercel, no por un join en código.
const DETAIL_CACHE_LOG_ENABLED = process.env.NODE_ENV === 'production'

// Extraído de app/promos/[slug]/page.tsx y app/comercios/[slug]/page.tsx (antes
// acopladas al page.tsx de cada ruta) para que app/api/internal/warm-detail/route.ts
// pueda llamar exactamente a la misma función — mismo keyParts, mismos tags, mismo
// revalidate — que usan las páginas. Si hubiera dos implementaciones (una en el page,
// otra en el endpoint), Next.js las trataría como entradas de caché distintas y
// calentar desde el endpoint no tendría ningún efecto sobre lo que ve la página.
//
// NOTA (22/11/2026): el warm proactivo vía este endpoint quedó abandonado — ver
// CLAUDE.md, sección "Warm proactivo de /api/internal/warm-detail — ABANDONADO".
// makeGetPromoBySlug/makeGetCommerceBySlug siguen siendo la fuente de verdad del
// caché de detalle (las usan las páginas en cada visita), solo que ya no se
// "precalientan" desde afuera.

// unstable_cache exige un array de tags estático por función — no puede depender
// del resultado (acá no se conoce el promo.id hasta resolver el slug). Por eso se
// usa una factory: un unstable_cache nuevo por slug, con el tag `promo:<slug>` ya
// armado en ese momento. Next.js dedupea por keyParts + argumentos reales, no por
// identidad del closure, así que llamar a la factory de nuevo con el mismo slug en
// otro request (o desde el endpoint de warm) reusa la misma entrada de caché.
export function makeGetPromoBySlug(slug: string) {
  return unstable_cache(
    async (slug: string) => {
      if (process.env.NODE_ENV === 'production') console.log(`[cache-miss] promo-detail ${slug}`)
      const promo = await prisma.promo.findUnique({
        where: { slug },
        include: {
          commerce: true,
          category: true,
          requirements: {
            include: { bank: true, wallet: true, cardNetwork: true },
            orderBy: { discountValue: 'desc' },
          },
        },
      })
      return promo
    },
    ['promo-detail-by-slug'],
    { tags: [PROMO_DETAIL_TAG, promoDetailIdTag(slug)], revalidate: 2592000 },
  )
}

// Dedup manual en vez de cache() de React — ver comentario arriba de inFlight.
// El flag `wasMiss` se setea dentro del body cacheado (arriba) solo cuando
// unstable_cache de verdad ejecuta la query contra Neon — si el valor ya
// estaba en caché, ese body nunca corre y el flag queda en false: "hit" desde
// la perspectiva de carga a Neon, que es la métrica que importa acá (ver
// comentario de DETAIL_CACHE_LOG_ENABLED más arriba).
export function getCachedPromoBySlug(slug: string) {
  return dedupeInFlight(`promo-detail:${slug}`, async () => {
    let wasMiss = false
    const wrapped = unstable_cache(
      async (slug: string) => {
        wasMiss = true
        return prisma.promo.findUnique({
          where: { slug },
          include: {
            commerce: true,
            category: true,
            requirements: {
              include: { bank: true, wallet: true, cardNetwork: true },
              orderBy: { discountValue: 'desc' },
            },
          },
        })
      },
      ['promo-detail-by-slug'],
      { tags: [PROMO_DETAIL_TAG, promoDetailIdTag(slug)], revalidate: 2592000 },
    )
    const result = await wrapped(slug)
    if (DETAIL_CACHE_LOG_ENABLED) console.log(`[cache-${wasMiss ? 'miss' : 'hit'}] promo-detail ${slug}`)
    return result
  })
}

// Experimento A3: branches + other-promos + related-commerces (antes 3
// unstable_cache separados en app/promos/[slug]/page.tsx, cada uno tageado con
// [PROMO_DETAIL_TAG, commerceAuxTag(commerceSlug)]) se fusionan en UNA sola
// entrada con el mismo tag compuesto. La ficha de la promo (makeGetPromoBySlug
// arriba) queda sin cambios — solo se conoce el commerceSlug/categoryId DESPUÉS
// de resolver la promo, así que esta entrada se pide por separado, recién
// después de tener `promo`.
//
// invalidatePromoDetailBySlugs(slugs, { commerceSlugs }) ya revalida
// commerceAuxTag(commerceSlug) para cada comercio afectado — cubre esta entrada
// fusionada sin tocar la firma de esa función.
export function makeGetPromoAuxBundle(commerceSlug: string) {
  return unstable_cache(
    async (commerceId: string, excludePromoId: string, excludeCategoryId: string) => {
      if (process.env.NODE_ENV === 'production') console.log(`[cache-miss] promo-aux-bundle ${commerceSlug}`)
      const [branches, otherPromos, relatedPool] = await Promise.all([
        prisma.commerceBranch.findMany({
          where: { commerceId },
          take: 1,
        }),
        prisma.promo.findMany({
          where: { commerceId, status: 'ACTIVE', id: { not: excludePromoId } },
          include: {
            requirements: {
              include: { bank: true, wallet: true },
              orderBy: { discountValue: 'desc' },
              take: 1,
            },
          },
          orderBy: { maxDiscountPct: 'desc' },
          take: 6,
        }),
        prisma.commerce.findMany({
          where: {
            defaultCategoryId: { not: excludeCategoryId },
            id: { not: commerceId },
            activePromoCount: { gt: 0 },
          },
          select: {
            slug: true,
            name: true,
            logoUrl: true,
            defaultCategory: { select: { name: true, icon: true } },
            promos: {
              where: { status: 'ACTIVE' },
              select: { requirements: { orderBy: { discountValue: 'desc' }, take: 1, select: { discountValue: true, discountType: true } } },
              orderBy: [{ isCSIOnly: 'asc' }, { maxDiscountPct: 'desc' }],
              take: 1,
            },
          },
          orderBy: { activePromoCount: 'desc' },
          take: 40,
        }),
      ])

      const relatedCommerces = relatedPool
        .filter(c => c.promos[0]?.requirements[0])
        .sort((a, b) => (b.promos[0].requirements[0].discountValue ?? 0) - (a.promos[0].requirements[0].discountValue ?? 0))
        .slice(0, 8)

      return { branches, otherPromos, relatedCommerces }
    },
    ['promo-aux-bundle', commerceSlug],
    { tags: [PROMO_DETAIL_TAG, commerceAuxTag(commerceSlug)], revalidate: 604800 },
  )
}

// Dedup manual en vez de cache() de React. El bundle auxiliar solo se pide una
// vez desde app/promos/[slug]/page.tsx (no desde generateMetadata), pero el
// propio componente de página puede ejecutarse más de una vez por request (RSC
// payload + HTML) — igual necesita dedupe para no pagar 2 cache-miss por hit.
export function getCachedPromoAuxBundle(commerceSlug: string, commerceId: string, excludePromoId: string, excludeCategoryId: string) {
  return dedupeInFlight(
    `promo-aux-bundle:${commerceSlug}:${commerceId}:${excludePromoId}:${excludeCategoryId}`,
    () => makeGetPromoAuxBundle(commerceSlug)(commerceId, excludePromoId, excludeCategoryId),
  )
}

// Experimento A3 (ver plan-consolidacion-cache-detalle.md): antes, la ficha del
// comercio, la lista de promos (sin filtros de usuario) y las entidades del
// sidebar eran 3 entradas de unstable_cache separadas (ficha acá +
// makeGetCommercePromos/makeGetCommerceEntities en app/comercios/[slug]/page.tsx).
// Se fusionan en UNA sola entrada — misma invalidación de siempre
// (invalidateCommerceDetailBySlugs ya revalida commerceDetailIdTag Y
// commerceAuxTag para el mismo slug, así que cubre esta entrada fusionada sin
// cambios). La lista de promos usa `select` (no `include`) + `take: 60` para
// no inflar el tamaño de la entrada en comercios con cientos de promos activas
// (ej. Coto) — variante A del plan.
//
// `hasFilters` (catSlugs/entitySlugs por querystring) sigue sin cachear: ese
// camino ya usaba una query sin cache aparte en el page.tsx, sin cambios acá.
export function makeGetCommerceBySlug(slug: string) {
  return unstable_cache(
    async (slug: string) => {
      if (process.env.NODE_ENV === 'production') console.log(`[cache-miss] comercio-detail ${slug}`)
      const commerce = await prisma.commerce.findUnique({
        where: { slug },
        include: {
          defaultCategory: true,
          _count: { select: { branches: true } },
        },
      }).catch(() => null)
      if (!commerce) return null

      const startOfToday = new Date(); startOfToday.setHours(0, 0, 0, 0)
      const activeWhere = {
        commerceId: commerce.id,
        status: 'ACTIVE' as const,
        OR: [{ validUntil: null }, { validUntil: { gte: startOfToday } }],
      }

      const [promos, banks, wallets] = await Promise.all([
        prisma.promo.findMany({
          where: activeWhere,
          include: {
            category: { select: { name: true, icon: true, color: true, slug: true } },
            requirements: {
              include: {
                bank: { select: { name: true, slug: true, logoUrl: true } },
                wallet: { select: { name: true, slug: true, logoUrl: true } },
                cardNetwork: { select: { name: true, slug: true } },
                cardSegmentRef: { select: { name: true } },
              },
              orderBy: { discountValue: 'desc' },
            },
          },
          orderBy: { createdAt: 'desc' },
          take: 60,
        }),
        prisma.bank.findMany({
          where: { active: true, promoRequirements: { some: { promo: activeWhere, bankId: { not: null } } } },
          select: { id: true, name: true, slug: true, logoUrl: true },
          orderBy: { name: 'asc' },
        }),
        prisma.wallet.findMany({
          where: { active: true, promoRequirements: { some: { promo: activeWhere, walletId: { not: null } } } },
          select: { id: true, name: true, slug: true, logoUrl: true },
          orderBy: { name: 'asc' },
        }),
      ])

      const entities = [
        ...banks.map(b => ({ ...b, type: 'bank' as const })),
        ...wallets.map(w => ({ ...w, type: 'wallet' as const })),
      ]

      return { commerce, promos, entities }
    },
    ['commerce-detail-bundle'],
    { tags: [COMMERCE_DETAIL_TAG, commerceDetailIdTag(slug), commerceAuxTag(slug)], revalidate: 2592000 },
  )
}

// Dedup manual en vez de cache() de React — ver comentario arriba de inFlight.
// Mismo mecanismo de log hit/miss temporal que getCachedPromoBySlug (ver
// comentario de DETAIL_CACHE_LOG_ENABLED más arriba).
export function getCachedCommerceBySlug(slug: string) {
  return dedupeInFlight(`comercio-detail:${slug}`, async () => {
    let wasMiss = false
    const wrapped = unstable_cache(
      async (slug: string) => {
        wasMiss = true
        const commerce = await prisma.commerce.findUnique({
          where: { slug },
          include: {
            defaultCategory: true,
            _count: { select: { branches: true } },
          },
        }).catch(() => null)
        if (!commerce) return null

        const startOfToday = new Date(); startOfToday.setHours(0, 0, 0, 0)
        const activeWhere = {
          commerceId: commerce.id,
          status: 'ACTIVE' as const,
          OR: [{ validUntil: null }, { validUntil: { gte: startOfToday } }],
        }

        const [promos, banks, wallets] = await Promise.all([
          prisma.promo.findMany({
            where: activeWhere,
            include: {
              category: { select: { name: true, icon: true, color: true, slug: true } },
              requirements: {
                include: {
                  bank: { select: { name: true, slug: true, logoUrl: true } },
                  wallet: { select: { name: true, slug: true, logoUrl: true } },
                  cardNetwork: { select: { name: true, slug: true } },
                  cardSegmentRef: { select: { name: true } },
                },
                orderBy: { discountValue: 'desc' },
              },
            },
            orderBy: { createdAt: 'desc' },
            take: 60,
          }),
          prisma.bank.findMany({
            where: { active: true, promoRequirements: { some: { promo: activeWhere, bankId: { not: null } } } },
            select: { id: true, name: true, slug: true, logoUrl: true },
            orderBy: { name: 'asc' },
          }),
          prisma.wallet.findMany({
            where: { active: true, promoRequirements: { some: { promo: activeWhere, walletId: { not: null } } } },
            select: { id: true, name: true, slug: true, logoUrl: true },
            orderBy: { name: 'asc' },
          }),
        ])

        const entities = [
          ...banks.map(b => ({ ...b, type: 'bank' as const })),
          ...wallets.map(w => ({ ...w, type: 'wallet' as const })),
        ]

        return { commerce, promos, entities }
      },
      ['commerce-detail-bundle'],
      { tags: [COMMERCE_DETAIL_TAG, commerceDetailIdTag(slug), commerceAuxTag(slug)], revalidate: 2592000 },
    )
    const result = await wrapped(slug)
    if (DETAIL_CACHE_LOG_ENABLED) console.log(`[cache-${wasMiss ? 'miss' : 'hit'}] comercio-detail ${slug}`)
    return result
  })
}
