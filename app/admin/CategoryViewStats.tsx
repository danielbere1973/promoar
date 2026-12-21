'use client'

import { useEffect, useState } from 'react'
import { BarChart3, X, Trophy } from 'lucide-react'

type CategoryStat = { id: string; name: string; slug: string; total: number; today: number }

type DrillDownPromo = {
  promoId: string
  promoSlug: string
  title: string
  commerceId: string
  commerceName: string
  commerceSlug: string
  views: number
}

type DrillDownCommerce = {
  commerceId: string
  commerceName: string
  commerceSlug: string
  views: number
  rank: number
  totalCommerces: number
}

type SortMode = 'name' | 'total' | 'today'

type PeriodSelection =
  | { mode: 'days'; days: number }
  | { mode: 'preset'; preset: string }
  | { mode: 'range'; from: string; to: string }

const PRESETS: { value: string; label: string }[] = [
  { value: 'today', label: 'Hoy' },
  { value: 'yesterday', label: 'Ayer' },
  { value: 'week', label: 'Esta semana' },
  { value: 'month', label: 'Último mes' },
  { value: '2months', label: 'Últimos 2 meses' },
  { value: '3months', label: 'Últimos 3 meses' },
  { value: '6months', label: 'Últimos 6 meses' },
  { value: 'year', label: 'Último año' },
]

function todayStr() {
  return new Date().toISOString().slice(0, 10)
}

function buildParams(period: PeriodSelection) {
  const params = new URLSearchParams()
  if (period.mode === 'days') params.set('days', String(period.days))
  else if (period.mode === 'preset') { params.set('mode', 'preset'); params.set('preset', period.preset) }
  else { params.set('mode', 'range'); params.set('from', period.from); params.set('to', period.to) }
  return params
}

export default function CategoryViewStats() {
  const [period, setPeriod] = useState<PeriodSelection>({ mode: 'days', days: 30 })
  const [rangeFrom, setRangeFrom] = useState(todayStr())
  const [rangeTo, setRangeTo] = useState(todayStr())
  const [showRangePicker, setShowRangePicker] = useState(false)
  const [sortMode, setSortMode] = useState<SortMode>('total')
  const [stats, setStats] = useState<CategoryStat[]>([])
  const [loading, setLoading] = useState(true)
  const [openCategory, setOpenCategory] = useState<CategoryStat | null>(null)

  useEffect(() => {
    setLoading(true)
    fetch(`/api/admin/analytics/category-stats?${buildParams(period)}`)
      .then(r => r.json())
      .then(d => setStats(d.categories ?? []))
      .catch(() => setStats([]))
      .finally(() => setLoading(false))
  }, [period])

  function applyRange() {
    if (!rangeFrom || !rangeTo || rangeFrom > rangeTo) return
    setPeriod({ mode: 'range', from: rangeFrom, to: rangeTo })
    setShowRangePicker(false)
  }

  const sorted = [...stats].sort((a, b) => {
    if (sortMode === 'name') return a.name.localeCompare(b.name, 'es')
    if (sortMode === 'today') return b.today - a.today
    return b.total - a.total
  })

  return (
    <div className="mb-6 bg-white border border-gray-100 rounded-2xl p-4 sm:p-6 shadow-sm">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-4">
        <h3 className="text-sm font-black text-indigo-900/60 uppercase tracking-widest flex items-center gap-2">
          <BarChart3 size={16} />
          Vistas de promos por categoría
        </h3>

        <div className="flex flex-col items-end gap-2">
          <div className="flex gap-2 flex-wrap justify-end items-center">
            <select
              value={sortMode}
              onChange={e => setSortMode(e.target.value as SortMode)}
              className="text-xs font-bold bg-slate-50 border border-slate-200 rounded-xl px-3 py-2"
            >
              <option value="total">Ordenar: acumulado</option>
              <option value="today">Ordenar: hoy</option>
              <option value="name">Ordenar: categoría (A-Z)</option>
            </select>
            {PRESETS.map(p => (
              <button
                key={p.value}
                onClick={() => { setPeriod({ mode: 'preset', preset: p.value }); setShowRangePicker(false) }}
                className={`px-3 py-2 rounded-xl text-xs font-black transition-colors ${
                  period.mode === 'preset' && period.preset === p.value ? 'bg-indigo-600 text-white' : 'bg-slate-50 text-slate-500 hover:bg-slate-100'
                }`}
              >
                {p.label}
              </button>
            ))}
            <button
              onClick={() => setShowRangePicker(v => !v)}
              className={`px-3 py-2 rounded-xl text-xs font-black transition-colors ${
                period.mode === 'range' || showRangePicker ? 'bg-indigo-600 text-white' : 'bg-slate-50 text-slate-500 hover:bg-slate-100'
              }`}
            >
              Rango
            </button>
          </div>
          {showRangePicker && (
            <div className="flex items-center gap-2 bg-slate-50 rounded-xl px-3 py-2">
              <input
                type="date"
                value={rangeFrom}
                max={rangeTo}
                onChange={e => setRangeFrom(e.target.value)}
                className="text-xs font-bold bg-white border border-slate-200 rounded-lg px-2 py-1"
              />
              <span className="text-xs text-slate-400">a</span>
              <input
                type="date"
                value={rangeTo}
                min={rangeFrom}
                max={todayStr()}
                onChange={e => setRangeTo(e.target.value)}
                className="text-xs font-bold bg-white border border-slate-200 rounded-lg px-2 py-1"
              />
              <button
                onClick={applyRange}
                className="text-xs font-black bg-indigo-600 text-white rounded-lg px-3 py-1 hover:bg-indigo-700"
              >
                Aplicar
              </button>
            </div>
          )}
        </div>
      </div>

      {loading ? (
        <p className="text-sm text-gray-400">Cargando...</p>
      ) : sorted.length === 0 ? (
        <p className="text-sm text-gray-400">Sin vistas registradas en este período.</p>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
          {sorted.map(c => (
            <button
              key={c.slug}
              onClick={() => setOpenCategory(c)}
              className="text-left bg-gray-50 p-4 rounded-xl border border-gray-100 flex flex-col justify-between hover:border-indigo-300 hover:bg-indigo-50/40 transition-colors"
            >
              <p className="text-xs font-bold text-gray-600 mb-2">{c.name}</p>
              <div className="flex justify-between items-end">
                <div>
                  <p className="text-xl font-black text-indigo-600 leading-none">{c.total}</p>
                  <p className="text-[10px] text-gray-400 mt-1 uppercase">Acumulado</p>
                </div>
                <div className="text-right">
                  <p className="text-base font-bold text-emerald-600 leading-none">+{c.today}</p>
                  <p className="text-[10px] text-gray-400 mt-1 uppercase">Hoy</p>
                </div>
              </div>
            </button>
          ))}
        </div>
      )}

      {openCategory && (
        <CategoryDrillDownModal
          category={openCategory}
          period={period}
          onClose={() => setOpenCategory(null)}
        />
      )}
    </div>
  )
}

function CategoryDrillDownModal({ category, period, onClose }: {
  category: CategoryStat
  period: PeriodSelection
  onClose: () => void
}) {
  const [promos, setPromos] = useState<DrillDownPromo[]>([])
  const [ranking, setRanking] = useState<DrillDownCommerce[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    setLoading(true)
    fetch(`/api/admin/analytics/category-stats/${category.id}?${buildParams(period)}`)
      .then(r => r.json())
      .then(d => { setPromos(d.promos ?? []); setRanking(d.commerceRanking ?? []) })
      .catch(() => { setPromos([]); setRanking([]) })
      .finally(() => setLoading(false))
  }, [category.id, period])

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={onClose}>
      <div
        className="bg-white rounded-2xl shadow-xl max-w-2xl w-full max-h-[85vh] overflow-y-auto p-6"
        onClick={e => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-4">
          <h4 className="text-base font-black text-slate-900">{category.name} — promos más vistas</h4>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-700">
            <X size={20} />
          </button>
        </div>

        {loading ? (
          <p className="text-sm text-gray-400">Cargando...</p>
        ) : (
          <>
            <div className="space-y-2 mb-6">
              {promos.length === 0 ? (
                <p className="text-xs text-slate-400">Sin vistas en este período.</p>
              ) : (
                promos.map((p, idx) => (
                  <a
                    key={p.promoId}
                    href={`/promos/${p.promoSlug}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center justify-between gap-2 p-3 bg-slate-50 rounded-xl hover:bg-slate-100 transition-colors"
                  >
                    <div className="min-w-0 flex items-center gap-2">
                      <span className="text-[10px] font-black text-slate-300 w-5 shrink-0">#{idx + 1}</span>
                      <div className="min-w-0">
                        <p className="text-[11px] font-bold text-slate-700 truncate">{p.title}</p>
                        <p className="text-[10px] text-slate-400 truncate">{p.commerceName}</p>
                      </div>
                    </div>
                    <span className="text-xs font-black text-indigo-600 shrink-0">{p.views}</span>
                  </a>
                ))
              )}
            </div>

            <div className="border-t border-slate-100 pt-4">
              <p className="text-xs font-black text-slate-700 mb-3 flex items-center gap-1.5">
                <Trophy size={14} className="text-amber-500" />
                Ranking de comercios en {category.name} (métrica B2B)
              </p>
              {ranking.length === 0 ? (
                <p className="text-xs text-slate-400">Sin datos.</p>
              ) : (
                <div className="space-y-1.5">
                  {ranking.slice(0, 10).map(r => (
                    <div key={r.commerceId} className="flex items-center justify-between text-xs px-3 py-2 rounded-lg bg-slate-50">
                      <span className="font-bold text-slate-600">
                        #{r.rank} de {r.totalCommerces} — {r.commerceName}
                      </span>
                      <span className="font-black text-indigo-600">{r.views} vistas</span>
                    </div>
                  ))}
                </div>
              )}
              <p className="text-[10px] text-slate-300 mt-2">
                Esta posición es la base para mostrarle a un comercio su ranking competitivo dentro de su rubro (producto B2B futuro).
              </p>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
