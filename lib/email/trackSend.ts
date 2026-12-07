import { prisma } from '@/lib/prisma'

// Registra un envío individual de email (campaign = tipo de envío, ej. 'activate-profile',
// 'newsletter', 'personalized-<tema>') para poder medir el funnel enviado -> entregado ->
// abierto -> clickeado por destinatario, cruzando luego con los eventos que manda el
// webhook de Resend (ver app/api/webhooks/resend/route.ts).
export async function trackEmailSend(params: {
  userId?: string | null
  email: string
  campaign: string
  resendId?: string | null
}) {
  try {
    await prisma.emailSend.create({
      data: {
        userId: params.userId ?? null,
        email: params.email,
        campaign: params.campaign,
        resendId: params.resendId ?? null,
      },
    })
  } catch {
    // No bloquear el envío de emails si falla el registro de tracking.
  }
}
