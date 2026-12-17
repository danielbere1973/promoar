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

const EDITABLE_FIELDS = [
  'name', 'active', 'priority', 'startsAt', 'endsAt', 'paths',
  'frequency', 'cooldownHours', 'targetType', 'categorySlugs', 'keyword',
  'mode', 'href', 'hrefAndroid', 'hrefIos', 'imageSrc', 'imageSrcMobile', 'imageAlt',
  'brand', 'badge', 'month', 'year', 'fromLabel', 'toLabel', 'kicker',
  'bigValue', 'footerPill', 'subline', 'ctaLabel', 'legal',
] as const

export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  if (!(await isAuthorized(req))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  const body = await req.json().catch(() => ({}))
  const data: Record<string, unknown> = {}
  for (const field of EDITABLE_FIELDS) {
    if (!(field in body)) continue
    if (field === 'startsAt' || field === 'endsAt') {
      data[field] = body[field] ? new Date(body[field]) : null
    } else if (field === 'priority' || field === 'cooldownHours') {
      data[field] = body[field] != null ? Number(body[field]) : null
    } else {
      data[field] = body[field]
    }
  }

  const popup = await prisma.popup.update({ where: { id: params.id }, data })
  return NextResponse.json({ popup })
}

export async function DELETE(req: NextRequest, { params }: { params: { id: string } }) {
  if (!(await isAuthorized(req))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  await prisma.popup.delete({ where: { id: params.id } })
  return NextResponse.json({ ok: true })
}
