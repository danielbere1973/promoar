import { NextRequest, NextResponse } from 'next/server'
import { getToken } from 'next-auth/jwt'
import { prisma } from '@/lib/prisma'

export const dynamic = 'force-dynamic'

// Funnel por campaña: enviado -> entregado -> abierto -> clickeado -> (perfil completado,
// solo para 'activate-profile'). "Completado" cuenta si FinancialProfile.createdAt es
// posterior al sentAt de ese envío puntual (evita contar como conversión a alguien que
// ya tenía perfil antes del mail).
export async function GET(req: NextRequest) {
  const token = await getToken({ req, secret: process.env.NEXTAUTH_SECRET })
  if (!token || token.role !== 'ADMIN') {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const days = Math.min(180, Math.max(1, Number(req.nextUrl.searchParams.get('days') ?? 30)))
  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000)

  const sends = await prisma.emailSend.findMany({
    where: { sentAt: { gte: since } },
    select: {
      id: true,
      userId: true,
      campaign: true,
      sentAt: true,
      deliveredAt: true,
      openedAt: true,
      clickedAt: true,
      bouncedAt: true,
      complainedAt: true,
    },
  })

  const userIds = Array.from(new Set(sends.map(s => s.userId).filter((id): id is string => !!id)))
  const profiles = userIds.length
    ? await prisma.financialProfile.findMany({
        where: { userId: { in: userIds } },
        select: { userId: true, createdAt: true },
      })
    : []
  const profileCreatedAtByUser = new Map(profiles.map(p => [p.userId, p.createdAt]))

  type Bucket = {
    campaign: string
    sent: number
    delivered: number
    opened: number
    clicked: number
    bounced: number
    complained: number
    completedProfile: number
  }
  const byCampaign = new Map<string, Bucket>()

  for (const s of sends) {
    let b = byCampaign.get(s.campaign)
    if (!b) {
      b = { campaign: s.campaign, sent: 0, delivered: 0, opened: 0, clicked: 0, bounced: 0, complained: 0, completedProfile: 0 }
      byCampaign.set(s.campaign, b)
    }
    b.sent++
    if (s.deliveredAt) b.delivered++
    if (s.openedAt) b.opened++
    if (s.clickedAt) b.clicked++
    if (s.bouncedAt) b.bounced++
    if (s.complainedAt) b.complained++

    if (s.userId) {
      const profileCreatedAt = profileCreatedAtByUser.get(s.userId)
      if (profileCreatedAt && profileCreatedAt > s.sentAt) b.completedProfile++
    }
  }

  const campaigns = Array.from(byCampaign.values()).sort((a, b) => b.sent - a.sent)

  const totals = campaigns.reduce(
    (acc, c) => ({
      sent: acc.sent + c.sent,
      delivered: acc.delivered + c.delivered,
      opened: acc.opened + c.opened,
      clicked: acc.clicked + c.clicked,
      bounced: acc.bounced + c.bounced,
      complained: acc.complained + c.complained,
      completedProfile: acc.completedProfile + c.completedProfile,
    }),
    { sent: 0, delivered: 0, opened: 0, clicked: 0, bounced: 0, complained: 0, completedProfile: 0 }
  )

  return NextResponse.json(
    { since: since.toISOString(), days, campaigns, totals },
    { headers: { 'Cache-Control': 'no-store' } }
  )
}
