export const dynamic = 'force-dynamic'
import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'

// Sin `event` se cuenta un click (comportamiento original: banner_<id>_clicks_*).
const EVENT_SUFFIX: Record<string, string> = {
  click: 'clicks',
  view: 'views',
  dismiss: 'dismisses',
}

async function increment(key: string) {
  const existing = await prisma.siteConfig.findUnique({ where: { key } })
  const next = String((parseInt(existing?.value ?? '0') || 0) + 1)
  await prisma.siteConfig.upsert({
    where: { key },
    create: { key, value: next },
    update: { value: next },
  })
}

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}))
  const bannerId = String(body.bannerId ?? 'unknown').slice(0, 80)
  const suffix = EVENT_SUFFIX[String(body.event ?? 'click')]
  if (!suffix) return NextResponse.json({ ok: false, error: 'invalid event' }, { status: 400 })

  const today = new Date().toISOString().slice(0, 10)
  await increment(`banner_${bannerId}_${suffix}_total`)
  await increment(`banner_${bannerId}_${suffix}_${today}`)

  return NextResponse.json({ ok: true })
}
