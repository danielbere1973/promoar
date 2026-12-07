'use client'

import { useEffect, useRef, useState } from 'react'
import { usePathname } from 'next/navigation'
import { X, Undo2 } from 'lucide-react'

/**
 * Popup de campaña con dos modos:
 *  - Modo tarjeta (imageSrc vacío): arma el aviso con texto, atribuido a la marca.
 *  - Modo imagen (imageSrc completo): muestra la creatividad que provee el anunciante.
 *
 * Para una campaña nueva: editá POPUP.
 * - `id` cambia la clave de localStorage, así se vuelve a mostrar a todos.
 * - `bannerId` es la clave de las métricas en /api/track/click: vistas, clics y cierres
 *   (banner_<bannerId>_views|clicks|dismisses_total y _<fecha>). Se ven en /admin.
 * - `startsAt` / `endsAt` controlan la vigencia: fuera de rango no se muestra
 *   (importante para no mostrar una promo vencida).
 */
const POPUP = {
  id: 'jumbo-100-dic-2026',
  bannerId: 'popup_test_jumbo',
  startsAt: '2026-12-04T00:00:00-03:00',
  endsAt: '2026-12-06T23:59:59-03:00',
  href: 'https://www.jumbo.com.ar/',

  // Modo imagen: si completás imageSrc se usa la creatividad del anunciante.
  imageSrc: '' as string,
  imageSrcMobile: '' as string,
  imageAlt: '',

  // Modo tarjeta
  brand: 'Jumbo',
  badge: 'Promo del finde',
  month: 'Diciembre',
  year: '2026',
  fromLabel: 'Viernes 04',
  toLabel: 'Domingo 06',
  kicker: 'te devuelve',
  bigValue: '100%',
  footerPill: 'En productos seleccionados del súper',
  subline: 'Te lo devuelven en $$$Check para tu próxima compra',
  ctaLabel: 'Ver la promo en Jumbo',
  legal:
    'Promoción de Jumbo, informada por PromoAR. Podés llevar hasta 6 unidades de igual marca y variedad. Válido en sucursales Jumbo del país, excepto Madero, Arenales y Comodoro Rivadavia. Legales en jumbo.com.ar/legales.',
}

// Solo en pantallas públicas principales (no en admin, login, detalle, etc.)
const VISIBLE_PATHS = ['/', '/promos', '/promos/explorar']
const DELAY_MS = 2500
const HOURS_BETWEEN_SHOWS = 24
const MOBILE_QUERY = '(max-width: 639px)'

type PopupEvent = 'view' | 'click' | 'dismiss'

function trackEvent(bannerId: string, event: PopupEvent) {
  fetch('/api/track/click', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ bannerId, event }),
    keepalive: true,
  }).catch(() => {})
}

export default function PromoPopup() {
  const pathname = usePathname()
  const [open, setOpen] = useState(false)
  const closeRef = useRef<HTMLButtonElement>(null)
  const c = POPUP
  const imageMode = !!c.imageSrc
  const storageKey = `sponsorPopup:${c.id}`

  const eligiblePath = !!pathname && VISIBLE_PATHS.includes(pathname)

  useEffect(() => {
    if (!eligiblePath) return
    const now = Date.now()
    if (now < Date.parse(c.startsAt) || now > Date.parse(c.endsAt)) return

    try {
      const last = Number(localStorage.getItem(storageKey) || 0)
      if (last && now - last < HOURS_BETWEEN_SHOWS * 3600 * 1000) return
    } catch {
      // localStorage bloqueado: se muestra igual
    }

    let cancelled = false
    let timer: ReturnType<typeof setTimeout> | undefined
    const openLater = () => {
      timer = setTimeout(() => !cancelled && setOpen(true), DELAY_MS)
    }

    let img: HTMLImageElement | undefined
    if (imageMode) {
      // En modo imagen solo se abre si la imagen de este dispositivo carga bien.
      const isMobile = window.matchMedia(MOBILE_QUERY).matches
      const src = isMobile && c.imageSrcMobile ? c.imageSrcMobile : c.imageSrc
      img = new window.Image()
      img.onload = () => !cancelled && openLater()
      img.src = src
    } else {
      openLater()
    }

    return () => {
      cancelled = true
      if (img) img.onload = null
      if (timer) clearTimeout(timer)
    }
  }, [eligiblePath, storageKey, imageMode, c.startsAt, c.endsAt, c.imageSrc, c.imageSrcMobile])

  const close = (reason: 'dismiss' | 'click' = 'dismiss') => {
    if (reason === 'dismiss') trackEvent(c.bannerId, 'dismiss')
    setOpen(false)
    try {
      localStorage.setItem(storageKey, String(Date.now()))
    } catch {
      /* noop */
    }
  }

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close()
    }
    trackEvent(c.bannerId, 'view')
    document.addEventListener('keydown', onKey)
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    closeRef.current?.focus()
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = prevOverflow
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  if (!open || !eligiblePath) return null

  const onCtaClick = () => {
    trackEvent(c.bannerId, 'click')
    close('click')
  }

  return (
    <>
      <style>{`
        @keyframes sponsorPopupFade { from { opacity: 0 } to { opacity: 1 } }
        @keyframes sponsorPopupIn {
          from { opacity: 0; transform: translateY(14px) scale(.97) }
          to { opacity: 1; transform: translateY(0) scale(1) }
        }
        .sponsor-popup-overlay { animation: sponsorPopupFade .25s ease-out }
        .sponsor-popup-card { animation: sponsorPopupIn .3s cubic-bezier(.2,.9,.3,1.1) }
        @media (prefers-reduced-motion: reduce) {
          .sponsor-popup-overlay, .sponsor-popup-card { animation: none }
        }
      `}</style>

      <div
        className="sponsor-popup-overlay fixed inset-0 z-[100] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
        onClick={(e) => {
          if (e.target === e.currentTarget) close()
        }}
      >
        <div
          role="dialog"
          aria-modal="true"
          aria-label={imageMode ? `Publicidad de ${c.brand}` : `${c.brand} ${c.kicker} ${c.bigValue}`}
          className="sponsor-popup-card relative w-full max-w-3xl"
        >
          <button
            ref={closeRef}
            onClick={() => close()}
            aria-label="Cerrar"
            className="absolute -top-3 right-0 z-10 flex h-9 w-9 items-center justify-center rounded-full bg-white text-gray-700 shadow-lg transition hover:bg-gray-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/80 sm:-right-3"
          >
            <X className="h-5 w-5" />
          </button>

          {imageMode ? (
            <>
              <a
                href={c.href}
                target="_blank"
                rel="noopener noreferrer sponsored"
                onClick={onCtaClick}
                className="block overflow-hidden rounded-2xl shadow-2xl focus:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
              >
                <picture>
                  {c.imageSrcMobile && <source media={MOBILE_QUERY} srcSet={c.imageSrcMobile} />}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={c.imageSrc} alt={c.imageAlt} className="block h-auto w-full" />
                </picture>
              </a>
              <p className="mt-2 text-center text-[11px] font-medium text-white/70">Publicidad</p>
            </>
          ) : (
            <div
              className="overflow-hidden rounded-3xl text-white shadow-2xl"
              style={{
                background:
                  'radial-gradient(circle at 18% 12%, rgba(255,255,255,.22), transparent 45%), linear-gradient(160deg, #7ccf2a 0%, #5fb61c 55%, #478f12 100%)',
              }}
            >
              {/* Marca + fechas */}
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 pt-5 pr-14 sm:px-7 sm:pt-6">
                <span className="rounded-full bg-[#1f2a1f] px-4 py-1 text-xl font-black tracking-tight sm:text-2xl">
                  {c.brand}
                </span>
                <span className="text-sm font-bold sm:text-base">{c.badge}</span>
                <div className="flex items-center gap-2 text-xs uppercase leading-tight sm:ml-auto">
                  <span className="text-sm font-semibold normal-case">{c.month} {c.year}</span>
                  <span className="opacity-60" aria-hidden="true">|</span>
                  <div>
                    <span className="block text-[10px] tracking-wider opacity-85">Del</span>
                    <strong className="text-sm font-bold">{c.fromLabel}</strong>
                  </div>
                  <span aria-hidden="true" className="text-lg opacity-90">›</span>
                  <div>
                    <span className="block text-[10px] tracking-wider opacity-85">Al</span>
                    <strong className="text-sm font-bold">{c.toLabel}</strong>
                  </div>
                </div>
              </div>

              {/* Mensaje principal */}
              <div className="px-5 pt-3 text-center sm:px-7">
                <p className="text-3xl font-black leading-none tracking-tight sm:text-5xl">
                  <span className="inline-flex items-center gap-2 uppercase">
                    <Undo2 className="h-[.8em] w-[.8em] shrink-0" strokeWidth={3} aria-hidden="true" />
                    {c.brand} {c.kicker}
                  </span>
                </p>
                <p
                  className="font-black leading-[.9] tracking-tighter text-[#1f2a1f]"
                  style={{ fontSize: 'clamp(96px, 22vw, 190px)', textShadow: '0 4px 0 rgba(255,255,255,.18)' }}
                >
                  {c.bigValue}
                </p>
              </div>

              {/* Pastilla + acciones */}
              <div className="px-5 text-center sm:px-7">
                <span className="inline-block rounded-full border-2 border-white/35 bg-[#0f6b3a] px-6 py-2 text-sm font-extrabold uppercase tracking-wide sm:text-base">
                  {c.footerPill}
                </span>
                <p className="mt-2 text-sm font-semibold text-white/95">{c.subline}</p>

                <div className="mt-4 flex flex-col items-center gap-1">
                  <a
                    href={c.href}
                    target="_blank"
                    rel="noopener noreferrer sponsored"
                    onClick={onCtaClick}
                    className="inline-block rounded-xl bg-white px-7 py-3 text-base font-extrabold text-green-800 shadow transition hover:-translate-y-0.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/80 focus-visible:ring-offset-2 focus-visible:ring-offset-green-700"
                  >
                    {c.ctaLabel}
                  </a>
                  <button
                    onClick={() => close()}
                    className="p-2 text-sm text-white/90 hover:underline focus:outline-none focus-visible:underline"
                  >
                    Ahora no
                  </button>
                </div>
              </div>

              <p className="px-5 pb-5 pt-1 text-center text-[10.5px] leading-snug text-white/85 sm:px-7">
                {c.legal}
              </p>
            </div>
          )}
        </div>
      </div>
    </>
  )
}
