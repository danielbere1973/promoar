# Plan de consolidación de Data Cache en /comercios/[slug] y /promos/[slug]

Fecha: 2026-11-28/29. **Plan únicamente — nada de esto está implementado ni desplegado.**
Continúa la investigación de `handoff.md` ("Siguiente tarea pedida"), respondiendo los 4
puntos pedidos por Pablo a partir de la Medición 1 real (8 escrituras: 3 comercio + 5 promo).

## 0) Inventario real de las 8 escrituras (confirmado leyendo código, no solo el log)

### Comercio — 3 escrituras (`/comercios/[slug]`)

| # | Función | Archivo | Tags hoy | TTL |
|---|---------|---------|----------|-----|
| 1 | `getCachedCommerceBySlug` | `lib/cache/detailFetchers.ts:54-69` | `comercios-detail`, `comercio:<slug>` | 30d |
| 2 | `makeGetCommercePromos` | `app/comercios/[slug]/page.tsx:64-68` | `comercios-detail`, `commerce-aux:<slug>` | 7d |
| 3 | `makeGetCommerceEntities` | `app/comercios/[slug]/page.tsx:72-99` | `comercios-detail`, `commerce-aux:<slug>` | 7d |

### Promo — 4 escrituras del camino normal (ACTIVE) + 1 escritura compartida del camino 404

| # | Función | Archivo | Tags hoy | TTL | Camino |
|---|---------|---------|----------|-----|--------|
| 4 | `getCachedPromoBySlug` | `lib/cache/detailFetchers.ts:25-45` | `promos-detail`, `promo:<slug>` | 30d | normal |
| 5 | `makeGetCommerceBranchesCount` | `app/promos/[slug]/page.tsx:29-36` | `promos-detail`, `commerce-aux:<slug>` | 30d | normal |
| 6 | `makeGetCommerceOtherPromos` | `app/promos/[slug]/page.tsx:42-57` | `promos-detail`, `commerce-aux:<slug>` | 7d | normal |
| 7 | `makeGetRelatedCommerces` | `app/promos/[slug]/page.tsx:65-95` | `promos-detail`, `commerce-aux:<slug>` | 30d | normal |
| 8 | `getCachedTopPromos` | `app/promos/[slug]/not-found.tsx:11-34` | `promos-detail` (**sin slug propio**) | sin TTL (`revalidate: false`) | 404 / boundary |

**La escritura #8 es la "promo-detail sin tag de slug" de la Medición 1.** Es el componente
`not-found.tsx` del route segment `/promos/[slug]`: trae las 6 mejores promos vigentes para
mostrar como sugerencia cuando `notFound()` se dispara (promo borrada, o vencida +7 días —
ver `page.tsx` líneas 357-381). Confirmado con la DB real que `el-manjar-30pct-ciudad` está
`ACTIVE` y vigente — **no pasó por el camino expirado**; la 5ta escritura en el log de la
Medición 1 salió de visitar también algún slug 404 en la misma sesión de medición (probable,
dado que el log se capturó visitando "un comercio y una promo típicos" sin loggear cada URL).

**Nota**: también existen `getCachedFeaturedPromos`/`getCachedFeaturedPromosByCategory`
(`page.tsx:116-183`, mismo tag `promos-detail` sin slug, usadas en el camino "vencida pero
dentro de los 7 días de gracia") — comparten el mismo problema que #8 pero no aparecieron en
el log porque la promo medida no estaba en ese estado. Deben entrar en el mismo análisis.

## 1) Una entrada `unstable_cache` por ruta, con todos los tags — y qué hacer con #8

### Comercio: consolidar 3 → 1

Fusionar `getCachedCommerceBySlug` + `makeGetCommercePromos` + `makeGetCommerceEntities` en
una sola función `makeGetCommerceDetailBundle(slug)` que haga las 3 queries en paralelo
(`Promise.all`) dentro de un único `unstable_cache`, devolviendo `{ commerce, promos,
entities }`. Tags: `[COMMERCE_DETAIL_TAG, commerceDetailIdTag(slug), commerceAuxTag(slug)]`
(unión de los tags que hoy están repartidos en las 3 — superset, no pierde nada).

TTL: el menor de los tres actuales, **7 días** (no 30) — bajar el TTL de la parte "comercio
base" de 30d a 7d es el único efecto no neutro de esta fusión (ver punto 2 de riesgos). Si
se quiere preservar el TTL diferenciado, la alternativa es NO fusionar comercio+promos+entities
en una sola entrada sino dejar 2 (ver "Alternativa conservadora" más abajo).

### Promo: consolidar 4 → 1 (camino normal), dejar #8 aparte

Fusionar `getCachedPromoBySlug` + `makeGetCommerceBranchesCount` + `makeGetCommerceOtherPromos`
+ `makeGetRelatedCommerces` en `makeGetPromoDetailBundle(slug)`, mismo patrón: una query
Prisma (la de la promo) resuelve `commerce.id`/`category.id`, y recién ahí se dispara el
`Promise.all` de las 3 auxiliares — esto es un cambio real de forma, no solo de empaquetado,
porque hoy las 3 auxiliares dependen del resultado de la promo (se llaman en el `page.tsx`
después de tener `promo.commerce.id`). La función cacheada entera tiene que incluir esa
dependencia interna.

Tags: `[PROMO_DETAIL_TAG, promoDetailIdTag(slug), commerceAuxTag(commerce.slug)]` — el
tercer tag solo se conoce después de resolver la promo dentro de la propia función, **no
antes de ejecutarla** (mismo problema estructural que ya documenta el comentario de
`detailCache.ts:66-71`: `unstable_cache` exige el array de tags completo de antemano). Esto
es un problema real para la consolidación, no solo cosmético — ver "Riesgo A" abajo.

TTL: el menor de los tres, **7 días** (hoy branches/related están en 30d, otherPromos en 7d).

### Qué hacer con #8 (`getCachedTopPromos` de `not-found.tsx`)

**No fusionar con el bundle de la promo** — es conceptualmente otra cosa (un boundary
compartido por todas las promos 404, no por slug) y fusionarla rompería la deduplicación
entre 404s distintos (cada 404 reusa la misma entrada hoy; si se metiera dentro de un bundle
por-slug, cada slug 404 generaría su propia copia idéntica del top-6, desperdicio puro).

**Dejarla como está, sin tocar**, con una aclaración para que no se cuente como "deuda
pendiente": es correcto que no tenga tag por slug — no es contenido de una promo puntual, es
una lista global de las 6 mejores promos vigentes, compartida entre todos los 404s. Su
invalidación real debería ser por cambios en el ranking global (`maxDiscountPct`), que ya
cubre el TTL (hoy `revalidate: false`, **sin TTL de seguridad** — esto sí es una inconsistencia
real, ver "Hallazgo adicional" abajo) o el fallback global `invalidatePromoDetailCache()`.
Mismo razonamiento aplica a `getCachedFeaturedPromos`/`getCachedFeaturedPromosByCategory`.

**Hallazgo adicional (fuera del pedido de los 4 puntos, pero vale flaguearlo)**: `getCachedTopPromos`
tiene `revalidate: false` (nunca vence por tiempo, solo por tag) mientras que las entradas
"hermanas" `getCachedFeaturedPromos`/`getCachedFeaturedPromosByCategory` tienen 12h
(43200s). Las tres comparten el mismo propósito (sugerir promos vigentes cuando la pedida no
está) y el mismo tag de dominio — no hay una razón visible en el código para que una de las
tres no tenga piso de seguridad y las otras dos sí. Si el fallback global alguna vez no se
dispara (ej. un bug futuro en `invalidatePromoDetailCache`), `getCachedTopPromos` se quedaría
estancada indefinidamente. Sugerencia (no parte de este plan de implementación): alinear su
TTL a 12h o 24h como las otras dos, en un cambio aparte y chico.

### Riesgo A — el tag por comercio no se conoce antes de ejecutar la función

`unstable_cache` necesita el array de `tags` en el momento en que se llama a `unstable_cache(...)`,
no en el momento en que la función interna corre — por eso hoy existen las factories
`makeGetCommerceBranchesCount(commerceSlug)` etc.: el slug del comercio ya se conoce afuera
(viene de `promo.commerce.slug`, resuelto por una llamada previa a `getCachedPromoBySlug`).

Si se fusiona TODO en una sola llamada (`getCachedPromoBySlug` + las 3 auxiliares), el bundle
ya no puede recibir `commerceSlug` como parámetro externo porque ahí es donde se resuelve —
quedarían 2 opciones:
- **(A1)** Seguir resolviendo la promo primero (afuera, sin cache, o con un `unstable_cache`
  separado solo para `{ slug, commerce.slug }`) y usar ESE resultado para armar los tags del
  bundle grande — en la práctica esto vuelve a separar en 2 llamadas (una barata, una
  pesada), no en 1. Rompe el objetivo de "una sola entrada".
- **(A2)** Tagear el bundle completo únicamente con `promoDetailIdTag(slug)` (sin
  `commerceAuxTag`), y mover la responsabilidad de invalidar por comercio a invalidar por
  **todos los slugs de promo de ese comercio** (ya se conocen, Prisma puede buscarlos) en
  vez de por un tag de comercio agregado. Esto es viable porque `invalidatePromoDetailBySlugs`
  ya soporta loops por slug sin fallback (`alwaysBySlug: true`) — el costo es invalidar N
  promos de un comercio en vez de 1 tag agregado, pero `revalidateTag` es barato (ver
  comentario en `detailCache.ts:119-120`, microsegundos por llamada).

**Recomendación**: (A2). Es la única que de verdad logra "una entrada por slug de promo" sin
reintroducir una llamada previa no cacheada. El costo (invalidar por cada promo del comercio
en vez de 1 tag agregado) es aceptable dado el volumen ya medido (expire-promos ≈428/día,
scrape variable pero dedupeado por fingerprint).

### Alternativa conservadora (si el riesgo A no se quiere asumir)

No fusionar comercio+auxiliares en una ÚNICA entrada; en cambio, fusionar solo las que ya
comparten el mismo input conocido de antemano:
- Comercio: fusionar `makeGetCommercePromos` + `makeGetCommerceEntities` (2→1, ambas ya se
  llaman con `commerceSlug` conocido desde el inicio del render) y dejar
  `getCachedCommerceBySlug` separada → **2 entradas en vez de 3** (reduce 1 unidad, no 2).
- Promo: fusionar `makeGetCommerceBranchesCount` + `makeGetCommerceOtherPromos` +
  `makeGetRelatedCommerces` (3→1, mismo problema de A2: `commerceSlug` recién se conoce
  después de resolver la promo, así que esta fusión de 3 auxiliares TAMBIÉN cae en el Riesgo
  A, aunque sea 1 función en vez de 3) y dejar `getCachedPromoBySlug` separada → **2 entradas
  en vez de 4** (reduce 2 unidades).
- Total: de 8 a 5 unidades (comercio 3→2, promo 5→3, sin tocar #8). Menos agresivo que la
  fusión total (8→3 con A2), pero no requiere decidir entre A1/A2 para el tag de promo base.

## 2) Tamaño de la entrada combinada — ¿entra en 8KB?

Los tamaños reales medidos (Medición 1, caso típico `el-manjar`, 1 promo activa):

| Escritura | Bytes |
|---|---|
| comercio base (#1) | 628 |
| commerce-aux #1 (#2) | 2.357 |
| commerce-aux #2 (#3) | 545 |
| **Total comercio fusionado** | **3.530 B → bajo 8KB, 1 unidad** ✅ |
| promo base (#4) | 2.840 |
| commerce-aux #1 (#5 branches) | 143 |
| commerce-aux #2 (#6 otherPromos) | 142 |
| commerce-aux #3 (#7 related) | 2.681 |
| **Total promo fusionada (sin #8)** | **5.806 B → bajo 8KB, 1 unidad** ✅ |

Para el caso típico (comercio mediana, 1 promo), **ambas entradas fusionadas entran
cómodamente en 8KB** — la fusión de comercio pasa de 3 unidades a 1 (ahorro neto de 2), la de
promo pasa de 4 a 1 (ahorro neto de 3). Total: 8 → 2 unidades por visita nueva (dejando #8
aparte, que ya es compartida entre todas las promos 404 y no escala por slug).

### Qué pasa con payload grande (Coto/Changomas)

El campo que más crece con el tamaño del comercio es `makeGetRelatedCommerces` (ya trae un
pool de hasta 40 comercios con su mejor promo, recortado a 8) y `makeGetCommerceOtherPromos`
(hasta 6 promos con requirements) — ambos tienen `take` fijo, así que **no crecen con la
cantidad de promos del comercio real**, crecen como máximo con una cota fija
independientemente de si el comercio es `el-manjar` (1 promo) o Coto (cientos). El único
campo sin cota fija es `getCommercePromos` del lado comercio (`app/comercios/[slug]/page.tsx:33-53`,
sin `take`) — para Coto esto puede devolver cientos de promos con `requirements` incluidos
completos, fácilmente >8KB solo esa pieza.

**Conclusión**: para el comercio típico, la fusión entra holgada en 8KB. Para el peor caso
(Coto, Changomas — comercios con cientos de promos activas), `makeGetCommercePromos` sin
límite puede por sí sola superar 8KB — la fusión en esos casos no cambia el número de
unidades de Data Cache que ya pagaban hoy (una entrada de >8KB ya contaba como 2+ unidades
antes de fusionar; después de fusionar, cuenta como N+1 unidades donde N es lo que ya pagaba
`makeGetCommercePromos` sola, más 1 por el resto fusionado encima). **No hay regresión para
el peor caso, pero tampoco hay la ganancia completa que sí hay en el caso típico** — para
capturar la ganancia también en comercios grandes, habría que agregar un `take` (paginar o
cortar top-N) a `getCommercePromos`, que es un cambio de producto (qué promos mostrar en la
ficha de un comercio con 300 promos), no solo de cache — **fuera de alcance de este plan**,
flaguearlo a Pablo como decisión de producto aparte si se quiere la ganancia completa también
en los comercios grandes.

## 3) Estimación de ISR por página y qué bajaría las ~3,3 unidades

No se puede medir ISR real desde `next start` local (ver handoff, confirmado en Medición 1 —
el contador de ISR vive en el backend cerrado de Vercel, snapshot+manifest, no observable
con `NEXT_PRIVATE_DEBUG_CACHE`). Esta sección es estimación por inspección de código, marcada
explícitamente como **no verificada empíricamente** (a diferencia de la sección 0-2, que sí
está confirmada con el log real).

Unidades de ISR en Vercel se cobran por página generada/revalidada, contando el tamaño del
HTML + el payload RSC (React Server Components) de esa ruta — no por unstable_cache. Ambas
rutas (`/promos/[slug]`, `/comercios/[slug]`) tienen `export const revalidate = false`
(ambos page.tsx, línea 19 y 14 respectivamente) — es decir, el ISR acá es puramente
on-demand: solo se regenera cuando algo invalida el tag correspondiente (`revalidateTag`
también invalida la caché de ruta completa si la página usa `fetch`/`unstable_cache` con esos
tags dentro del render, que es el caso).

Qué compone el peso de cada página generada (fuente de las ~3,3 unidades, bajo el supuesto
de que 1 unidad ISR ≈ hasta cierto tamaño de HTML+RSC, análogo al corte de 8KB de Data Cache
pero con un umbral propio de Vercel no confirmado en este plan):
- El HTML completo de la página de detalle, que en `/promos/[slug]` incluye: hero, chips de
  requirements, sidebar (`DetailSidebar`), CTA, sección de sucursales, comparador de otras
  promos del comercio, grid de "también te puede interesar" (8 comercios con logo), schema.org
  `Offer` JSON-LD inline (`schemaOffer`, potencialmente varios KB de JSON-LD por sí solo si
  tiene muchos campos).
- El payload RSC (la versión serializada para hidratación/navegación client-side), que
  duplica buena parte de esos datos en otro formato.

**Recortes candidatos, para bajar el tamaño (y por lo tanto las unidades ISR), de mayor a
menor impacto estimado**:
1. **Recortar el pool de `makeGetRelatedCommerces`** de 8 a 4-5 comercios mostrados — cada
   comercio trae `logoUrl` (URL larga) + `defaultCategory` + mejor promo con requirements;
   bajar de 8 a 4 corta aproximadamente a la mitad ese bloque del HTML.
2. **Recortar o diferir el JSON-LD de `schemaOffer`** a solo los campos que Google realmente
   usa para rich results (no todos los campos de Prisma) — si hoy se serializa el objeto
   completo de `promo`/`requirements` dentro del JSON-LD, es candidato a ser el bloque más
   pesado y menos visible del HTML (no se ve en pantalla, cuenta igual para el tamaño total).
3. **Lazy-load client-side del comparador de "otras promos del comercio"** (`makeGetCommerceOtherPromos`,
   hasta 6 promos con requirements) — moverlo a un fetch desde el cliente después del primer
   render en vez de incluirlo en el HTML/RSC inicial, sacrifica un poco de velocidad percibida
   a cambio de bajar el peso de la página estática.
4. **Achicar el `select`/`include` de `makeGetCommerceBranchesCount`** — hoy hace
   `findMany({ take: 1 })` cuando solo se necesita saber SI hay sucursales (no traer la fila
   completa); cambiar a `count()` reduce el payload a un número, aunque esto ya es chico
   (143B medido) y no es donde está el grueso del ahorro.

**Sin medición real de ISR, no se puede garantizar cuánto bajarían las 3,3 unidades con estos
4 recortes** — se recomienda, antes de implementar cualquiera de estos 4 puntos, repetir la
Medición 1 pero contra Vercel real (deploy a Preview, no local), comparando el contador de
ISR de Vercel antes/después de cada recorte individual, para saber cuál realmente pesa.

## 4) Archivos a tocar + tests de invalidación necesarios

### Archivos a tocar (si se implementa la fusión completa, A2)

- **`lib/cache/detailFetchers.ts`**: reemplazar `makeGetPromoBySlug`/`getCachedPromoBySlug`
  por `makeGetPromoDetailBundle`/`getCachedPromoDetailBundle` (incluye branches+otherPromos+related
  adentro); mismo para `makeGetCommerceBySlug`/`getCachedCommerceBySlug` →
  `makeGetCommerceDetailBundle`/`getCachedCommerceDetailBundle`.
- **`app/promos/[slug]/page.tsx`**: eliminar `makeGetCommerceBranchesCount`,
  `makeGetCommerceOtherPromos`, `makeGetRelatedCommerces` (se mudan a `detailFetchers.ts`);
  reemplazar el `Promise.all` de la línea 406-410 por la lectura directa de los campos del
  bundle devuelto por `getCachedPromoDetailBundle`. **No tocar** `getCachedFeaturedPromos`,
  `getCachedFeaturedPromosByCategory`, `getCachedGuessedCommerceSlug` (fuera de este plan,
  ver sección 1, "Hallazgo adicional" para una sugerencia aparte y chica sobre su TTL).
- **`app/promos/[slug]/not-found.tsx`**: sin cambios funcionales — opcionalmente, si se
  decide atender el "Hallazgo adicional", alinear `revalidate: false` a `43200` como sus
  hermanas. Es un cambio de 1 línea, independiente de la fusión.
- **`app/comercios/[slug]/page.tsx`**: eliminar `makeGetCommercePromos`,
  `makeGetCommerceEntities` (se mudan a `detailFetchers.ts`); reemplazar las 2 llamadas
  sueltas por la lectura del bundle.
- **`lib/cache/detailCache.ts`**: si se adopta A2 (tagear por slugs de promo del comercio en
  vez de por `commerceAuxTag` agregado), agregar un helper nuevo, ej.
  `invalidateCommerceDetailAndItsPromos(commerceSlug)` que resuelva los slugs de promo activa
  de ese comercio (`prisma.promo.findMany({ where: { commerce: { slug: commerceSlug } },
  select: { slug: true } })`) y llame a `invalidatePromoDetailBySlugs(esosSlug, { alwaysBySlug: true })`
  además de `invalidateCommerceDetailBySlugs([commerceSlug], { alwaysBySlug: true })`. Todos
  los callers que hoy pasan `opts.commerceSlugs` a `invalidatePromoDetailBySlugs` (ver
  `CLAUDE.md`, sección "Tag por comercio...") deben revisarse para confirmar que sigan
  teniendo efecto con el esquema de tags nuevo — con A2, `commerceAuxTag` deja de ser el
  mecanismo de invalidación de las auxiliares de PROMO (quedan fusionadas dentro del tag de
  cada promo individual), así que **ese tag solo seguiría siendo necesario para el lado
  comercio** (`makeGetCommerceDetailBundle`), no para el lado promo.
- **`app/api/admin/scrape/route.ts`**, **`app/api/internal/expire-promos/route.ts`**,
  **`app/api/admin/pending-promos/[id]/route.ts`**, **`app/api/admin/commerces/[id]/route.ts`**
  y sus sub-rutas de `branches`, **`app/api/internal/revalidate/route.ts`**, **`app/api/promos/route.ts`**,
  **`app/api/admin/promos/route.ts`**, **`app/api/admin/auto-validate/route.ts`**,
  **`app/api/admin/cleanup/route.ts`**: todos son callers actuales de
  `invalidatePromoDetailBySlugs`/`invalidateCommerceDetailBySlugs` con `opts.commerceSlugs`
  — **auditar cada uno** para confirmar que, tras el cambio de esquema de tags, sigan
  invalidando lo que corresponde. Es la parte de mayor riesgo de regresión silenciosa (un
  caller que hoy invalida bien y después de la fusión deja de alcanzar algo), dado el
  historial de incidentes de invalidación de este proyecto (25/11/2026, dos veces).

### Tests de invalidación necesarios (nuevos, además de los 9 ya existentes en `detailCache.test.ts`)

1. **Fusión de promo invalida con 1 sola llamada de tag**: mockear `getCachedPromoDetailBundle`
   (o su `unstable_cache` interno) y confirmar que `invalidatePromoDetailBySlugs(['slug'])`
   invalida exactamente `promoDetailIdTag('slug')` y que ESO alcanza para invalidar también
   las partes de branches/otherPromos/related ahora fusionadas (test de contrato: mismo tag
   en el `unstable_cache` de lectura y en la invalidación).
2. **Invalidar un comercio invalida también las promos de ese comercio (A2)**: test de
   `invalidateCommerceDetailAndItsPromos('coto')` (si se crea ese helper) — mockear
   `prisma.promo.findMany` para devolver 3 slugs de promo de Coto, y confirmar que se llama
   `revalidateTag` para cada uno de esos 3 `promoDetailIdTag` además del
   `commerceDetailIdTag('coto')`.
3. **Regresión del incidente 25/11/2026, pero para el nuevo helper**: igual que los tests ya
   existentes de `alwaysBySlug`, confirmar que `invalidateCommerceDetailAndItsPromos` con un
   comercio de +200 promos (ej. Coto) **nunca cae al fallback global** — debe propagar
   `alwaysBySlug: true` a la llamada interna de `invalidatePromoDetailBySlugs`.
4. **No-regresión para callers existentes con `opts.commerceSlugs`**: para cada caller
   auditado en la lista de archivos arriba, al menos un test (unitario o de integración
   ligera) que confirme que, tras el cambio, sigue invalidando el mismo conjunto de tags que
   antes (snapshot de los `revalidateTag` esperados pre/post cambio) — pensado específicamente
   para detectar la clase de regresión silenciosa mencionada arriba.
5. **Tamaño**: no es un test de invalidación, pero vale agregar un test de contrato (fuera de
   `detailCache.test.ts`, quizás un script manual tipo el de la Medición 1) que, en CI o
   manualmente antes de cada deploy grande, verifique que el bundle fusionado de un comercio
   grande conocido (Coto) no haya crecido silenciosamente mucho más allá de lo esperado — para
   detectar a tiempo el caso "payload grande" de la sección 2 si empeora.

## Resumen ejecutivo

- Comercio: 3 escrituras → 1 (ahorro 2 unidades por visita nueva a comercio).
- Promo: 4 escrituras del camino normal → 1 (ahorro 3 unidades); la 5ta escritura (`#8`,
  sugerencias de 404) queda aparte a propósito, no es parte del problema de "una entrada por
  slug".
- Tamaño: para el caso típico, ambas fusiones entran bajo 8KB sin ajuste adicional. Para
  comercios grandes (Coto), `makeGetCommercePromos` sin `take` es el cuello de botella — no
  hay regresión pero tampoco la ganancia completa sin un cambio de producto aparte (paginar/
  cortar esa lista).
- ISR: sin poder medir directo desde local, se identifican 4 recortes candidatos (related
  commerces 8→4-5, JSON-LD acotado, lazy-load del comparador, `count()` en vez de `findMany`
  para sucursales) — pero se recomienda medir en Preview real antes de comprometerse a un
  número de ahorro.
- Mayor riesgo de implementación: el tag `commerceAuxTag` cambia de significado para el lado
  promo (deja de usarse, se reemplaza por invalidar-por-slugs-de-promo-del-comercio) — todos
  los callers que hoy pasan `opts.commerceSlugs` deben auditarse uno por uno antes de mergear,
  dado el historial de 2 incidentes de invalidación de cache en este mismo módulo en los
  últimos días (25/11/2026).

Sigue siendo plan, no implementación — no se tocó ningún archivo de código en esta sesión.
