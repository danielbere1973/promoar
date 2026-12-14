/**
 * Detecta posibles comercios duplicados en la DB por similitud de nombre
 * (variantes de mayúsculas, acentos, apóstrofes, puntuación y espacios).
 * NO modifica nada — solo reporta grupos candidatos a fusión, para
 * revisar a mano antes de correr normalize-commerces.ts con los
 * MergeGroups correspondientes.
 *
 * Uso:
 *   npx tsx scripts/find-commerce-duplicates.ts
 *   npx tsx scripts/find-commerce-duplicates.ts --min-promos=1   # default 0 (incluye todos)
 */

import { PrismaClient } from '@prisma/client'

// IPv6 roto en la red del que corre el script (confirmado 30/11/2026:
// Test-NetConnection al hostname cuelga por elegir una IP v6, pero conecta
// bien por TCP a la IP v4 directa; psql conecta instantáneo con el mismo
// hostname). Tanto `dns.setDefaultResultOrder('ipv4first')` como
// interceptar `dns.lookup` en Node NO alcanzan: el motor de conexión de
// Prisma es un binario Rust separado (query-engine) que hace su propia
// resolución DNS fuera de cualquier API de Node, así que sigue eligiendo
// IPv6 esporádicamente sin importar lo que el proceso de Node le diga.
// psql en cambio sí respeta la resolución del sistema operativo.
// Fix real: forzar la resolución A nivel sistema operativo, agregando una
// entrada fija en el hosts file de Windows (C:\Windows\System32\drivers\etc\hosts)
// apuntando el hostname a la IP v4 confirmada:
//   34.206.177.121  ep-fragrant-bird-am3uvyq5-pooler.c-5.us-east-1.aws.neon.tech
// Esto preserva el hostname en la conexión (TLS/SNI de Neon sigue validando
// contra el nombre, no la IP) pero saca al DNS real de la ecuación — ningún
// resolver (Node, Rust, o el que use psql) puede elegir IPv6 si el sistema
// operativo ya le dice "esto es una IP v4 fija". Requiere PowerShell como
// administrador una sola vez; no es algo que un script pueda hacer por su
// cuenta.

// El DATABASE_URL compartido con producción cappea connection_limit=10 para
// todo el pooler — un script suelto compite por esos mismos slots contra las
// funciones de Vercel. Se fuerza a pedir 1 sola conexión (en vez de heredar
// el límite completo) para minimizar la chance de timeout por contención.
// pool_timeout subido a 60s: con 1 sola conexión disponible, el compute
// recién despertando (cold start tras suspensión) puede tardar más de 30s
// en responder la primera query.
function withSingleConnection(url: string): string {
  if (!url) return url
  const u = new URL(url)
  u.searchParams.set('connection_limit', '1')
  u.searchParams.set('pool_timeout', '60')
  return u.toString()
}

const prisma = new PrismaClient({
  datasources: { db: { url: withSingleConnection(process.env.DATABASE_URL ?? '') } },
})

// Normalización agresiva: minúsculas, sin acentos, sin puntuación/apóstrofes,
// sin espacios — para agrupar "Mc Donalds", "Mc Donald's", "McDonald",
// "MCDONALD'S" bajo la misma clave ("mcdonalds").
function normKey(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD').replace(/[̀-ͯ]/g, '') // saca acentos
    .replace(/['’`´.,&-]/g, '')                        // saca apóstrofes/puntuación común
    .replace(/\s+/g, '')                                // saca espacios
}

async function withRetry<T>(fn: () => Promise<T>, attempts = 4): Promise<T> {
  let lastErr: unknown
  for (let i = 0; i < attempts; i++) {
    try {
      return await fn()
    } catch (e) {
      lastErr = e
      const waitMs = 2000 * (i + 1)
      console.error(`Intento ${i + 1}/${attempts} falló (${(e as Error).message?.slice(0, 120)}). Reintentando en ${waitMs}ms...`)
      await new Promise(r => setTimeout(r, waitMs))
    }
  }
  throw lastErr
}

async function main() {
  const minPromosArg = process.argv.find(a => a.startsWith('--min-promos='))
  const minPromos = minPromosArg ? parseInt(minPromosArg.split('=')[1], 10) : 0

  const commerces = await withRetry(() => prisma.commerce.findMany({
    select: {
      id: true,
      name: true,
      slug: true,
      activePromoCount: true,
      _count: { select: { branches: true } },
    },
    orderBy: { name: 'asc' },
  }))

  const groups = new Map<string, typeof commerces>()
  for (const c of commerces) {
    const key = normKey(c.name)
    if (!key) continue
    const arr = groups.get(key) ?? []
    arr.push(c)
    groups.set(key, arr)
  }

  const candidates = [...groups.entries()]
    .filter(([, arr]) => arr.length > 1)
    .filter(([, arr]) => arr.some(c => c.activePromoCount >= minPromos))
    .sort((a, b) => {
      const totalA = a[1].reduce((s, c) => s + c.activePromoCount, 0)
      const totalB = b[1].reduce((s, c) => s + c.activePromoCount, 0)
      return totalB - totalA
    })

  console.log(`Total comercios en DB: ${commerces.length}`)
  console.log(`Grupos candidatos a fusión: ${candidates.length}\n`)

  for (const [key, arr] of candidates) {
    const totalPromos = arr.reduce((s, c) => s + c.activePromoCount, 0)
    const totalBranches = arr.reduce((s, c) => s + c._count.branches, 0)
    console.log(`── "${key}" (${arr.length} variantes, ${totalPromos} promos activas, ${totalBranches} sucursales) ──`)
    for (const c of arr.sort((a, b) => b.activePromoCount - a.activePromoCount)) {
      console.log(`   [${c.activePromoCount} promos, ${c._count.branches} suc] "${c.name}" (slug: ${c.slug}, id: ${c.id})`)
    }
    console.log()
  }

  console.log(`═══════════════════════`)
  console.log(`${candidates.length} grupos con nombres duplicados detectados.`)
  console.log(`Comercios involucrados: ${candidates.reduce((s, [, arr]) => s + arr.length, 0)}`)

  await prisma.$disconnect()
}

main().catch(e => { console.error('ERROR:', e); process.exit(1) })
