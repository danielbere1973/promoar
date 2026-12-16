'use client'

import { useEffect, useRef, useState } from 'react'
import { usePathname } from 'next/navigation'
import { useSession } from 'next-auth/react'
import { X, Undo2 } from 'lucide-react'
import { useOnboardingGate } from './OnboardingGateContext'

/**
 * Popup de campaña, configurado desde el admin (modelo Popup, ver
 * /api/admin/popups y /api/popups/active). Dos modos de contenido:
 *  - Modo tarjeta: arma el aviso con texto, atribuido a la marca.
 *  - Modo imagen: muestra la creatividad que provee el anunciante.
 *
 * Targeting (excluyente, un popup = un tipo): fijo (NONE), por categoría
 * filtrada en /promos/explorar (?cats=), o por palabra buscada en el
 * buscador de productos (evento `promoar:search`, ver SearchOverlay.tsx).
 *
 * Frecuencia por popup: ALWAYS, SESSION (sessionStorage), COOLDOWN
 * (localStorage + cooldownHours), ONCE_EVER (localStorage, para siempre).
 *
 * Para usuarios nuevos sin sesión, espera a que se resuelvan los demás
 * overlays de onboarding (selector de provincia, tour, prompt de instalar)
 * antes de arrancar su propio timer — ver OnboardingGateContext.
 */

type PopupData = {
  id: string
  bannerId: string
  mode: 'CARD' | 'IMAGE'
  href: string
  hrefAndroid: string | null
  hrefIos: string | null
  frequency: 'ALWAYS' | 'SESSION' | 'COOLDOWN' | 'ONCE_EVER'
  cooldownHours: number | null

  imageSrc: string | null
  imageSrcMobile: string | null
  imageAlt: string | null

  brand: string | null
  badge: string | null
  month: string | null
  year: string | null
  fromLabel: string | null
  toLabel: string | null
  kicker: string | null
  bigValue: string | null
  footerPill: string | null
  subline: string | null
  ctaLabel: string | null
  legal: string | null
}

const DELAY_MS = 2500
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

function getCategorySlug(): string {
  try {
    const params = new URLSearchParams(window.location.search)
    const cats = params.get('cats')
    if (!cats) return ''
    return cats.split(',')[0]?.trim() || ''
  } catch {
    return ''
  }
}

function alreadyShown(popup: PopupData): boolean {
  const key = `sponsorPopup:${popup.id}`
  try {
    if (popup.frequency === 'ALWAYS') return false
    if (popup.frequency === 'SESSION') return !!sessionStorage.getItem(key)
    if (popup.frequency === 'ONCE_EVER') return !!localStorage.getItem(key)
    // COOLDOWN
    const last = Number(localStorage.getItem(key) || 0)
    if (!last) return false
    const hours = popup.cooldownHours ?? 24
    return Date.now() - last < hours * 3600 * 1000
  } catch {
    return false
  }
}

function markShown(popup: PopupData) {
  const key = `sponsorPopup:${popup.id}`
  try {
    if (popup.frequency === 'SESSION') {
      sessionStorage.setItem(key, String(Date.now()))
    } else if (popup.frequency !== 'ALWAYS') {
      localStorage.setItem(key, String(Date.now()))
    }
  } catch {
    /* noop */
  }
}

export default function PromoPopup() {
  const pathname = usePathname()
  const { status } = useSession()
  const { provinceSelectorDone, tourDone, installPromptDone } = useOnboardingGate()
  const [popup, setPopup] = useState<PopupData | null>(null)
  const [open, setOpen] = useState(false)
  const closeRef = useRef<HTMLButtonElement>(null)
  const [keyword, setKeyword] = useState('')

  useEffect(() => {
    const onSearch = (e: Event) => {
      const detail = (e as CustomEvent<{ query?: string }>).detail
      setKeyword(detail?.query || '')
    }
    window.addEventListener('promoar:search', onSearch)
    return () => window.removeEventListener('promoar:search', onSearch)
  }, [])

  const onboardingReady = status === 'authenticated' || (provinceSelectorDone && tourDone && installPromptDone)

  useEffect(() => {
    if (!pathname) return
    if (!onboardingReady) return

    let cancelled = false
    let timer: ReturnType<typeof setTimeout> | undefined

    async function resolve() {
      try {
        const params = new URLSearchParams({ path: pathname })
        const categorySlug = getCategorySlug()
        if (categorySlug) params.set('categorySlug', categorySlug)
        if (keyword) params.set('keyword', keyword)

        const res = await fetch(`/api/popups/active?${params.toString()}`)
        if (!res.ok) return
        const data = await res.json()
        const candidate: PopupData | null = data?.popup ?? null
        if (!candidate || cancelled) return
        if (alreadyShown(candidate)) return

        setPopup(candidate)

        const openLater = () => {
          timer = setTimeout(() => !cancelled && setOpen(true), DELAY_MS)
        }

        if (candidate.mode === 'IMAGE' && candidate.imageSrc) {
          const isMobile = window.matchMedia(MOBILE_QUERY).matches
          const src = isMobile && candidate.imageSrcMobile ? candidate.imageSrcMobile : candidate.imageSrc
          const img = new window.Image()
          img.onload = () => !cancelled && openLater()
          img.src = src
        } else {
          openLater()
        }
      } catch {
        /* noop */
      }
    }

    resolve()

    return () => {
      cancelled = true
      if (timer) clearTimeout(timer)
    }
  }, [pathname, keyword, onboardingReady])

  const close = (reason: 'dismiss' | 'click' = 'dismiss') => {
    if (!popup) return
    if (reason === 'dismiss') trackEvent(popup.bannerId, 'dismiss')
    setOpen(false)
    markShown(popup)
  }

  useEffect(() => {
    if (!open || !popup) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close()
    }
    trackEvent(popup.bannerId, 'view')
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

  if (!open || !popup) return null

  const c = popup
  const imageMode = c.mode === 'IMAGE' && !!c.imageSrc
  const resolvedHref = (() => {
    if (typeof navigator === 'undefined') return c.href
    const ua = navigator.userAgent
    if (c.hrefAndroid && /android/i.test(ua)) return c.hrefAndroid
    if (c.hrefIos && /iPhone|iPad|iPod/i.test(ua)) return c.hrefIos
    return c.href
  })()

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
          aria-label={imageMode ? `Publicidad de ${c.brand ?? ''}` : `${c.brand ?? ''} ${c.kicker ?? ''} ${c.bigValue ?? ''}`}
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
                href={resolvedHref}
                target="_blank"
                rel="noopener noreferrer sponsored"
                onClick={onCtaClick}
                className="block overflow-hidden rounded-2xl shadow-2xl focus:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
              >
                <picture>
                  {c.imageSrcMobile && <source media={MOBILE_QUERY} srcSet={c.imageSrcMobile} />}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={c.imageSrc ?? ''} alt={c.imageAlt ?? ''} className="block h-auto w-full" />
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
                    href={resolvedHref}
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
