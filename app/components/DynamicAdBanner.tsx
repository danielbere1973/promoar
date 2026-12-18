'use client'

import { useState, useEffect, useRef, useCallback } from 'react'
import Image from 'next/image'
import AdPromoModal from './AdPromoModal'

type Banner = {
  id: string
  href: string
  entityName: string | null
  imageSrc: string
  imageSrcMobile: string | null
  imageAlt: string | null
}

const DESKTOP_GROUP_SIZE = 3
const AUTOPLAY_MS = 5000

function trackClick(banner: Banner) {
  fetch('/api/track/click', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ bannerId: banner.id }),
  }).catch(() => {})
}

function RenderBanner({ banner, mobile, priority }: { banner: Banner; mobile: boolean; priority: boolean }) {
  const src = (mobile && banner.imageSrcMobile) ? banner.imageSrcMobile : banner.imageSrc
  return (
    <Image
      src={src}
      alt={banner.imageAlt || banner.entityName || 'Banner publicitario'}
      fill
      className="object-cover sm:object-contain bg-gray-100"
      sizes="(min-width: 1024px) 340px, 100vw"
      priority={priority}
    />
  )
}

function SponsorCard({ banner, priority, onClick }: { banner: Banner; priority: boolean; onClick: (e: React.MouseEvent) => void }) {
  return (
    <a
      href={banner.href}
      target={banner.href.startsWith('/') ? undefined : '_blank'}
      rel={banner.href.startsWith('/') ? undefined : 'noopener noreferrer sponsored'}
      onClick={onClick}
      className="relative flex-1 min-w-0 h-full rounded-2xl overflow-hidden group shadow-sm hover:shadow-md transition-shadow cursor-pointer block"
    >
      <RenderBanner banner={banner} mobile={false} priority={priority} />
      <div className="absolute inset-0 bg-black/0 group-hover:bg-black/5 transition-colors" />
    </a>
  )
}

export function DynamicAdBanner() {
  const [banners, setBanners] = useState<Banner[]>([])
  const [groupIdx, setGroupIdx] = useState(0)
  const [mobileIdx, setMobileIdx] = useState(0)
  const [paused, setPaused] = useState(false)
  const [modalConfig, setModalConfig] = useState<{ entityType: 'bancos' | 'comercios' | null, entitySlug: string | null, entityName: string | null }>({ entityType: null, entitySlug: null, entityName: null })
  const touchStartX = useRef<number | null>(null)

  useEffect(() => {
    fetch('/api/banners/active')
      .then(r => r.ok ? r.json() : { banners: [] })
      .then(d => setBanners(d.banners ?? []))
      .catch(() => {})
  }, [])

  const desktopGroups = Array.from({ length: Math.ceil(banners.length / DESKTOP_GROUP_SIZE) }, (_, g) =>
    banners.slice(g * DESKTOP_GROUP_SIZE, g * DESKTOP_GROUP_SIZE + DESKTOP_GROUP_SIZE)
  )

  const handleBannerClick = (e: React.MouseEvent, banner: Banner) => {
    trackClick(banner)
    if (banner.href.startsWith('/bancos/') || banner.href.startsWith('/comercios/')) {
      e.preventDefault()
      const parts = banner.href.split('/')
      if (parts.length >= 3) {
        setModalConfig({
          entityType: parts[1] as 'bancos' | 'comercios',
          entitySlug: parts[2],
          entityName: banner.entityName,
        })
      }
    }
  }

  const goToMobile = useCallback((i: number) => {
    if (banners.length === 0) return
    setMobileIdx(((i % banners.length) + banners.length) % banners.length)
  }, [banners.length])

  useEffect(() => {
    if (paused || banners.length === 0) return
    const t = setInterval(() => {
      setGroupIdx(g => (g + 1) % Math.max(desktopGroups.length, 1))
      setMobileIdx(i => (i + 1) % banners.length)
    }, AUTOPLAY_MS)
    return () => clearInterval(t)
  }, [paused, banners.length, desktopGroups.length])

  const onTouchStart = (e: React.TouchEvent) => {
    touchStartX.current = e.touches[0].clientX
  }
  const onTouchEnd = (e: React.TouchEvent) => {
    if (touchStartX.current === null) return
    const delta = e.changedTouches[0].clientX - touchStartX.current
    if (Math.abs(delta) > 40) {
      delta < 0 ? goToMobile(mobileIdx + 1) : goToMobile(mobileIdx - 1)
    }
    touchStartX.current = null
  }

  if (banners.length === 0) return null

  return (
    <div
      className="relative mb-6"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      {/* ── MOBILE: 1 banner a la vez ── */}
      <div
        className="relative sm:hidden h-[130px] rounded-2xl overflow-hidden bg-gray-100 shadow-inner"
        onTouchStart={onTouchStart}
        onTouchEnd={onTouchEnd}
      >
        {banners.map((banner, i) => (
          <a
            key={banner.id}
            href={banner.href}
            target={banner.href.startsWith('/') ? undefined : '_blank'}
            rel={banner.href.startsWith('/') ? undefined : 'noopener noreferrer sponsored'}
            onClick={(e) => handleBannerClick(e, banner)}
            className={`absolute inset-0 transition-all duration-700 ease-out transform ${
              i === mobileIdx ? 'opacity-100 translate-x-0 z-10' : 'opacity-0 translate-x-8 pointer-events-none'
            }`}
            aria-hidden={i !== mobileIdx}
            tabIndex={i === mobileIdx ? 0 : -1}
          >
            <RenderBanner banner={banner} mobile priority={i === 0} />
          </a>
        ))}
        <div className="absolute bottom-2 left-0 right-0 flex justify-center gap-1.5 z-20">
          {banners.map((banner, i) => (
            <button
              key={banner.id}
              type="button"
              aria-label={`Ver anuncio ${i + 1}`}
              onClick={() => goToMobile(i)}
              className="h-1.5 rounded-full transition-all duration-300"
              style={{
                width: i === mobileIdx ? 16 : 6,
                background: i === mobileIdx ? '#fff' : 'rgba(255,255,255,0.4)',
                boxShadow: '0 0 4px rgba(0,0,0,0.3)',
              }}
            />
          ))}
        </div>
      </div>

      {/* ── DESKTOP: fila de 3, rotando entre tandas ── */}
      <div className="hidden sm:block relative h-[140px]">
        {desktopGroups.map((group, g) => (
          <div
            key={g}
            className={`absolute inset-0 flex gap-4 transition-all duration-700 ease-out transform ${
              g === groupIdx ? 'opacity-100 translate-y-0 z-10' : 'opacity-0 -translate-y-4 pointer-events-none'
            }`}
            aria-hidden={g !== groupIdx}
          >
            {group.map((banner) => (
              <SponsorCard
                key={banner.id}
                banner={banner}
                priority={g === 0}
                onClick={(e) => handleBannerClick(e, banner)}
              />
            ))}
          </div>
        ))}
      </div>
      {desktopGroups.length > 1 && (
        <div className="hidden sm:flex justify-center gap-2 mt-3">
          {desktopGroups.map((_, g) => (
            <button
              key={g}
              type="button"
              aria-label={`Ver tanda de anuncios ${g + 1}`}
              onClick={() => setGroupIdx(g)}
              className="h-1.5 rounded-full transition-all duration-300"
              style={{
                width: g === groupIdx ? 24 : 8,
                background: g === groupIdx ? '#64748b' : '#cbd5e1',
              }}
            />
          ))}
        </div>
      )}

      <AdPromoModal
        isOpen={modalConfig.entityType !== null}
        onClose={() => setModalConfig({ entityType: null, entitySlug: null, entityName: null })}
        entityType={modalConfig.entityType as 'bancos' | 'comercios' | null}
        entitySlug={modalConfig.entitySlug}
        entityName={modalConfig.entityName}
      />
    </div>
  )
}
