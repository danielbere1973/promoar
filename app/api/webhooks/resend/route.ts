export const dynamic = 'force-dynamic'
import { NextRequest, NextResponse } from 'next/server'
import { Webhook } from 'svix'
import { prisma } from '@/lib/prisma'

// Resend firma sus webhooks con el esquema de Svix (ver docs de Resend: "Verify webhooks").
// RESEND_WEBHOOK_SECRET se obtiene al crear el endpoint en el dashboard de Resend.
const webhookSecret = process.env.RESEND_WEBHOOK_SECRET

type ResendWebhookEvent = {
  type: string
  data: {
    email_id?: string
    to?: string[]
  }
}

export async function POST(req: NextRequest) {
  if (!webhookSecret) {
    return NextResponse.json({ error: 'Webhook no configurado' }, { status: 500 })
  }

  const payload = await req.text()
  const svixId = req.headers.get('svix-id')
  const svixTimestamp = req.headers.get('svix-timestamp')
  const svixSignature = req.headers.get('svix-signature')

  if (!svixId || !svixTimestamp || !svixSignature) {
    return NextResponse.json({ error: 'Faltan headers de firma' }, { status: 400 })
  }

  let event: ResendWebhookEvent
  try {
    const wh = new Webhook(webhookSecret)
    event = wh.verify(payload, {
      'svix-id': svixId,
      'svix-timestamp': svixTimestamp,
      'svix-signature': svixSignature,
    }) as ResendWebhookEvent
  } catch {
    return NextResponse.json({ error: 'Firma inválida' }, { status: 401 })
  }

  const resendId = event.data.email_id
  if (!resendId) return NextResponse.json({ ok: true })

  const now = new Date()
  const fieldByType: Record<string, string> = {
    'email.delivered': 'deliveredAt',
    'email.opened': 'openedAt',
    'email.clicked': 'clickedAt',
    'email.bounced': 'bouncedAt',
    'email.complained': 'complainedAt',
  }

  const field = fieldByType[event.type]
  if (!field) return NextResponse.json({ ok: true })

  try {
    // No pisar el timestamp si el evento ya habia llegado antes (ej. varios clicks).
    await prisma.emailSend.updateMany({
      where: { resendId, [field]: null },
      data: { [field]: now },
    })
  } catch {
    // No devolver error a Resend por un fallo de escritura — evita reintentos infinitos.
  }

  return NextResponse.json({ ok: true })
}
