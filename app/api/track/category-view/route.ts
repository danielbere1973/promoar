export const dynamic = 'force-dynamic'
import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'

async function increment(key: string) {
  const existing = await prisma.siteConfig.findUnique({ where: { key } })
  const next = String((parseInt(existing?.value ?? '0') || 0) + 1)
  await prisma.siteConfig.upsert({
    where: { key },
    create: { key, value: next },
    update: { value: next },
  })
}

// Contador liviano de visitas a /promos/[slug] agregado por categoría de la
// promo — usado para estimar alcance antes de armar un popup segmentado por
// rubro (ej. Estación Mascotera / petshops). Reemplaza a PostHog (sin acceso
// a la cuenta existente) con el mismo mecanismo SiteConfig ya usado por
// /api/track/click.
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}))
  const categorySlug = String(body.categorySlug ?? '').trim().slice(0, 80)
  if (!categorySlug) return NextResponse.json({ ok: false, error: 'missing categorySlug' }, { status: 400 })

  const today = new Date().toISOString().slice(0, 10)
  await increment(`category_view_${categorySlug}_total`)
  await increment(`category_view_${categorySlug}_${today}`)

  return NextResponse.json({ ok: true })
}
