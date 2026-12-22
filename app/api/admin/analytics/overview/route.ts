import { NextRequest, NextResponse } from 'next/server'
import { getToken } from 'next-auth/jwt'
import { prisma } from '@/lib/prisma'
import { parseDateRange } from '@/lib/analytics/dateRange'

export const dynamic = 'force-dynamic'

// Panel ejecutivo de Stats — reemplaza "comercios más clickeados" (catálogo,
// no clicks reales) y "Clicks externos" (casi sin tráfico real, ver
// app/api/r/route.ts) por series reales sobre UserEvent, alimentado ahora por
// PROMO_VIEW en /promos/[slug] y COMMERCE_CLICK(source=detail_page) en
// /comercios/[slug] — las puertas de entrada reales por SEO/Google.
//
// Funnel: PROMO_VIEW (vio el detalle de una promo) -> COMMERCE_CLICK con
// source='detail_page' (vio el detalle del comercio, acción más "fuerte"
// de interés) -> ACTION_SAVE_OR_USE (guardó/usó la promo, conversión real).
export async function GET(req: NextRequest) {
  const token = await getToken({ req, secret: process.env.NEXTAUTH_SECRET })
  if (!token || token.role !== 'ADMIN') {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const range = parseDateRange(req.nextUrl.searchParams)
  if ('error' in range) {
    return NextResponse.json({ error: range.error }, { status: 400 })
  }
  const { since, until, prevSince, prevUntil, days } = range

  const EVENT_TYPES = ['PROMO_VIEW', 'COMMERCE_CLICK', 'ACTION_SAVE_OR_USE'] as const

  const [currentEvents, previousEvents] = await Promise.all([
    prisma.userEvent.findMany({
      where: { eventType: { in: EVENT_TYPES as unknown as string[] }, createdAt: { gte: since, lt: until } },
      select: { eventType: true, payload: true, createdAt: true },
    }),
    prisma.userEvent.findMany({
      where: { eventType: { in: EVENT_TYPES as unknown as string[] }, createdAt: { gte: prevSince, lt: prevUntil } },
      select: { eventType: true },
    }),
  ])

  // --- Serie diaria (para el gráfico de tendencia) ---
  const dayKey = (d: Date) => d.toISOString().slice(0, 10)
  const seriesMap = new Map<string, { promoViews: number; commerceViews: number; conversions: number }>()
  for (let i = 0; i < days; i++) {
    const d = new Date(since.getTime() + i * 24 * 60 * 60 * 1000)
    seriesMap.set(dayKey(d), { promoViews: 0, commerceViews: 0, conversions: 0 })
  }

  let promoViewsTotal = 0
  let commerceDetailViewsTotal = 0
  let conversionsTotal = 0

  for (const ev of currentEvents) {
    const key = dayKey(ev.createdAt)
    const bucket = seriesMap.get(key)
    if (ev.eventType === 'PROMO_VIEW') {
      promoViewsTotal++
      if (bucket) bucket.promoViews++
    } else if (ev.eventType === 'COMMERCE_CLICK') {
      const source = (ev.payload as any)?.source
      if (source === 'detail_page') {
        commerceDetailViewsTotal++
        if (bucket) bucket.commerceViews++
      }
    } else if (ev.eventType === 'ACTION_SAVE_OR_USE') {
      conversionsTotal++
      if (bucket) bucket.conversions++
    }
  }

  const series = Array.from(seriesMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, v]) => ({ date, ...v }))

  // --- Comparación con el período anterior ---
  let prevPromoViews = 0
  let prevCommerceDetailViews = 0
  let prevConversions = 0
  for (const ev of previousEvents) {
    if (ev.eventType === 'PROMO_VIEW') prevPromoViews++
    else if (ev.eventType === 'COMMERCE_CLICK') prevCommerceDetailViews++
    else if (ev.eventType === 'ACTION_SAVE_OR_USE') prevConversions++
  }

  function pctChange(curr: number, prev: number): number | null {
    if (prev === 0) return curr > 0 ? null : 0 // null = "sin base de comparación", no 0% ni infinito
    return Math.round(((curr - prev) / prev) * 1000) / 10
  }

  // --- Top comercios por vista de ficha propia (COMMERCE_CLICK detail_page) ---
  const commerceCounts = new Map<string, number>()
  for (const ev of currentEvents) {
    if (ev.eventType !== 'COMMERCE_CLICK') continue
    const payload = ev.payload as any
    if (payload?.source !== 'detail_page') continue
    const name = payload?.commerceName
    if (!name) continue
    commerceCounts.set(name, (commerceCounts.get(name) ?? 0) + 1)
  }
  const topCommerceNames = Array.from(commerceCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 15)
    .map(([name]) => name)
  const commerceRows = await prisma.commerce.findMany({
    where: { name: { in: topCommerceNames } },
    select: { name: true, slug: true, logoUrl: true },
  })
  const commerceBySlugName = new Map(commerceRows.map(c => [c.name, c]))
  const topCommerces = topCommerceNames.map(name => ({
    commerceName: name,
    slug: commerceBySlugName.get(name)?.slug ?? null,
    logoUrl: commerceBySlugName.get(name)?.logoUrl ?? null,
    views: commerceCounts.get(name) ?? 0,
  }))

  // --- Top promos por vista de detalle (PROMO_VIEW) ---
  const promoCounts = new Map<string, number>()
  for (const ev of currentEvents) {
    if (ev.eventType !== 'PROMO_VIEW') continue
    const promoId = (ev.payload as any)?.promoId
    if (!promoId) continue
    promoCounts.set(promoId, (promoCounts.get(promoId) ?? 0) + 1)
  }
  const topPromoIds = Array.from(promoCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 15)
    .map(([id]) => id)
  const promoRows = await prisma.promo.findMany({
    where: { id: { in: topPromoIds } },
    select: { id: true, title: true, slug: true, commerce: { select: { name: true, slug: true, logoUrl: true } } },
  })
  const promoById = new Map(promoRows.map(p => [p.id, p]))
  const topPromos = topPromoIds
    .map(id => {
      const p = promoById.get(id)
      if (!p) return null
      return {
        promoId: id,
        title: p.title,
        slug: p.slug,
        commerceName: p.commerce.name,
        commerceSlug: p.commerce.slug,
        logoUrl: p.commerce.logoUrl,
        views: promoCounts.get(id) ?? 0,
      }
    })
    .filter((x): x is NonNullable<typeof x> => x !== null)

  return NextResponse.json(
    {
      days,
      since: since.toISOString(),
      kpis: {
        promoViews: { value: promoViewsTotal, changePct: pctChange(promoViewsTotal, prevPromoViews) },
        commerceDetailViews: { value: commerceDetailViewsTotal, changePct: pctChange(commerceDetailViewsTotal, prevCommerceDetailViews) },
        conversions: { value: conversionsTotal, changePct: pctChange(conversionsTotal, prevConversions) },
      },
      series,
      topPromos,
      topCommerces,
    },
    { headers: { 'Cache-Control': 'no-store' } }
  )
}
