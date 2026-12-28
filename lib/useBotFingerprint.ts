'use client'
import { useEffect, useState } from 'react'

// El servidor/Edge Middleware solo ve el User-Agent, nunca el viewport real
// renderizado — un bot con UA de Chrome de escritorio pero viewport 375x812
// (dimensiones de iPhone) o navigator.webdriver===true solo se puede detectar
// acá, en el cliente. Devuelve el resultado en el primer render posible
// (todas las señales son síncronas) y, si da positivo, avisa al servidor vía
// POST /api/bot-signal con un nonce firmado pedido en el momento a
// GET /api/bot-signal/nonce (nunca generado server-side dentro de la página:
// /promos/[slug] y /comercios/[slug] son estáticas, así que un nonce horneado
// en ese HTML cacheado expiraría para casi todos los visitantes reales) — el
// middleware verifica el nonce (lib/botNonce.ts) y marca la IP para que el
// rate-limit la trate como bot aunque su UA diga lo contrario. No suprime el
// tracking: el caller sigue reportando el evento normal, solo con botSuspected=true.
function detectBotFingerprint(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false
  if ((navigator as any).webdriver === true) return true

  const ua = navigator.userAgent || ''
  const isDesktopUA = /windows nt|macintosh|x11; linux/i.test(ua) && !/mobile|android|iphone|ipad/i.test(ua)
  if (!isDesktopUA) return false

  // 375x812: viewport exacto de iPhone X/11 Pro/12 mini en modo CSS — imposible
  // en un navegador de escritorio real, señal clásica de un headless mal configurado.
  const w = window.innerWidth
  const h = window.innerHeight
  return (w === 375 && h === 812) || (w === 812 && h === 375)
}

export function useBotFingerprint(): boolean {
  const [botSuspected] = useState<boolean>(() => detectBotFingerprint())

  useEffect(() => {
    if (!botSuspected) return
    let cancelled = false
    fetch('/api/bot-signal/nonce')
      .then(res => res.json())
      .then(({ nonce }) => {
        if (cancelled || !nonce) return
        return fetch('/api/bot-signal', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ nonce }),
          keepalive: true,
        })
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [botSuspected])

  return botSuspected
}
