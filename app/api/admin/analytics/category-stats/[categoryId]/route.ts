import { NextRequest, NextResponse } from 'next/server'
import { getToken } from 'next-auth/jwt'
import { prisma } from '@/lib/prisma'
import { parseDateRange } from '@/lib/analytics/dateRange'

export const dynamic = 'force-dynamic'

// Drill-down de /api/admin/analytics/category-stats: dado un categoryId, trae
// las promos más vistas dentro de esa categoría en el rango, agrupadas por
// comercio, con un ranking de posición del comercio dentro de la categoría
// (semilla de la métrica B2B: "tu comercio es #2 de 14 en Farmacias por vistas").
export async function GET(
  req: NextRequest,
  { params }: { params: { categoryId: string } }
) {
  const token = await getToken({ req, secret: process.env.NEXTAUTH_SECRET })
  if (!token || token.role !== 'ADMIN') {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const { categoryId } = params
  const range = parseDateRange(req.nextUrl.searchParams)
  if ('error' in range) {
    return NextResponse.json({ error: range.error }, { status: 400 })
  }
  const { since, until } = range

  const promosInCategory = await prisma.promo.findMany({
    where: { categoryId },
    select: { id: true, title: true, slug: true, commerceId: true, commerce: { select: { id: true, name: true, slug: true } } },
  })
  if (promosInCategory.length === 0) {
    return NextResponse.json({
      since: since.toISOString(),
      until: until.toISOString(),
      promos: [],
      commerceRanking: [],
    })
  }

  const promoIds = promosInCategory.map(p => p.id)
  const promoById = new Map(promosInCategory.map(p => [p.id, p]))

  const events = await prisma.userEvent.findMany({
    where: {
      eventType: 'PROMO_VIEW',
      createdAt: { gte: since, lt: until },
    },
    select: { payload: true },
  })

  const viewsByPromo = new Map<string, number>()
  const viewsByCommerce = new Map<string, number>()

  for (const ev of events) {
    const promoId = (ev.payload as any)?.promoId
    if (!promoId) continue
    const promo = promoById.get(promoId)
    if (!promo) continue // promo de otra categoría, descartar
    viewsByPromo.set(promoId, (viewsByPromo.get(promoId) ?? 0) + 1)
    viewsByCommerce.set(promo.commerceId, (viewsByCommerce.get(promo.commerceId) ?? 0) + 1)
  }

  const topPromos = Array.from(viewsByPromo.entries())
    .map(([promoId, views]) => {
      const promo = promoById.get(promoId)!
      return {
        promoId,
        promoSlug: promo.slug,
        title: promo.title,
        commerceId: promo.commerce.id,
        commerceName: promo.commerce.name,
        commerceSlug: promo.commerce.slug,
        views,
      }
    })
    .sort((a, b) => b.views - a.views)
    .slice(0, 50)

  // Ranking B2B: posición de cada comercio dentro de la categoría por vistas totales.
  const commerceRanking = Array.from(viewsByCommerce.entries())
    .map(([commerceId, views]) => {
      const anyPromo = promosInCategory.find(p => p.commerceId === commerceId)
      return {
        commerceId,
        commerceName: anyPromo?.commerce.name ?? '—',
        commerceSlug: anyPromo?.commerce.slug ?? '',
        views,
      }
    })
    .sort((a, b) => b.views - a.views)
    .map((row, idx, arr) => ({ ...row, rank: idx + 1, totalCommerces: arr.length }))

  return NextResponse.json(
    {
      since: since.toISOString(),
      until: until.toISOString(),
      promos: topPromos,
      commerceRanking,
    },
    { headers: { 'Cache-Control': 'no-store' } }
  )
}
