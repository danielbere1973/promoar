# Handoff — investigación de costo Vercel Data Cache / ISR / invalidación (PromoAR)

Fecha: 2026-11-28. Esta sesión fue **100% análisis y medición, sin implementar ni desplegar nada**.

## 1) Estado actual del proyecto

PromoAR es una app Next.js 14 (App Router) + Prisma + PostgreSQL (Neon) que agrega y
muestra promociones bancarias de Argentina. El contexto completo del producto (stack,
features, scrapers, roadmap) vive en `CLAUDE.md` en la raíz del repo — no se repite acá.

Esta sesión en particular fue una investigación puntual, pedida por Pablo, sobre el costo
de Data Cache / ISR en Vercel (plan con límite mensual, ~200.000 unidades/mes) y sobre el
volumen de invalidación de cache que generan los flujos automáticos (scraper, expire-promos)
y manuales (admin). Viene de varias rondas previas en esta misma conversación:

- **Rondas 1-2** (anteriores a este resumen): se corrigió la metodología de conteo de
  unidades de Data Cache (de promedio ponderado por bytes a conteo de entradas con
  redondeo hacia arriba por cada 8KB), y se propuso un rediseño para colapsar varias
  entradas de `unstable_cache` por página de detalle en una sola.
- **Ronda 3**: Pablo corrigió el conteo de entradas (dijo medir ~6 en Vercel, yo había
  listado 3), pidió recalcular con números reales de producción (19.140 comercios,
  33.845 promos ACTIVE con slug) y sumar la estimación de escrituras ISR. Resultado:
  conteo de 7 entradas (vs. las 6 de Pablo, discrepancia marcada como abierta), total de
  Data Cache + ISR combinado ≈229.376 unidades/mes vs. presupuesto de 200.000 →
  **no entra con margen**, con 3 opciones de mitigación propuestas (sin implementar).
- **Ronda 4 (la de este handoff)**: Pablo pidió dos mediciones empíricas en vez de más
  cálculo por lectura de código:
  1. Levantar producción local (`next build && next start`) con
     `NEXT_PRIVATE_DEBUG_CACHE=1`, visitar un comercio y una promo típicos, y listar
     cada escritura real de cache (tag + tamaño), para conciliar contra lo medido en
     Vercel (~8 unidades de Data Cache, ~3,3 de ISR por comercio nuevo).
  2. Estimar cuántos slugs se invalidan por día/mes (scrape, expire-promos, admin), y
     revisar si el scraper invalida promos cuyo contenido no cambió — proponiendo un
     chequeo de hash/campos si hiciera falta.

**Ambas mediciones se completaron y se entregaron a Pablo en esta sesión** (ver sección 2
para los resultados). No hubo cambios de código: solo se crearon y luego se borraron 2-3
scripts temporales de solo lectura en `scripts/` (ya eliminados), y se usó una build local
de prod en el puerto 3099 (servidor queda corriendo en background, conectado a la DB de
producción en modo solo lectura — ver sección 3, "próximo paso", para qué hacer con eso).

## 2) Decisiones importantes (y alternativas descartadas)

1. **Medir con `NEXT_PRIVATE_DEBUG_CACHE=1` contra una build local en vez de seguir
   infiriendo por lectura de código.**
   - Por qué: las rondas anteriores (lectura de código) llegaron a un conteo de 7
     entradas, pero Pablo medía 6 en Vercel real — discrepancia sin resolver. La única
     forma de zanjarla era observar las escrituras reales de cache, no inferirlas.
   - Alternativa descartada: seguir ajustando el conteo manual por lectura de código sin
     evidencia empírica — se descartó porque ya había fallado una vez (6 vs 7) y no había
     garantía de que un segundo intento manual acertara.

2. **Correr la medición contra la base de datos de producción, pero estrictamente de
   solo lectura (GET), nunca contra rutas de escritura.**
   - Por qué: Pablo lo aprobó explícitamente vía AskUserQuestion ("Contra prod, solo
     lectura") cuando se le preguntó, porque sin eso no se puede reproducir el
     comportamiento real de cache de páginas que dependen de datos reales (comercios y
     promos existentes). El harness de Claude Code bloqueó por su cuenta un intento de
     leer el archivo `.env` (clasificado como "Unauthorized Access") — se respetó el
     bloqueo sin buscar workaround, y se resolvió escalando la decisión al usuario.
   - Alternativa descartada: armar una base de datos de prueba/seed local — se descartó
     por tiempo y porque el objetivo era conciliar contra números reales medidos en
     Vercel, que solo tienen sentido comparados contra datos reales.

3. **Elegir "comercio típico" = la mediana de comercios con ≥1 promo activa
   (`el-manjar`, 1 promo activa), no el peor caso (Coto/Changomas) ya medido en rondas
   anteriores.**
   - Por qué: Pablo pidió explícitamente "un comercio típico" para esta medición,
     distinto del peor caso que ya se había cuantificado antes. Usar la mediana evita que
     un outlier (Coto, con cientos de promos) distorsione la cifra "por comercio nuevo".
   - Alternativa descartada: usar el promedio en vez de la mediana — se descartó porque
     el promedio está sesgado por los pocos comercios con cientos de promos; la mediana
     refleja mejor "un comercio cualquiera".

4. **Medir el tamaño real en bytes de cada entrada de cache leyendo el archivo físico
   en `.next/cache/fetch-cache/<hash>` en vez de instrumentar el código para loguear
   tamaños.**
   - Por qué: `NEXT_PRIVATE_DEBUG_CACHE=1` loguea el hash de cada `get`/`set` pero no el
     tamaño del payload; el filesystem cache handler persiste cada entrada como un
     archivo nombrado por ese mismo hash, así que `stat` sobre el archivo da el tamaño
     exacto sin tocar código de la app.
   - Alternativa descartada: agregar un `console.log` de tamaño dentro de
     `lib/cache/detailFetchers.ts` — se descartó porque hubiera sido un cambio de código
     (aunque fuera temporal), y el pedido era explícitamente "sin implementar".

5. **Conclusión de Medición 1: el número correcto de escrituras de Data Cache por
   comercio+promo visitados es 8 (3 para el comercio + 5 para la promo), no 6 ni 7.**
   - Por qué: es lo que el log real mostró, contado directamente (8 líneas `set`
     distintas, cada una ≤8KB → 8 unidades). Corrige tanto el número de Pablo (6) como
     el mío de la ronda anterior (7). La quinta entrada de la promo (tag `promos-detail`
     sin slug propio, candidate-pool/relacionadas) no había sido identificada en las
     rondas de lectura de código.
   - Alternativa descartada: quedarse con el número de código (7) y no corregirlo pese
     a la evidencia del log — se descartó porque contradice el principio de este
     proyecto de preferir evidencia medida sobre inferencia de código.

6. **Conclusión de Medición 2 (parte "¿invalida de más?"): NO hay gap que corregir — el
   scraper ya tiene un mecanismo de dedup por fingerprint (`promoFingerprint()` en
   `app/api/admin/scrape/route.ts`) que evita invalidar promos sin cambios reales.**
   - Por qué: se leyó el código completo del fingerprint y del flujo de guardado
     (`savePromo()`), confirmando que ya compara un hash de campos relevantes antes de
     cualquier write, y que los campos ruidosos conocidos (`validFrom`, `validUntil`) ya
     están excluidos o suavizados (redondeo a semana).
   - Alternativa descartada: proponer igual un chequeo de hash "nuevo" como si no
     existiera — se descartó porque hubiera sido proponer una solución a un problema que
     ya está resuelto en producción; en cambio se reportó honestamente que el mecanismo
     ya existe y funciona, y que el volumen real de invalidación (~428 slugs/día vía
     expire-promos) es volumen genuino del negocio, no desperdicio.

7. **No proponer ninguna automatización nueva (ej. correr `revalidate:prod`
   automáticamente desde los scripts sueltos que lo necesitan) como parte de esta
   investigación**, aunque el gap está documentado en `CLAUDE.md` ("Gap conocido, sin
   resolver todavía").
   - Por qué: fuera de alcance del pedido puntual de esta sesión (dos mediciones, sin
     implementar). Se deja como ítem pendiente aparte, no se auto-amplía el scope.
   - Alternativa descartada: resolverlo de pasada ya que se estaba mirando el código
     de invalidación — descartado por respeto estricto a "sin implementar ni desplegar".

## 3) Próximo paso

**No hay una tarea de código pendiente de esta investigación** — las dos mediciones
pedidas por Pablo ya se entregaron y respondidas en el chat. El próximo paso depende de
qué decida Pablo con esos resultados; mientras tanto, hay 2 acciones de limpieza/decisión
que sí quedan abiertas y deberían resolverse al retomar:

1. **Matar el servidor local de prueba.** Queda corriendo en background un
   `next start -p 3099` (con `NEXT_PRIVATE_DEBUG_CACHE=1`), lanzado contra la base de
   datos de producción en modo solo lectura, como parte de la Medición 1. No se detuvo
   explícitamente al cerrar la sesión. **Antes de seguir trabajando en el repo, matar ese
   proceso** (buscar el proceso `node` escuchando en el puerto 3099, o simplemente
   reiniciar la terminal/sesión) para no dejar una conexión abierta a prod corriendo sin
   supervisión.

2. **Decisión pendiente de Pablo (no técnica, de producto/presupuesto):** con el número
   confirmado de 8 unidades de Data Cache por comercio+promo nuevo (Medición 1) y el
   total proyectado de la Ronda 3 (~229.376 unidades/mes vs. presupuesto de 200.000,
   "no entra con margen"), falta que Pablo decida **cuál de las 3 opciones de mitigación
   propuestas en la Ronda 3 seguir** (no estaban detalladas en este handoff porque viven
   en el historial de chat de la Ronda 3 — si se pierde ese contexto, hay que volver a
   proponerlas, ya que no se guardaron en ningún archivo del repo). Si se retoma esta
   investigación en una conversación nueva sin acceso al historial completo del chat,
   **pedir a Pablo que las repita o decida antes de proponer una implementación**, en vez
   de inventarlas de nuevo desde cero.

   Si Pablo pide implementar algo a partir de esto, aclarar primero qué opción eligió,
   porque esta sesión nunca llegó a una decisión de implementación — solo midió y
   diagnosticó.

## 4) Información útil

### Mecanismos de cache ya existentes y confirmados funcionando (no tocar sin revisar)

- **`lib/cache/detailCache.ts` / `lib/cache/detailFetchers.ts`**: centralizan
  `getCachedPromoBySlug`/`getCachedCommerceBySlug` (envueltas en `cache()` de React para
  dedup por request) y las funciones auxiliares de comercio (`commerce-aux:<slug>`,
  sucursales, otras promos, comercios relacionados, entidades). TTLs: 30 días para
  promo/comercio detalle y para las auxiliares "que rara vez cambian" (sucursales,
  relacionados); 7 días para las que cambian con más frecuencia (otras promos, entidades).
- **Invalidación por slug con `alwaysBySlug: true`**: ya implementada y usada en TODOS
  los flujos automáticos (`app/api/admin/scrape/route.ts`, `app/api/internal/expire-promos/route.ts`)
  y en casi todos los manuales de admin (`pending-promos`, `promos` isFeatured/bulk,
  `auto-validate`, `cleanup` salvo `tipo==='all'`). Esto evita el fallback de wipe global
  (`revalidateTag` sin filtro) que causó el incidente del 25/11/2026 documentado en
  `CLAUDE.md`. **No remover este flag** en ninguna llamada existente.
- **`promoFingerprint()` en `app/api/admin/scrape/route.ts` (líneas ~183-207)**: ya
  deduplica writes — si el fingerprint de una promo no cambió respecto a la versión en
  DB, se skippea el write y no se invalida su slug. Confirmado sin gaps relevantes en los
  campos trackeados.
- **Warm proactivo de cache (`POST /api/internal/warm-detail`)**: está **abandonado y
  deshabilitado** desde el 23/11/2026 (ver `CLAUDE.md`, sección "Warm proactivo... —
  ABANDONADO") — nunca tuvo efecto real en producción, causa desconocida en el backend
  cerrado de Vercel Data Cache. El único warm con efecto confirmado es
  `npm run warm:prod -- --http-get` (GET reales a las páginas, manual, corrido solo por
  Pablo). **No reactivar ni reinvestigar el warm proactivo sin nueva información de
  Vercel** — la investigación ya se cerró como no resoluble desde este lado.

### Datos reales medidos en esta sesión (snapshot al 27-28/11/2026, pueden desactualizarse)

- Total comercios con ≥1 promo activa: 16.628. Comercio mediana: `el-manjar` (1 promo
  activa).
- Total promos ACTIVE: 33.810 (puede diferir levemente de la cifra de 33.845 usada en
  Ronda 3 por el paso del tiempo entre mediciones).
- Promos EXPIRED en los últimos 30 días (proxy de volumen de `expire-promos`): 12.842
  (≈428/día).
- Universo máximo de promos ACTIVE por banco (vía `requirements.bank.name`, no es lo que
  invalida cada run, es el techo si todo cambiara): Banco Macro 4.441, Banco de
  Corrientes 3.292, Banco Galicia 2.141, Banco del Chubut 1.992, BBVA 1.805, Banco de
  Córdoba 1.771, Banco Ciudad 1.236, Banco Entre Ríos 1.153, Banco Santander 1.146,
  Banco Patagonia 832, Banco Nación 566, ICBC 461, Banco San Juan 440, Banco Supervielle
  377, Banco Comafi 369, Banco Santa Cruz 242, Banco Provincia 232, YOY 208, Banco del
  Sol 176, Banco Santa Fe 162, Banco Credicoop 121, Banco Hipotecario 102, Naranja X 91,
  Brubank 64, Banco Columbia 29, Nuevo Banco del Chaco 15, Cencopay 4.
- Medición 1 (log real, `NEXT_PRIVATE_DEBUG_CACHE=1`, comercio `el-manjar` + promo
  `el-manjar-30pct-ciudad`): **8 escrituras de Data Cache** → 3 del comercio (tags
  `comercio:el-manjar` 628B, `commerce-aux:el-manjar` x2: 2.357B y 545B) + 5 de la promo
  (tags `promo:el-manjar-30pct-ciudad` 2.840B, `promos-detail` sin slug propio 2.284B,
  `commerce-aux:el-manjar` x3: 143B, 142B, 2.681B). Todas ≤8KB → 8 unidades de Data Cache,
  coincide exacto con lo medido por Pablo en Vercel.
- El 3,3 de unidades ISR medido por Pablo en Vercel **no se pudo conciliar** desde
  `next start` local — ese contador vive en el backend cerrado de Vercel (snapshot/manifest
  de ISR), no es observable con `NEXT_PRIVATE_DEBUG_CACHE` contra un server local.

### Siguiente tarea pedida (28/11/2026, noche) — plan de consolidación SIN implementar

Pablo pidió armar el plan del cambio batch (sin tocar código todavía), a partir de la
Medición 1 real (8 escrituras: 3 comercio + 5 promo). Pendiente para la próxima sesión
con tokens disponibles (se frenó por límite de tokens hasta ~3am del 29/11):

1. Una entrada `unstable_cache` por `/comercios/[slug]` y una por `/promos/[slug]`, con
   TODOS los tags necesarios consolidados. En particular, aclarar la escritura #5
   (`promos-detail` sin tag de slug propio — candidate-pool/relacionadas): qué es
   exactamente, cómo se invalida hoy, y cómo debe quedar tras consolidar en una sola
   entrada.
2. Verificar que la entrada combinada de la promo quede por debajo de 8 KB para el caso
   típico (medido: `el-manjar-30pct-ciudad`), y qué pasa con promos de payload grande
   (ej. Coto/Changomas, con cientos de requirements/sucursales).
3. Estimar el ISR por página (HTML + RSC en KB) y qué recortes bajarían las ~3,3 unidades
   de ISR medidas en Vercel por comercio nuevo.
4. Listar los archivos que se tocarían (`lib/cache/detailCache.ts`,
   `lib/cache/detailFetchers.ts`, los dos `page.tsx` de detalle, y cualquier caller de
   invalidación que dependa de los tags actuales) y los tests de invalidación que harían
   falta para no repetir el incidente del 25/11/2026 (wipe global por umbral de 200).

Sigue siendo **plan únicamente, sin implementar ni desplegar** — mismo criterio que el
resto de esta investigación.

### Convenciones / gotchas de esta investigación (útiles para la próxima)

- Scripts de medición con Prisma deben vivir dentro de `scripts/` en el repo — un script
  en el directorio scratchpad externo falla con `Cannot find module '.prisma/client/default'`
  porque no resuelve el cliente generado del proyecto.
- El schema de Prisma usa `@@map(...)` a nombres de tabla en snake_case/lowercase reales
  (ej. `banks`, `wallets`) — `$queryRawUnsafe` con identificadores PascalCase entre
  comillas (`"Promo"`, `"Bank"`) falla con `relation "X" does not exist` (42P01). Usar
  siempre el query builder de Prisma Client (`prisma.promo.findMany(...)`, etc.), no SQL
  crudo, salvo que se conozcan los nombres mapeados exactos.
- `npx tsx -r dotenv/config scripts/<nombre>.ts` corrido desde la raíz del proyecto es el
  patrón que funciona para correr scripts puntuales de medición contra la DB real.
- El archivo de log de `NEXT_PRIVATE_DEBUG_CACHE=1` no imprime tamaños de payload — hay
  que leer el archivo físico en `.next/cache/fetch-cache/<hash>` (nombrado por el mismo
  hash que aparece en el log) y usar `stat`/`wc -c` para el tamaño exacto.
- El directorio `.next/cache/fetch-cache/` acumula entradas de builds/runs anteriores
  mezcladas — para aislar las de una medición puntual, usar el hash exacto que imprime el
  log de esa corrida, no listar el directorio completo.
