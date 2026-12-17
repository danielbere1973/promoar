'use client'

import { useEffect, useMemo, useState } from 'react'
import { BarChart3 } from 'lucide-react'

type Category = { id: string; name: string; slug: string }

export default function CategoryViewStats() {
  const [categories, setCategories] = useState<Category[]>([])
  const [config, setConfig] = useState<Record<string, string>>({})
  const [selected, setSelected] = useState<string[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    Promise.all([
      fetch('/api/categories').then(r => r.json()),
      fetch('/api/admin/site-config').then(r => r.json()),
    ]).then(([cats, cfg]) => {
      const list: Category[] = (Array.isArray(cats) ? cats : cats.categories ?? [])
        .map((c: any) => ({ id: c.id, name: c.name, slug: c.slug }))
      setCategories(list)
      setConfig(cfg)
    }).catch(() => {}).finally(() => setLoading(false))
  }, [])

  const today = new Date().toISOString().slice(0, 10)

  const categoriesWithData = useMemo(
    () => categories.filter(c => `category_view_${c.slug}_total` in config),
    [categories, config],
  )

  const toShow = selected.length > 0
    ? categoriesWithData.filter(c => selected.includes(c.slug))
    : categoriesWithData

  function toggle(slug: string) {
    setSelected(prev => prev.includes(slug) ? prev.filter(s => s !== slug) : [...prev, slug])
  }

  return (
    <div className="mb-6 bg-white border border-gray-100 rounded-2xl p-4 sm:p-6 shadow-sm">
      <h3 className="text-sm font-black text-indigo-900/60 uppercase tracking-widest mb-4 flex items-center gap-2">
        <BarChart3 size={16} />
        Vistas de promos por categoría
      </h3>

      {loading ? (
        <p className="text-sm text-gray-400">Cargando...</p>
      ) : categoriesWithData.length === 0 ? (
        <p className="text-sm text-gray-400">Sin datos todavía. El contador arranca desde que se visita una ficha de promo.</p>
      ) : (
        <>
          <div className="flex flex-wrap gap-2 mb-4">
            {categoriesWithData.map(c => {
              const active = selected.includes(c.slug)
              return (
                <button
                  key={c.slug}
                  onClick={() => toggle(c.slug)}
                  className={`px-3 py-1.5 text-xs font-bold rounded-full border transition-colors ${
                    active
                      ? 'bg-indigo-600 border-indigo-600 text-white'
                      : 'bg-gray-50 border-gray-200 text-gray-600 hover:border-indigo-300'
                  }`}
                >
                  {c.name}
                </button>
              )
            })}
            {selected.length > 0 && (
              <button
                onClick={() => setSelected([])}
                className="px-3 py-1.5 text-xs font-bold rounded-full border border-gray-200 text-gray-400 hover:text-gray-600"
              >
                Limpiar selección
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
            {toShow.map(c => {
              const total = parseInt(config[`category_view_${c.slug}_total`] ?? '0') || 0
              const todayCount = parseInt(config[`category_view_${c.slug}_${today}`] ?? '0') || 0
              return (
                <div key={c.slug} className="bg-gray-50 p-4 rounded-xl border border-gray-100 flex flex-col justify-between">
                  <p className="text-xs font-bold text-gray-600 mb-2">{c.name}</p>
                  <div className="flex justify-between items-end">
                    <div>
                      <p className="text-xl font-black text-indigo-600 leading-none">{total}</p>
                      <p className="text-[10px] text-gray-400 mt-1 uppercase">Total</p>
                    </div>
                    <div className="text-right">
                      <p className="text-base font-bold text-emerald-600 leading-none">+{todayCount}</p>
                      <p className="text-[10px] text-gray-400 mt-1 uppercase">Hoy</p>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        </>
      )}
    </div>
  )
}
