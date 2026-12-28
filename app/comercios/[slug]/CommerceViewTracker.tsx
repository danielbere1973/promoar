'use client'
import { useEffect } from 'react'
import { useTracking } from '@/lib/useTracking'
import { useBotFingerprint } from '@/lib/useBotFingerprint'

// La página de detalle (page.tsx) es un Server Component estático
// (revalidate=false) — no puede disparar eventos de tracking directamente.
// Este componente vive montado ahí solo para registrar la vista una vez
// por carga de página, con los datos ya resueltos server-side (sin fetch propio).
export default function CommerceViewTracker({ commerceName }: { commerceName: string }) {
  const { track } = useTracking()
  const botSuspected = useBotFingerprint()

  useEffect(() => {
    track({ type: 'COMMERCE_CLICK', commerceName, source: 'detail_page', botSuspected })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [commerceName, botSuspected])

  return null
}
