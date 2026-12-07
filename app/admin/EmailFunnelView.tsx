'use client'

import React, { useEffect, useState } from 'react'
import { Mail, RefreshCw, MailOpen, MousePointerClick, AlertTriangle, UserCheck } from 'lucide-react'

type CampaignRow = {
  campaign: string
  sent: number
  delivered: number
  opened: number
  clicked: number
  bounced: number
  complained: number
  completedProfile: number
}
type Data = { days: number; campaigns: CampaignRow[]; totals: CampaignRow extends infer T ? Omit<T, 'campaign'> : never }

function pct(n: number, total: number) {
  if (!total) return '—'
  return `${Math.round((n / total) * 100)}%`
}

export default function EmailFunnelView() {
  const [data, setData] = useState<Data | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [days, setDays] = useState(30)

  async function load() {
    setLoading(true)
    setError('')
    try {
      const res = await fetch(`/api/admin/analytics/email-funnel?days=${days}`)
      if (!res.ok) throw new Error('Error al cargar el funnel')
      setData(await res.json())
    } catch (e: any) {
      setError(e.message || 'Error al cargar el funnel')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { load() }, [days])

  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-5">
      <div className="flex items-center justify-between mb-1">
        <div>
          <h2 className="text-lg font-black text-slate-800 flex items-center gap-2">
            <Mail size={18} /> Funnel de emails
          </h2>
          <p className="text-xs text-slate-400">
            Enviado → entregado → abierto → clickeado → perfil completado, por campaña.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <select
            value={days}
            onChange={e => setDays(Number(e.target.value))}
            className="text-sm font-bold border border-slate-200 rounded-xl px-3 py-2 text-slate-600"
          >
            <option value={7}>Últimos 7 días</option>
            <option value={30}>Últimos 30 días</option>
            <option value={90}>Últimos 90 días</option>
            <option value={180}>Últimos 180 días</option>
          </select>
          <button onClick={load} className="p-2 rounded-xl border border-slate-200 text-slate-500 hover:text-slate-800">
            <RefreshCw size={16} />
          </button>
        </div>
      </div>

      {loading && !data && <p className="text-sm text-slate-400 py-8 text-center">Cargando...</p>}
      {error && <p className="text-sm text-red-500 py-8 text-center">{error}</p>}

      {data && data.campaigns.length === 0 && (
        <p className="text-sm text-slate-300 text-center py-8">Sin envíos registrados en el período</p>
      )}

      {data && data.campaigns.length > 0 && (
        <div className="mt-4 space-y-3">
          {data.campaigns.map(c => (
            <div key={c.campaign} className="border border-slate-100 rounded-xl p-3">
              <p className="text-sm font-black text-slate-700 mb-2">{c.campaign}</p>
              <div className="grid grid-cols-3 md:grid-cols-6 gap-2 text-xs">
                <div>
                  <p className="text-slate-400">Enviados</p>
                  <p className="font-black text-slate-700">{c.sent}</p>
                </div>
                <div>
                  <p className="text-slate-400">Entregados</p>
                  <p className="font-black text-slate-700">{c.delivered} <span className="text-slate-400 font-normal">({pct(c.delivered, c.sent)})</span></p>
                </div>
                <div>
                  <p className="text-slate-400 flex items-center gap-1"><MailOpen size={11} /> Abiertos</p>
                  <p className="font-black text-slate-700">{c.opened} <span className="text-slate-400 font-normal">({pct(c.opened, c.sent)})</span></p>
                </div>
                <div>
                  <p className="text-slate-400 flex items-center gap-1"><MousePointerClick size={11} /> Clicks</p>
                  <p className="font-black text-slate-700">{c.clicked} <span className="text-slate-400 font-normal">({pct(c.clicked, c.sent)})</span></p>
                </div>
                <div>
                  <p className="text-slate-400 flex items-center gap-1"><AlertTriangle size={11} /> Rebotes</p>
                  <p className="font-black text-slate-700">{c.bounced + c.complained}</p>
                </div>
                <div>
                  <p className="text-slate-400 flex items-center gap-1"><UserCheck size={11} /> Perfil</p>
                  <p className="font-black text-slate-700">{c.completedProfile} <span className="text-slate-400 font-normal">({pct(c.completedProfile, c.sent)})</span></p>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
