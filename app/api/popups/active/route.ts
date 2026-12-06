export const dynamic = 'force-dynamic'
import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url)
  const path = searchParams.get('path') || ''
  const categorySlug = searchParams.get('categorySlug') || ''
  const keyword = (searchParams.get('keyword') || '').toLowerCase().trim()

  const now = new Date()
  const candidates = await prisma.popup.findMany({
    where: {
      active: true,
      AND: [
        { OR: [{ startsAt: null }, { startsAt: { lte: now } }] },
        { OR: [{ endsAt: null }, { endsAt: { gte: now } }] },
      ],
      paths: { has: path },
    },
    orderBy: { priority: 'desc' },
  })

  const match = candidates.find((p) => {
    if (p.targetType === 'NONE') return true
    if (p.targetType === 'CATEGORY') {
      return !!categorySlug && p.categorySlug?.toLowerCase() === categorySlug.toLowerCase()
    }
    if (p.targetType === 'KEYWORD') {
      return !!keyword && !!p.keyword && keyword.includes(p.keyword.toLowerCase())
    }
    return false
  })

  return NextResponse.json({ popup: match ?? null })
}
