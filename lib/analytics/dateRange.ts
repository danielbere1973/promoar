export type DateRangeResult = {
  since: Date
  until: Date
  prevSince: Date
  prevUntil: Date
  days: number
}

// Único punto de cálculo de rango de fechas para los paneles de Stats sobre
// UserEvent — 'yesterday'/'today' son días calendario exactos (hora local del
// servidor), los presets de 'preset' son ventanas deslizantes hasta "ahora"
// (igual que 'days'), y 'range' es un from/to explícito e inclusivo.
const PRESET_DAYS: Record<string, number> = {
  today: 0, // caso especial, manejado aparte
  yesterday: 1, // caso especial, manejado aparte
  week: 7,
  month: 30,
  '2months': 60,
  '3months': 90,
  '6months': 180,
  year: 365,
}

export function parseDateRange(params: URLSearchParams): DateRangeResult | { error: string } {
  const mode = params.get('mode') // 'days' (default) | 'preset' | 'yesterday' | 'today' | 'range'
  const preset = params.get('preset')

  if (mode === 'today' || preset === 'today') {
    const now = new Date()
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate())
    const since = todayStart
    const until = new Date(todayStart.getTime() + 24 * 60 * 60 * 1000)
    const prevSince = new Date(since.getTime() - 24 * 60 * 60 * 1000)
    return { since, until, prevSince, prevUntil: since, days: 1 }
  }

  if (mode === 'yesterday' || preset === 'yesterday') {
    const now = new Date()
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate())
    const since = new Date(todayStart.getTime() - 24 * 60 * 60 * 1000)
    const until = todayStart
    const prevSince = new Date(since.getTime() - 24 * 60 * 60 * 1000)
    return { since, until, prevSince, prevUntil: since, days: 1 }
  }

  if (mode === 'range') {
    const fromStr = params.get('from')
    const toStr = params.get('to')
    if (!fromStr || !toStr) return { error: 'from/to requeridos para mode=range' }
    const since = new Date(`${fromStr}T00:00:00`)
    const until = new Date(new Date(`${toStr}T00:00:00`).getTime() + 24 * 60 * 60 * 1000)
    if (isNaN(since.getTime()) || isNaN(until.getTime()) || until <= since) {
      return { error: 'Rango de fechas inválido' }
    }
    const spanMs = until.getTime() - since.getTime()
    const prevSince = new Date(since.getTime() - spanMs)
    const days = Math.round(spanMs / (24 * 60 * 60 * 1000))
    return { since, until, prevSince, prevUntil: since, days }
  }

  if (mode === 'preset' && preset && preset in PRESET_DAYS) {
    const days = PRESET_DAYS[preset]
    const now = new Date()
    const until = now
    const since = new Date(now.getTime() - days * 24 * 60 * 60 * 1000)
    const prevSince = new Date(since.getTime() - days * 24 * 60 * 60 * 1000)
    return { since, until, prevSince, prevUntil: since, days }
  }

  const days = Math.min(365, Math.max(1, Number(params.get('days') ?? 14)))
  const now = new Date()
  const until = now
  const since = new Date(now.getTime() - days * 24 * 60 * 60 * 1000)
  const prevSince = new Date(since.getTime() - days * 24 * 60 * 60 * 1000)
  return { since, until, prevSince, prevUntil: since, days }
}
