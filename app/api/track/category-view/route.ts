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

// Contador liviano de visitas a /promos/[slug] y /comercios/[slug], agregado
// por categoría de la promo (o defaultCategory del comercio) y, por separado,
// por comercio — usado para estimar alcance antes de armar un popup
// segmentado por rubro o por comercio puntual (ej. Estación Mascotera /
// petshops). Reemplaza a PostHog (sin acceso a la cuenta existente) con el
// mismo mecanismo SiteConfig ya usado por /api/track/click.
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}))
  const categorySlug = String(body.categorySlug ?? '').trim().slice(0, 80)
  const commerceSlug = String(body.commerceSlug ?? '').trim().slice(0, 80)
  if (!categorySlug && !commerceSlug) {
    return NextResponse.json({ ok: false, error: 'missing categorySlug/commerceSlug' }, { status: 400 })
  }

  const today = new Date().toISOString().slice(0, 10)
  if (categorySlug) {
    await increment(`category_view_${categorySlug}_total`)
    await increment(`category_view_${categorySlug}_${today}`)
  }
  if (commerceSlug) {
    await increment(`commerce_view_${commerceSlug}_total`)
    await increment(`commerce_view_${commerceSlug}_${today}`)
  }

  return NextResponse.json({ ok: true })
}
