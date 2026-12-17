export const dynamic = 'force-dynamic'
import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'

// Páginas de detalle de promo (/promos/<slug>) tienen un pathname único por
// promo, así que nunca van a matchear ningún `paths` configurado a mano en el
// admin (ver incidente 16/12/2026: popup de Coto con 24 vistas/24hs pese a
// tráfico mucho mayor — resultó ser tráfico que entra directo a /promos/[slug]
// sin pasar por /promos/explorar). Para esas páginas, en vez de exigir el path
// exacto, se resuelve la categoría real de esa promo server-side y se matchea
// por categoría — el cliente no manda `categorySlug` en detalle (no lo tiene
// sin otro fetch), así que se resuelve acá mismo a partir del slug.
const NON_DETAIL_PROMOS_PATHS = new Set(['/promos', '/promos/explorar', '/promos/grouped-demo'])

function extractPromoSlug(path: string): string | null {
  if (!path.startsWith('/promos/')) return null
  const rest = path.slice('/promos/'.length)
  if (!rest || rest.includes('/')) return null // excluye /promos/categoria/<x>, /promos/explorar/<x>, etc.
  if (NON_DETAIL_PROMOS_PATHS.has(path)) return null
  return rest
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url)
  const path = searchParams.get('path') || ''
  const keyword = (searchParams.get('keyword') || '').toLowerCase().trim()
  let categorySlug = searchParams.get('categorySlug') || ''

  const now = new Date()
  const dateFilter = {
    AND: [
      { OR: [{ startsAt: null }, { startsAt: { lte: now } }] },
      { OR: [{ endsAt: null }, { endsAt: { gte: now } }] },
    ],
  }

  let candidates = await prisma.popup.findMany({
    where: { active: true, ...dateFilter, paths: { has: path } },
    orderBy: { priority: 'desc' },
  })

  // Sin match exacto de path: si es una página de detalle de promo, resolver
  // su categoría real y buscar popups cuyo `categorySlugs` la cubra. Se
  // incluye tanto targetType=CATEGORY como targetType=NONE con
  // categorySlugs cargado — esto último permite que un popup "fijo" en sus
  // rutas generales (ej. Coto en /, /promos, /promos/explorar) además
  // aparezca en detalle de promos de su categoría, sin volverse condicional
  // en las rutas donde hoy es incondicional.
  if (candidates.length === 0) {
    const promoSlug = extractPromoSlug(path)
    if (promoSlug) {
      const promo = await prisma.promo.findUnique({
        where: { slug: promoSlug },
        select: { category: { select: { slug: true } } },
      })
      if (promo?.category?.slug) {
        categorySlug = promo.category.slug
        candidates = await prisma.popup.findMany({
          where: {
            active: true,
            ...dateFilter,
            targetType: { in: ['CATEGORY', 'NONE'] },
            categorySlugs: { has: categorySlug },
          },
          orderBy: { priority: 'desc' },
        })
      }
    }
  }

  const match = candidates.find((p) => {
    if (p.targetType === 'NONE') return true
    if (p.targetType === 'CATEGORY') {
      return !!categorySlug && p.categorySlugs.some((s) => s.toLowerCase() === categorySlug.toLowerCase())
    }
    if (p.targetType === 'KEYWORD') {
      return !!keyword && !!p.keyword && keyword.includes(p.keyword.toLowerCase())
    }
    return false
  })

  return NextResponse.json({ popup: match ?? null })
}
