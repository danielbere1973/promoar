'use client'

import { useEffect, useState } from 'react'
import { Plus, X, Pencil, Trash2, MousePointer } from 'lucide-react'

type PopupMode = 'CARD' | 'IMAGE'
type PopupFrequency = 'ALWAYS' | 'SESSION' | 'COOLDOWN' | 'ONCE_EVER'
type PopupTargetType = 'NONE' | 'CATEGORY' | 'KEYWORD'

type Metrics = {
  viewsTotal: number
  clicksTotal: number
  dismissesTotal: number
  viewsToday: number
  clicksToday: number
  dismissesToday: number
  ctr: number
}

type Popup = {
  id: string
  name: string
  active: boolean
  priority: number
  startsAt: string | null
  endsAt: string | null
  paths: string[]
  frequency: PopupFrequency
  cooldownHours: number | null
  targetType: PopupTargetType
  categorySlugs: string[]
  keyword: string | null
  mode: PopupMode
  href: string
  hrefAndroid: string | null
  hrefIos: string | null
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
  metrics: Metrics
}

type FormState = {
  name: string
  active: boolean
  priority: string
  startsAt: string
  endsAt: string
  paths: string
  frequency: PopupFrequency
  cooldownHours: string
  targetType: PopupTargetType
  categorySlugs: string
  keyword: string
  mode: PopupMode
  href: string
  hrefAndroid: string
  hrefIos: string
  imageSrc: string
  imageSrcMobile: string
  imageAlt: string
  brand: string
  badge: string
  month: string
  year: string
  fromLabel: string
  toLabel: string
  kicker: string
  bigValue: string
  footerPill: string
  subline: string
  ctaLabel: string
  legal: string
}

function emptyForm(): FormState {
  return {
    name: '',
    active: true,
    priority: '0',
    startsAt: '',
    endsAt: '',
    paths: '/, /promos, /promos/explorar',
    frequency: 'COOLDOWN',
    cooldownHours: '24',
    targetType: 'NONE',
    categorySlugs: '',
    keyword: '',
    mode: 'CARD',
    href: '',
    hrefAndroid: '',
    hrefIos: '',
    imageSrc: '',
    imageSrcMobile: '',
    imageAlt: '',
    brand: '',
    badge: '',
    month: '',
    year: '',
    fromLabel: '',
    toLabel: '',
    kicker: '',
    bigValue: '',
    footerPill: '',
    subline: '',
    ctaLabel: '',
    legal: '',
  }
}

function popupToForm(p: Popup): FormState {
  return {
    name: p.name,
    active: p.active,
    priority: String(p.priority),
    startsAt: p.startsAt ? p.startsAt.slice(0, 16) : '',
    endsAt: p.endsAt ? p.endsAt.slice(0, 16) : '',
    paths: p.paths.join(', '),
    frequency: p.frequency,
    cooldownHours: p.cooldownHours != null ? String(p.cooldownHours) : '24',
    targetType: p.targetType,
    categorySlugs: p.categorySlugs.join(', '),
    keyword: p.keyword || '',
    mode: p.mode,
    href: p.href,
    hrefAndroid: p.hrefAndroid || '',
    hrefIos: p.hrefIos || '',
    imageSrc: p.imageSrc || '',
    imageSrcMobile: p.imageSrcMobile || '',
    imageAlt: p.imageAlt || '',
    brand: p.brand || '',
    badge: p.badge || '',
    month: p.month || '',
    year: p.year || '',
    fromLabel: p.fromLabel || '',
    toLabel: p.toLabel || '',
    kicker: p.kicker || '',
    bigValue: p.bigValue || '',
    footerPill: p.footerPill || '',
    subline: p.subline || '',
    ctaLabel: p.ctaLabel || '',
    legal: p.legal || '',
  }
}

function formToPayload(f: FormState) {
  return {
    name: f.name,
    active: f.active,
    priority: Number(f.priority) || 0,
    startsAt: f.startsAt || null,
    endsAt: f.endsAt || null,
    paths: f.paths.split(',').map((s) => s.trim()).filter(Boolean),
    frequency: f.frequency,
    cooldownHours: f.frequency === 'COOLDOWN' ? Number(f.cooldownHours) || 24 : null,
    targetType: f.targetType,
    categorySlugs: f.targetType === 'CATEGORY' ? f.categorySlugs.split(',').map((s) => s.trim()).filter(Boolean) : [],
    keyword: f.targetType === 'KEYWORD' ? f.keyword.trim() || null : null,
    mode: f.mode,
    href: f.href,
    hrefAndroid: f.hrefAndroid.trim() || null,
    hrefIos: f.hrefIos.trim() || null,
    imageSrc: f.mode === 'IMAGE' ? f.imageSrc || null : null,
    imageSrcMobile: f.mode === 'IMAGE' ? f.imageSrcMobile || null : null,
    imageAlt: f.mode === 'IMAGE' ? f.imageAlt || null : null,
    brand: f.mode === 'CARD' ? f.brand || null : null,
    badge: f.mode === 'CARD' ? f.badge || null : null,
    month: f.mode === 'CARD' ? f.month || null : null,
    year: f.mode === 'CARD' ? f.year || null : null,
    fromLabel: f.mode === 'CARD' ? f.fromLabel || null : null,
    toLabel: f.mode === 'CARD' ? f.toLabel || null : null,
    kicker: f.mode === 'CARD' ? f.kicker || null : null,
    bigValue: f.mode === 'CARD' ? f.bigValue || null : null,
    footerPill: f.mode === 'CARD' ? f.footerPill || null : null,
    subline: f.mode === 'CARD' ? f.subline || null : null,
    ctaLabel: f.mode === 'CARD' ? f.ctaLabel || null : null,
    legal: f.mode === 'CARD' ? f.legal || null : null,
  }
}

function statusLabel(p: Popup): { label: string; className: string } {
  const now = Date.now()
  if (!p.active) return { label: 'Pausado', className: 'bg-gray-100 text-gray-500' }
  if (p.startsAt && new Date(p.startsAt).getTime() > now) return { label: 'Programado', className: 'bg-amber-50 text-amber-700' }
  if (p.endsAt && new Date(p.endsAt).getTime() < now) return { label: 'Vencido', className: 'bg-red-50 text-red-600' }
  return { label: 'Activo', className: 'bg-emerald-50 text-emerald-700' }
}

function targetingLabel(p: Popup): string {
  if (p.targetType === 'CATEGORY') return `Categorías: ${p.categorySlugs.join(', ')}`
  if (p.targetType === 'KEYWORD') return `Keyword: ${p.keyword ?? ''}`
  return 'Fijo'
}

const FIELD_CLS = 'w-full border border-gray-200 rounded-xl px-3 py-2 text-sm outline-none focus:border-indigo-400'
const LABEL_CLS = 'block text-[11px] font-bold text-gray-500 uppercase tracking-wide mb-1'

export default function PopupsView() {
  const [popups, setPopups] = useState<Popup[]>([])
  const [loading, setLoading] = useState(true)
  const [modalOpen, setModalOpen] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [form, setForm] = useState<FormState>(emptyForm())
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [uploadingField, setUploadingField] = useState<'imageSrc' | 'imageSrcMobile' | null>(null)

  const uploadImage = async (field: 'imageSrc' | 'imageSrcMobile', file: File) => {
    setUploadingField(field)
    setError(null)
    try {
      const formData = new FormData()
      formData.append('file', file)
      const res = await fetch('/api/admin/popups/upload-image', { method: 'POST', body: formData })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? 'Error al subir la imagen')
      setForm((f) => ({ ...f, [field]: data.url }))
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Error al subir la imagen')
    } finally {
      setUploadingField(null)
    }
  }

  const load = async () => {
    setLoading(true)
    try {
      const res = await fetch('/api/admin/popups')
      if (res.ok) {
        const data = await res.json()
        setPopups(data.popups ?? [])
      }
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { load() }, [])

  const openCreate = () => {
    setEditingId(null)
    setForm(emptyForm())
    setError(null)
    setModalOpen(true)
  }

  const openEdit = (p: Popup) => {
    setEditingId(p.id)
    setForm(popupToForm(p))
    setError(null)
    setModalOpen(true)
  }

  const closeModal = () => setModalOpen(false)

  const save = async () => {
    if (!form.name.trim() || !form.href.trim()) {
      setError('Nombre y link (CTA) son obligatorios')
      return
    }
    setSaving(true)
    setError(null)
    try {
      const payload = formToPayload(form)
      const res = editingId
        ? await fetch(`/api/admin/popups/${editingId}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          })
        : await fetch('/api/admin/popups', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          })
      if (!res.ok) {
        const d = await res.json().catch(() => ({}))
        setError(d.error || 'Error al guardar')
        return
      }
      setModalOpen(false)
      await load()
    } finally {
      setSaving(false)
    }
  }

  const remove = async (id: string) => {
    if (!confirm('¿Borrar este popup? Esta acción no se puede deshacer.')) return
    await fetch(`/api/admin/popups/${id}`, { method: 'DELETE' })
    await load()
  }

  const toggleActive = async (p: Popup) => {
    await fetch(`/api/admin/popups/${p.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ active: !p.active }),
    })
    await load()
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-5">
        <h2 className="text-lg font-black text-gray-800 flex items-center gap-2">
          <MousePointer size={18} className="text-indigo-600" />
          Popups de campaña
        </h2>
        <button
          onClick={openCreate}
          className="inline-flex items-center gap-1.5 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold rounded-xl transition-colors"
        >
          <Plus size={16} /> Nuevo popup
        </button>
      </div>

      {loading ? (
        <p className="text-sm text-gray-400">Cargando...</p>
      ) : popups.length === 0 ? (
        <p className="text-sm text-gray-400">Todavía no hay popups creados.</p>
      ) : (
        <div className="space-y-3">
          {popups.map((p) => {
            const status = statusLabel(p)
            const pct = (a: number, b: number) => (b > 0 ? `${((a / b) * 100).toFixed(1)}%` : '—')
            return (
              <div key={p.id} className="bg-white border border-gray-100 rounded-2xl p-4 shadow-sm">
                <div className="flex items-start justify-between gap-3 flex-wrap">
                  <div>
                    <div className="flex items-center gap-2 mb-1 flex-wrap">
                      <p className="text-sm font-bold text-gray-800">{p.name}</p>
                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${status.className}`}>{status.label}</span>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">{targetingLabel(p)}</span>
                      <span className="text-[10px] text-gray-400">prioridad {p.priority}</span>
                    </div>
                    <p className="text-[11px] text-gray-400">
                      {p.paths.join(' · ')} — {p.frequency}
                      {p.frequency === 'COOLDOWN' && p.cooldownHours ? ` (${p.cooldownHours}h)` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => toggleActive(p)}
                      className={`text-[11px] font-bold px-3 py-1.5 rounded-lg transition-colors ${p.active ? 'bg-gray-100 text-gray-600 hover:bg-gray-200' : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'}`}
                    >
                      {p.active ? 'Pausar' : 'Activar'}
                    </button>
                    <button onClick={() => openEdit(p)} className="p-2 text-gray-400 hover:text-indigo-600 rounded-lg hover:bg-gray-50">
                      <Pencil size={15} />
                    </button>
                    <button onClick={() => remove(p.id)} className="p-2 text-gray-400 hover:text-red-600 rounded-lg hover:bg-gray-50">
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-3 pt-3 border-t border-gray-100">
                  <div>
                    <p className="text-lg font-black text-indigo-600 leading-none">{p.metrics.viewsTotal}</p>
                    <p className="text-[10px] text-gray-400 mt-1 uppercase">Vistas (+{p.metrics.viewsToday} hoy)</p>
                  </div>
                  <div>
                    <p className="text-lg font-black text-indigo-600 leading-none">{p.metrics.clicksTotal}</p>
                    <p className="text-[10px] text-gray-400 mt-1 uppercase">Clics (+{p.metrics.clicksToday} hoy)</p>
                  </div>
                  <div>
                    <p className="text-lg font-black text-emerald-600 leading-none">{pct(p.metrics.clicksTotal, p.metrics.viewsTotal)}</p>
                    <p className="text-[10px] text-gray-400 mt-1 uppercase">CTR</p>
                  </div>
                  <div>
                    <p className="text-lg font-black text-gray-700 leading-none">{p.metrics.dismissesTotal}</p>
                    <p className="text-[10px] text-gray-400 mt-1 uppercase">Cerraron (+{p.metrics.dismissesToday} hoy)</p>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={closeModal}>
          <div
            className="bg-white rounded-2xl shadow-2xl w-full max-w-4xl max-h-[90vh] overflow-y-auto p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-5">
              <h3 className="text-base font-black text-gray-800">{editingId ? 'Editar popup' : 'Nuevo popup'}</h3>
              <button onClick={closeModal} className="p-1.5 text-gray-400 hover:text-gray-600 rounded-lg hover:bg-gray-50">
                <X size={18} />
              </button>
            </div>

            {error && (
              <div className="mb-4 text-sm text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2">{error}</div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2">
                <label className={LABEL_CLS}>Nombre interno</label>
                <input className={FIELD_CLS} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Ej: Jumbo 100% dic 2026" />
              </div>

              <div>
                <label className={LABEL_CLS}>Prioridad</label>
                <input type="number" className={FIELD_CLS} value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })} />
              </div>
              <div className="flex items-end">
                <label className="flex items-center gap-2 text-sm font-semibold text-gray-700 pb-2">
                  <input type="checkbox" checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} />
                  Activo
                </label>
              </div>

              <div>
                <label className={LABEL_CLS}>Inicio de vigencia (opcional)</label>
                <input type="datetime-local" className={FIELD_CLS} value={form.startsAt} onChange={(e) => setForm({ ...form, startsAt: e.target.value })} />
              </div>
              <div>
                <label className={LABEL_CLS}>Fin de vigencia (opcional)</label>
                <input type="datetime-local" className={FIELD_CLS} value={form.endsAt} onChange={(e) => setForm({ ...form, endsAt: e.target.value })} />
              </div>

              <div className="sm:col-span-2">
                <label className={LABEL_CLS}>Rutas donde puede aparecer (separadas por coma)</label>
                <input className={FIELD_CLS} value={form.paths} onChange={(e) => setForm({ ...form, paths: e.target.value })} placeholder="/, /promos, /promos/explorar" />
              </div>

              <div>
                <label className={LABEL_CLS}>Frecuencia</label>
                <select className={FIELD_CLS} value={form.frequency} onChange={(e) => setForm({ ...form, frequency: e.target.value as PopupFrequency })}>
                  <option value="ALWAYS">Siempre</option>
                  <option value="SESSION">Una vez por sesión</option>
                  <option value="COOLDOWN">Cooldown (horas)</option>
                  <option value="ONCE_EVER">Una sola vez (para siempre)</option>
                </select>
              </div>
              {form.frequency === 'COOLDOWN' && (
                <div>
                  <label className={LABEL_CLS}>Horas de cooldown</label>
                  <input type="number" className={FIELD_CLS} value={form.cooldownHours} onChange={(e) => setForm({ ...form, cooldownHours: e.target.value })} />
                </div>
              )}

              <div>
                <label className={LABEL_CLS}>Targeting</label>
                <select className={FIELD_CLS} value={form.targetType} onChange={(e) => setForm({ ...form, targetType: e.target.value as PopupTargetType })}>
                  <option value="NONE">Fijo (siempre aparece)</option>
                  <option value="CATEGORY">Por categoría filtrada</option>
                  <option value="KEYWORD">Por palabra buscada</option>
                </select>
              </div>
              {form.targetType === 'CATEGORY' && (
                <div>
                  <label className={LABEL_CLS}>Slugs de categoría (separados por coma)</label>
                  <input className={FIELD_CLS} value={form.categorySlugs} onChange={(e) => setForm({ ...form, categorySlugs: e.target.value })} placeholder="supermercados, combustible" />
                </div>
              )}
              {form.targetType === 'KEYWORD' && (
                <div>
                  <label className={LABEL_CLS}>Palabra clave</label>
                  <input className={FIELD_CLS} value={form.keyword} onChange={(e) => setForm({ ...form, keyword: e.target.value })} placeholder="hamburguesas" />
                </div>
              )}

              <div className="sm:col-span-2">
                <label className={LABEL_CLS}>Link del CTA (externo, fallback genérico)</label>
                <input className={FIELD_CLS} value={form.href} onChange={(e) => setForm({ ...form, href: e.target.value })} placeholder="https://..." />
              </div>

              <div>
                <label className={LABEL_CLS}>Link Android (opcional, Play Store)</label>
                <input className={FIELD_CLS} value={form.hrefAndroid} onChange={(e) => setForm({ ...form, hrefAndroid: e.target.value })} placeholder="https://play.google.com/..." />
              </div>

              <div>
                <label className={LABEL_CLS}>Link iOS (opcional, App Store)</label>
                <input className={FIELD_CLS} value={form.hrefIos} onChange={(e) => setForm({ ...form, hrefIos: e.target.value })} placeholder="https://apps.apple.com/..." />
              </div>

              <div className="sm:col-span-2">
                <label className={LABEL_CLS}>Modo de contenido</label>
                <select className={FIELD_CLS} value={form.mode} onChange={(e) => setForm({ ...form, mode: e.target.value as PopupMode })}>
                  <option value="CARD">Tarjeta (texto)</option>
                  <option value="IMAGE">Imagen (creatividad del anunciante)</option>
                </select>
              </div>

              {form.mode === 'IMAGE' ? (
                <>
                  <div>
                    <label className={LABEL_CLS}>Imagen (desktop)</label>
                    <input className={FIELD_CLS} value={form.imageSrc} onChange={(e) => setForm({ ...form, imageSrc: e.target.value })} placeholder="https://.../banner.jpg" />
                    <div className="mt-1 flex items-center gap-2">
                      <label className="cursor-pointer text-[11px] font-semibold text-indigo-600 hover:text-indigo-700">
                        {uploadingField === 'imageSrc' ? 'Subiendo...' : 'Subir imagen'}
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          disabled={uploadingField === 'imageSrc'}
                          onChange={(e) => {
                            const file = e.target.files?.[0]
                            e.target.value = ''
                            if (file) uploadImage('imageSrc', file)
                          }}
                        />
                      </label>
                    </div>
                  </div>
                  <div>
                    <label className={LABEL_CLS}>Imagen (mobile, opcional)</label>
                    <input className={FIELD_CLS} value={form.imageSrcMobile} onChange={(e) => setForm({ ...form, imageSrcMobile: e.target.value })} />
                    <div className="mt-1 flex items-center gap-2">
                      <label className="cursor-pointer text-[11px] font-semibold text-indigo-600 hover:text-indigo-700">
                        {uploadingField === 'imageSrcMobile' ? 'Subiendo...' : 'Subir imagen'}
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          disabled={uploadingField === 'imageSrcMobile'}
                          onChange={(e) => {
                            const file = e.target.files?.[0]
                            e.target.value = ''
                            if (file) uploadImage('imageSrcMobile', file)
                          }}
                        />
                      </label>
                    </div>
                  </div>
                  <div className="sm:col-span-2">
                    <label className={LABEL_CLS}>Texto alternativo</label>
                    <input className={FIELD_CLS} value={form.imageAlt} onChange={(e) => setForm({ ...form, imageAlt: e.target.value })} />
                  </div>
                </>
              ) : (
                <>
                  <div>
                    <label className={LABEL_CLS}>Marca</label>
                    <input className={FIELD_CLS} value={form.brand} onChange={(e) => setForm({ ...form, brand: e.target.value })} placeholder="Jumbo" />
                  </div>
                  <div>
                    <label className={LABEL_CLS}>Badge</label>
                    <input className={FIELD_CLS} value={form.badge} onChange={(e) => setForm({ ...form, badge: e.target.value })} placeholder="Promo del finde" />
                  </div>
                  <div>
                    <label className={LABEL_CLS}>Mes</label>
                    <input className={FIELD_CLS} value={form.month} onChange={(e) => setForm({ ...form, month: e.target.value })} placeholder="Diciembre" />
                  </div>
                  <div>
                    <label className={LABEL_CLS}>Año</label>
                    <input className={FIELD_CLS} value={form.year} onChange={(e) => setForm({ ...form, year: e.target.value })} placeholder="2026" />
                  </div>
                  <div>
                    <label className={LABEL_CLS}>Desde (label)</label>
                    <input className={FIELD_CLS} value={form.fromLabel} onChange={(e) => setForm({ ...form, fromLabel: e.target.value })} placeholder="Viernes 04" />
                  </div>
                  <div>
                    <label className={LABEL_CLS}>Hasta (label)</label>
                    <input className={FIELD_CLS} value={form.toLabel} onChange={(e) => setForm({ ...form, toLabel: e.target.value })} placeholder="Domingo 06" />
                  </div>
                  <div>
                    <label className={LABEL_CLS}>Kicker</label>
                    <input className={FIELD_CLS} value={form.kicker} onChange={(e) => setForm({ ...form, kicker: e.target.value })} placeholder="te devuelve" />
                  </div>
                  <div>
                    <label className={LABEL_CLS}>Valor grande</label>
                    <input className={FIELD_CLS} value={form.bigValue} onChange={(e) => setForm({ ...form, bigValue: e.target.value })} placeholder="100%" />
                  </div>
                  <div className="sm:col-span-2">
                    <label className={LABEL_CLS}>Pastilla inferior</label>
                    <input className={FIELD_CLS} value={form.footerPill} onChange={(e) => setForm({ ...form, footerPill: e.target.value })} placeholder="En productos seleccionados del súper" />
                  </div>
                  <div className="sm:col-span-2">
                    <label className={LABEL_CLS}>Subtítulo</label>
                    <input className={FIELD_CLS} value={form.subline} onChange={(e) => setForm({ ...form, subline: e.target.value })} placeholder="Te lo devuelven en $$$Check para tu próxima compra" />
                  </div>
                  <div className="sm:col-span-2">
                    <label className={LABEL_CLS}>Texto del CTA</label>
                    <input className={FIELD_CLS} value={form.ctaLabel} onChange={(e) => setForm({ ...form, ctaLabel: e.target.value })} placeholder="Ver la promo en Jumbo" />
                  </div>
                  <div className="sm:col-span-2">
                    <label className={LABEL_CLS}>Legales</label>
                    <textarea className={FIELD_CLS} rows={3} value={form.legal} onChange={(e) => setForm({ ...form, legal: e.target.value })} />
                  </div>
                </>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 mt-6 pt-4 border-t border-gray-100">
              <button onClick={closeModal} className="px-4 py-2 text-sm font-bold text-gray-500 bg-gray-100 rounded-xl hover:bg-gray-200">
                Cancelar
              </button>
              <button
                onClick={save}
                disabled={saving}
                className="px-5 py-2 text-sm font-bold text-white bg-indigo-600 rounded-xl hover:bg-indigo-700 disabled:opacity-50"
              >
                {saving ? 'Guardando...' : 'Guardar'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
