'use client'

import { useEffect } from 'react'

// Dispara un conteo fire-and-forget de visitas a esta ficha de promo,
// agregado por categoría (ver app/api/track/category-view). Usado para
// estimar alcance antes de armar popups segmentados por rubro.
export default function CategoryViewTracker({ categorySlug }: { categorySlug: string }) {
  useEffect(() => {
    fetch('/api/track/category-view', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ categorySlug }),
      keepalive: true,
    }).catch(() => {})
  }, [categorySlug])

  return null
}
