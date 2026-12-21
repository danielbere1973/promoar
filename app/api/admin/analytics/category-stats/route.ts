import { NextRequest, NextResponse } from 'next/server'
import { getToken } from 'next-auth/jwt'
import { prisma } from '@/lib/prisma'
import { parseDateRange } from '@/lib/analytics/dateRange'

export const dynamic = 'force-dynamic'

// Reemplaza el contador acumulado por SiteConfig (category_view_<slug>_total/
// _<fecha>) por una agregación real sobre UserEvent.PROMO_VIEW — mismo patrón
// que /api/admin/analytics/overview, pero agrupado por categoría en vez de
// global. Necesario porque SiteConfig no guarda qué promo individual generó
// cada vista (no permite drill-down a promos ni sumar rangos arbitrarios sin
// leer una fila por día).
export async function GET(req: NextRequest) {
  const token = await getToken({ req, secret: process.env.NEXTAUTH_SECRET })
  if (!token || token.role !== 'ADMIN') {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const range = parseDateRange(req.nextUrl.searchParams)
  if ('error' in range) {
    return NextResponse.json({ error: range.error }, { status: 400 })
  }
  const { since, until } = range

  const todayStart = new Date(new Date().setHours(0, 0, 0, 0))

  const [events, categories] = await Promise.all([
    prisma.userEvent.findMany({
      where: { eventType: 'PROMO_VIEW', createdAt: { gte: since, lt: until } },
      select: { payload: true, createdAt: true },
    }),
    prisma.category.findMany({ select: { id: true, name: true, slug: true } }),
  ])

  const promoIds = Array.from(
    new Set(events.map(e => (e.payload as any)?.promoId).filter(Boolean))
  ) as string[]

  const promoRows = promoIds.length
    ? await prisma.promo.findMany({
        where: { id: { in: promoIds } },
        select: { id: true, categoryId: true },
      })
    : []
  const categoryIdByPromo = new Map(promoRows.map(p => [p.id, p.categoryId]))

  const totalByCategory = new Map<string, number>()
  const todayByCategory = new Map<string, number>()

  for (const ev of events) {
    const promoId = (ev.payload as any)?.promoId
    if (!promoId) continue
    const categoryId = categoryIdByPromo.get(promoId)
    if (!categoryId) continue
    totalByCategory.set(categoryId, (totalByCategory.get(categoryId) ?? 0) + 1)
    if (ev.createdAt >= todayStart) {
      todayByCategory.set(categoryId, (todayByCategory.get(categoryId) ?? 0) + 1)
    }
  }

  const stats = categories
    .map(c => ({
      id: c.id,
      name: c.name,
      slug: c.slug,
      total: totalByCategory.get(c.id) ?? 0,
      today: todayByCategory.get(c.id) ?? 0,
    }))
    .filter(c => c.total > 0)

  return NextResponse.json(
    { since: since.toISOString(), until: until.toISOString(), categories: stats },
    { headers: { 'Cache-Control': 'no-store' } }
  )
}
