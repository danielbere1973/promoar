export const dynamic = 'force-dynamic';
import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getServerSession } from 'next-auth'

// Simple check for Admin role
async function isAdmin() {
  const session = await getServerSession()
  if (!session?.user?.email) return false
  const user = await prisma.user.findUnique({
    where: { email: session.user.email },
    select: { role: true }
  })
  return user?.role === 'ADMIN'
}

export async function GET() {
  if (!await isAdmin()) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  try {
    const users = await prisma.user.findMany({
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        name: true,
        lastName: true,
        email: true,
        role: true,
        active: true,
        createdAt: true,
        lastLoginAt: true,
        image: true,
        phoneMobile: true,
        phoneFixed: true,
        documentType: true,
        documentNumber: true,
        addressStreet: true,
        addressNumber: true,
        addressFloor: true,
        addressApt: true,
        addressCity: true,
        addressState: true,
        addressZipCode: true,
        addressCountry: true,
        financialProfile: {
          select: {
            _count: { select: { banks: true, cards: true, wallets: true } },
            banks: { select: { bank: { select: { name: true } } } },
            wallets: { select: { wallet: { select: { name: true } } } },
            cards: {
              select: {
                cardType: true,
                cardTier: true,
                label: true,
                lastFour: true,
                bank: { select: { name: true } },
                cardNetwork: { select: { name: true } },
                wallet: { select: { name: true } }
              }
            }
          }
        }
      }
    })
    return NextResponse.json({ users })
  } catch (error) {
    return NextResponse.json({ error: 'Error' }, { status: 500 })
  }
}

export async function PUT(req: Request) {
  if (!await isAdmin()) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  try {
    const { id, active, role } = await req.json()
    const updated = await prisma.user.update({
      where: { id },
      data: { active, role }
    })
    return NextResponse.json(updated)
  } catch (error) {
    return NextResponse.json({ error: 'Error' }, { status: 500 })
  }
}

export async function DELETE(req: Request) {
  if (!await isAdmin()) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  try {
    const { searchParams } = new URL(req.url)
    const id = searchParams.get('id')
    if (!id) return NextResponse.json({ error: 'Missing Id' }, { status: 400 })
    
    await prisma.user.delete({ where: { id } })
    return NextResponse.json({ success: true })
  } catch (error) {
    return NextResponse.json({ error: 'Error' }, { status: 500 })
  }
}
