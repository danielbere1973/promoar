'use client'

import { useEffect } from 'react'

// Dispara un conteo fire-and-forget de visitas a esta ficha de promo o de
// comercio, agregado por categoría y/o por comercio (ver
// app/api/track/category-view). Usado para estimar alcance antes de armar
// popups segmentados por rubro o por comercio puntual.
export default function ViewTracker({ categorySlug, commerceSlug }: { categorySlug?: string; commerceSlug?: string }) {
  useEffect(() => {
    if (!categorySlug && !commerceSlug) return
    fetch('/api/track/category-view', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ categorySlug, commerceSlug }),
      keepalive: true,
    }).catch(() => {})
  }, [categorySlug, commerceSlug])

  return null
}
