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

// Mismo namespace que ya escribe /api/track/click (banner_<id>_<suffix>_*,
// sin distinguir popup/banner legacy — ver nota en app/api/admin/popups/route.ts).
// DynamicAdBanner.tsx manda el AdBanner.id real como bannerId al trackear.
async function metricsFor(bannerId: string) {
  const today = new Date().toISOString().slice(0, 10)
  const keys = [
    `banner_${bannerId}_views_total`,
    `banner_${bannerId}_clicks_total`,
    `banner_${bannerId}_views_${today}`,
    `banner_${bannerId}_clicks_${today}`,
  ]
  const rows = await prisma.siteConfig.findMany({ where: { key: { in: keys } } })
  const val = (k: string) => parseInt(rows.find((r) => r.key === k)?.value ?? '0') || 0
  const viewsTotal = val(keys[0])
  const clicksTotal = val(keys[1])
  return {
    viewsTotal,
    clicksTotal,
    viewsToday: val(keys[2]),
    clicksToday: val(keys[3]),
    ctr: viewsTotal > 0 ? clicksTotal / viewsTotal : 0,
  }
}

export async function GET(req: NextRequest) {
  if (!(await isAuthorized(req))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  const banners = await prisma.adBanner.findMany({ orderBy: { priority: 'desc' } })
  const withMetrics = await Promise.all(
    banners.map(async (b) => ({ ...b, metrics: await metricsFor(b.id) }))
  )
  return NextResponse.json({ banners: withMetrics })
}

export async function POST(req: NextRequest) {
  if (!(await isAuthorized(req))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  const body = await req.json().catch(() => ({}))
  if (!body.name || !body.href || !body.imageSrc) {
    return NextResponse.json({ error: 'name, href e imageSrc son obligatorios' }, { status: 400 })
  }

  const banner = await prisma.adBanner.create({
    data: {
      name: String(body.name),
      active: body.active ?? true,
      priority: Number(body.priority) || 0,
      startsAt: body.startsAt ? new Date(body.startsAt) : null,
      endsAt: body.endsAt ? new Date(body.endsAt) : null,
      href: String(body.href),
      entityName: body.entityName || null,
      imageSrc: String(body.imageSrc),
      imageSrcMobile: body.imageSrcMobile || null,
      imageAlt: body.imageAlt || null,
    },
  })

  return NextResponse.json({ banner })
}
