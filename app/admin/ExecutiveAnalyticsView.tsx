'use client'

import React, { useEffect, useState } from 'react'
import { Eye, Building2, Sparkles, TrendingUp, TrendingDown, Minus } from 'lucide-react'

type Kpi = { value: number; changePct: number | null }

type OverviewData = {
  days: number
  kpis: {
    promoViews: Kpi
    commerceDetailViews: Kpi
    conversions: Kpi
  }
  series: { date: string; promoViews: number; commerceViews: number; conversions: number }[]
  topPromos: { promoId: string; title: string; slug: string; commerceName: string; commerceSlug: string; logoUrl: string | null; views: number }[]
  topCommerces: { commerceName: string; slug: string | null; logoUrl: string | null; views: number }[]
}

const PERIODS = [
  { value: 1, label: '1 día' },
  { value: 7, label: '7 días' },
  { value: 14, label: '14 días' },
  { value: 30, label: '30 días' },
  { value: 90, label: '90 días' },
]

type PeriodSelection =
  | { mode: 'days'; days: number }
  | { mode: 'yesterday' }
  | { mode: 'range'; from: string; to: string }

function todayStr() {
  return new Date().toISOString().slice(0, 10)
}

export default function ExecutiveAnalyticsView() {
  const [period, setPeriod] = useState<PeriodSelection>({ mode: 'days', days: 14 })
  const [rangeFrom, setRangeFrom] = useState(todayStr())
  const [rangeTo, setRangeTo] = useState(todayStr())
  const [showRangePicker, setShowRangePicker] = useState(false)
  const [data, setData] = useState<OverviewData | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const params = new URLSearchParams()
    if (period.mode === 'days') params.set('days', String(period.days))
    else if (period.mode === 'yesterday') params.set('mode', 'yesterday')
    else {
      params.set('mode', 'range')
      params.set('from', period.from)
      params.set('to', period.to)
    }
    setLoading(true)
    fetch(`/api/admin/analytics/overview?${params.toString()}`)
      .then(r => r.json())
      .then(setData)
      .catch(() => setData(null))
      .finally(() => setLoading(false))
  }, [period])

  function applyRange() {
    if (!rangeFrom || !rangeTo || rangeFrom > rangeTo) return
    setPeriod({ mode: 'range', from: rangeFrom, to: rangeTo })
    setShowRangePicker(false)
  }

  return (
    <div className="bg-white rounded-[2.5rem] shadow-sm border border-slate-100 p-8 space-y-8">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-black text-slate-900 flex items-center gap-2">
            <Sparkles className="text-indigo-600" size={24} />
            Interés real de usuarios
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            Vistas reales de fichas de promo/comercio (Google, buscador) + conversiones — reemplaza los
            contadores viejos de "Clicks externos" y comercios, que medían casi nada.
          </p>
        </div>
        <div className="flex flex-col items-end gap-2">
          <div className="flex gap-2 flex-wrap justify-end">
            <button
              onClick={() => { setPeriod({ mode: 'yesterday' }); setShowRangePicker(false) }}
              className={`px-4 py-2 rounded-xl text-xs font-black transition-colors ${
                period.mode === 'yesterday' ? 'bg-indigo-600 text-white' : 'bg-slate-50 text-slate-500 hover:bg-slate-100'
              }`}
            >
              Ayer
            </button>
            {PERIODS.map(p => (
              <button
                key={p.value}
                onClick={() => { setPeriod({ mode: 'days', days: p.value }); setShowRangePicker(false) }}
                className={`px-4 py-2 rounded-xl text-xs font-black transition-colors ${
                  period.mode === 'days' && period.days === p.value ? 'bg-indigo-600 text-white' : 'bg-slate-50 text-slate-500 hover:bg-slate-100'
                }`}
              >
                {p.label}
              </button>
            ))}
            <button
              onClick={() => setShowRangePicker(v => !v)}
              className={`px-4 py-2 rounded-xl text-xs font-black transition-colors ${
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
        <div className="flex flex-col items-center justify-center py-16 space-y-4">
          <div className="w-10 h-10 border-4 border-indigo-100 border-t-indigo-600 rounded-full animate-spin" />
          <p className="text-slate-500 font-medium animate-pulse">Calculando...</p>
        </div>
      ) : !data ? (
        <p className="text-center py-10 text-slate-400 font-medium">No se pudieron cargar los datos.</p>
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <KpiCard
              icon={Eye}
              color="blue"
              title="Vistas de promo"
              subtitle="/promos/[slug] — entrada por SEO"
              kpi={data.kpis.promoViews}
            />
            <KpiCard
              icon={Building2}
              color="emerald"
              title="Vistas de ficha de comercio"
              subtitle="/comercios/[slug]"
              kpi={data.kpis.commerceDetailViews}
            />
            <KpiCard
              icon={Sparkles}
              color="indigo"
              title="Conversiones"
              subtitle='Usuario marcó "la usé / la guardé"'
              kpi={data.kpis.conversions}
            />
          </div>

          <TrendChart series={data.series} />

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <TopList
              title="Promos más vistas"
              emptyLabel="Sin vistas en este período"
              items={data.topPromos.map(p => ({
                key: p.promoId,
                logoUrl: p.logoUrl,
                primary: p.commerceName,
                secondary: p.title,
                value: p.views,
                href: `/promos/${p.slug}`,
              }))}
            />
            <TopList
              title="Comercios más consultados"
              emptyLabel="Sin vistas en este período"
              items={data.topCommerces.map(c => ({
                key: c.commerceName,
                logoUrl: c.logoUrl,
                primary: c.commerceName,
                secondary: null,
                value: c.views,
                href: c.slug ? `/comercios/${c.slug}` : null,
              }))}
            />
          </div>
        </>
      )}
    </div>
  )
}

function KpiCard({ icon: Icon, color, title, subtitle, kpi }: {
  icon: React.ElementType
  color: 'blue' | 'emerald' | 'indigo'
  title: string
  subtitle: string
  kpi: Kpi
}) {
  const colors: Record<string, string> = {
    blue: 'bg-blue-50 text-blue-600',
    emerald: 'bg-emerald-50 text-emerald-600',
    indigo: 'bg-indigo-50 text-indigo-600',
  }

  const change = kpi.changePct
  const isUp = change !== null && change > 0
  const isDown = change !== null && change < 0

  return (
    <div className="border border-slate-100 rounded-2xl p-5">
      <div className="flex items-center gap-2 mb-3">
        <div className={`p-2 rounded-xl ${colors[color]}`}><Icon size={16} /></div>
        <div>
          <p className="text-xs font-black text-slate-700">{title}</p>
          <p className="text-[10px] text-slate-400">{subtitle}</p>
        </div>
      </div>
      <div className="flex items-end justify-between">
        <span className="text-3xl font-black text-slate-900">{kpi.value.toLocaleString('es-AR')}</span>
        {change === null ? (
          <span className="text-[10px] font-bold text-slate-300 flex items-center gap-1">
            <Minus size={12} /> sin base
          </span>
        ) : (
          <span className={`text-xs font-black flex items-center gap-1 ${isUp ? 'text-emerald-600' : isDown ? 'text-red-500' : 'text-slate-400'}`}>
            {isUp ? <TrendingUp size={14} /> : isDown ? <TrendingDown size={14} /> : <Minus size={14} />}
            {change > 0 ? '+' : ''}{change}%
          </span>
        )}
      </div>
      <p className="text-[10px] text-slate-300 mt-1">vs. período anterior equivalente</p>
    </div>
  )
}

function TrendChart({ series }: { series: OverviewData['series'] }) {
  if (series.length === 0) return null

  const width = 100
  const height = 28
  const maxVal = Math.max(1, ...series.flatMap(d => [d.promoViews, d.commerceViews, d.conversions]))

  const buildPath = (key: 'promoViews' | 'commerceViews' | 'conversions') =>
    series
      .map((d, i) => {
        const x = (i / Math.max(1, series.length - 1)) * width
        const y = height - (d[key] / maxVal) * height
        return `${i === 0 ? 'M' : 'L'}${x.toFixed(2)},${y.toFixed(2)}`
      })
      .join(' ')

  const formatDate = (iso: string) => {
    const d = new Date(iso + 'T00:00:00')
    return d.toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit' })
  }

  return (
    <div className="border border-slate-100 rounded-2xl p-5">
      <div className="flex items-center justify-between mb-4">
        <p className="text-xs font-black text-slate-700">Tendencia diaria</p>
        <div className="flex gap-4 text-[10px] font-bold">
          <span className="flex items-center gap-1.5 text-blue-600"><span className="w-2 h-2 rounded-full bg-blue-500" />Promos</span>
          <span className="flex items-center gap-1.5 text-emerald-600"><span className="w-2 h-2 rounded-full bg-emerald-500" />Comercios</span>
          <span className="flex items-center gap-1.5 text-indigo-600"><span className="w-2 h-2 rounded-full bg-indigo-500" />Conversiones</span>
        </div>
      </div>
      <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" className="w-full h-40">
        <path d={buildPath('promoViews')} fill="none" stroke="#2563eb" strokeWidth="0.6" vectorEffect="non-scaling-stroke" />
        <path d={buildPath('commerceViews')} fill="none" stroke="#059669" strokeWidth="0.6" vectorEffect="non-scaling-stroke" />
        <path d={buildPath('conversions')} fill="none" stroke="#4f46e5" strokeWidth="0.6" vectorEffect="non-scaling-stroke" />
      </svg>
      <div className="flex justify-between text-[9px] text-slate-300 font-bold mt-1">
        <span>{formatDate(series[0].date)}</span>
        <span>{formatDate(series[series.length - 1].date)}</span>
      </div>
    </div>
  )
}

function TopList({ title, emptyLabel, items }: {
  title: string
  emptyLabel: string
  items: { key: string; logoUrl: string | null; primary: string; secondary: string | null; value: number; href: string | null }[]
}) {
  return (
    <div className="border border-slate-100 rounded-2xl p-5">
      <p className="text-xs font-black text-slate-700 mb-3">{title}</p>
      {items.length === 0 ? (
        <p className="text-xs text-slate-400">{emptyLabel}</p>
      ) : (
        <div className="space-y-2">
          {items.map(item => {
            const Row = (
              <div className="flex items-center justify-between gap-2 p-3 bg-slate-50 rounded-xl hover:bg-slate-100 transition-colors">
                <div className="flex items-center gap-2 min-w-0">
                  {item.logoUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={item.logoUrl} alt="" className="w-7 h-7 rounded-lg object-contain bg-white shrink-0" />
                  ) : (
                    <div className="w-7 h-7 rounded-lg bg-slate-200 shrink-0" />
                  )}
                  <div className="min-w-0">
                    <p className="text-[11px] font-bold text-slate-700 truncate">{item.primary}</p>
                    {item.secondary && <p className="text-[10px] text-slate-400 truncate">{item.secondary}</p>}
                  </div>
                </div>
                <span className="text-xs font-black text-indigo-600 shrink-0">{item.value}</span>
              </div>
            )
            return item.href ? (
              <a key={item.key} href={item.href} target="_blank" rel="noopener noreferrer">{Row}</a>
            ) : (
              <div key={item.key}>{Row}</div>
            )
          })}
        </div>
      )}
    </div>
  )
}
