export const dynamic = 'force-dynamic'
import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { prisma } from '@/lib/prisma'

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

async function metricsFor(popupId: string) {
  const today = new Date().toISOString().slice(0, 10)
  const keys = [
    `banner_${popupId}_views_total`,
    `banner_${popupId}_clicks_total`,
    `banner_${popupId}_dismisses_total`,
    `banner_${popupId}_views_${today}`,
    `banner_${popupId}_clicks_${today}`,
    `banner_${popupId}_dismisses_${today}`,
  ]
  const rows = await prisma.siteConfig.findMany({ where: { key: { in: keys } } })
  const val = (k: string) => parseInt(rows.find((r) => r.key === k)?.value ?? '0') || 0
  const viewsTotal = val(keys[0])
  const clicksTotal = val(keys[1])
  return {
    viewsTotal,
    clicksTotal,
    dismissesTotal: val(keys[2]),
    viewsToday: val(keys[3]),
    clicksToday: val(keys[4]),
    dismissesToday: val(keys[5]),
    ctr: viewsTotal > 0 ? clicksTotal / viewsTotal : 0,
  }
}

export async function GET(req: NextRequest) {
  if (!(await isAuthorized(req))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  const popups = await prisma.popup.findMany({ orderBy: { priority: 'desc' } })
  const withMetrics = await Promise.all(
    popups.map(async (p) => ({ ...p, metrics: await metricsFor(p.id) }))
  )
  return NextResponse.json({ popups: withMetrics })
}

export async function POST(req: NextRequest) {
  if (!(await isAuthorized(req))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  const body = await req.json().catch(() => ({}))
  if (!body.name || !body.href) {
    return NextResponse.json({ error: 'name y href son obligatorios' }, { status: 400 })
  }

  const popup = await prisma.popup.create({
    data: {
      name: String(body.name),
      active: body.active ?? true,
      priority: Number(body.priority) || 0,
      startsAt: body.startsAt ? new Date(body.startsAt) : null,
      endsAt: body.endsAt ? new Date(body.endsAt) : null,
      paths: Array.isArray(body.paths) && body.paths.length ? body.paths : ['/', '/promos', '/promos/explorar'],
      frequency: body.frequency || 'COOLDOWN',
      cooldownHours: body.cooldownHours != null ? Number(body.cooldownHours) : 24,
      targetType: body.targetType || 'NONE',
      categorySlugs: Array.isArray(body.categorySlugs) ? body.categorySlugs.filter(Boolean) : [],
      keyword: body.keyword || null,
      mode: body.mode || 'CARD',
      href: String(body.href),
      hrefAndroid: body.hrefAndroid || null,
      hrefIos: body.hrefIos || null,
      imageSrc: body.imageSrc || null,
      imageSrcMobile: body.imageSrcMobile || null,
      imageAlt: body.imageAlt || null,
      brand: body.brand || null,
      badge: body.badge || null,
      month: body.month || null,
      year: body.year || null,
      fromLabel: body.fromLabel || null,
      toLabel: body.toLabel || null,
      kicker: body.kicker || null,
      bigValue: body.bigValue || null,
      footerPill: body.footerPill || null,
      subline: body.subline || null,
      ctaLabel: body.ctaLabel || null,
      legal: body.legal || null,
    },
  })

  return NextResponse.json({ popup })
}
