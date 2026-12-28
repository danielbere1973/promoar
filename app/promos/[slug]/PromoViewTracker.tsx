'use client'
import { useEffect } from 'react'
import { useTracking } from '@/lib/useTracking'
import { useBotFingerprint } from '@/lib/useBotFingerprint'

// La página de detalle (page.tsx) es un Server Component estático
// (revalidate=false) — no puede disparar eventos de tracking directamente.
// Este componente vive montado ahí solo para registrar la vista una vez
// por carga de página, con los datos ya resueltos server-side (sin fetch propio).
export default function PromoViewTracker({
  promoId,
  promoTitle,
  commerceName,
  categorySlug,
  discount,
}: {
  promoId: string
  promoTitle: string
  commerceName: string
  categorySlug: string
  discount?: number
}) {
  const { track } = useTracking()
  const botSuspected = useBotFingerprint()

  useEffect(() => {
    track({ type: 'PROMO_VIEW', promoId, promoTitle, commerceName, categorySlug, discount, botSuspected })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [promoId, botSuspected])

  return null
}
