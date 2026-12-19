'use client'

import { useEffect, useState } from 'react'
import { Plus, X, Pencil, Trash2, Image as ImageIcon } from 'lucide-react'

type Metrics = {
  viewsTotal: number
  clicksTotal: number
  viewsToday: number
  clicksToday: number
  ctr: number
}

type Banner = {
  id: string
  name: string
  active: boolean
  priority: number
  startsAt: string | null
  endsAt: string | null
  href: string
  entityName: string | null
  imageSrc: string
  imageSrcMobile: string | null
  imageAlt: string | null
  metrics: Metrics
}

type FormState = {
  name: string
  active: boolean
  priority: string
  startsAt: string
  endsAt: string
  href: string
  entityName: string
  imageSrc: string
  imageSrcMobile: string
  imageAlt: string
}

function emptyForm(): FormState {
  return {
    name: '',
    active: true,
    priority: '0',
    startsAt: '',
    endsAt: '',
    href: '',
    entityName: '',
    imageSrc: '',
    imageSrcMobile: '',
    imageAlt: '',
  }
}

function bannerToForm(b: Banner): FormState {
  return {
    name: b.name,
    active: b.active,
    priority: String(b.priority),
    startsAt: b.startsAt ? b.startsAt.slice(0, 16) : '',
    endsAt: b.endsAt ? b.endsAt.slice(0, 16) : '',
    href: b.href,
    entityName: b.entityName || '',
    imageSrc: b.imageSrc || '',
    imageSrcMobile: b.imageSrcMobile || '',
    imageAlt: b.imageAlt || '',
  }
}

function formToPayload(f: FormState) {
  return {
    name: f.name,
    active: f.active,
    priority: Number(f.priority) || 0,
    startsAt: f.startsAt || null,
    endsAt: f.endsAt || null,
    href: f.href,
    entityName: f.entityName.trim() || null,
    imageSrc: f.imageSrc,
    imageSrcMobile: f.imageSrcMobile || null,
    imageAlt: f.imageAlt || null,
  }
}

function statusLabel(b: Banner): { label: string; className: string } {
  const now = Date.now()
  if (!b.active) return { label: 'Pausado', className: 'bg-gray-100 text-gray-500' }
  if (b.startsAt && new Date(b.startsAt).getTime() > now) return { label: 'Programado', className: 'bg-amber-50 text-amber-700' }
  if (b.endsAt && new Date(b.endsAt).getTime() < now) return { label: 'Vencido', className: 'bg-red-50 text-red-600' }
  return { label: 'Activo', className: 'bg-emerald-50 text-emerald-700' }
}

const FIELD_CLS = 'w-full border border-gray-200 rounded-xl px-3 py-2 text-sm outline-none focus:border-indigo-400'
const LABEL_CLS = 'block text-[11px] font-bold text-gray-500 uppercase tracking-wide mb-1'

export default function BannersView() {
  const [banners, setBanners] = useState<Banner[]>([])
  const [loading, setLoading] = useState(true)
  const [modalOpen, setModalOpen] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [form, setForm] = useState<FormState>(emptyForm())
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [uploadingDesktop, setUploadingDesktop] = useState(false)
  const [uploadingMobile, setUploadingMobile] = useState(false)

  const load = async () => {
    setLoading(true)
    try {
      const res = await fetch('/api/admin/banners')
      if (res.ok) {
        const data = await res.json()
        setBanners(data.banners ?? [])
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

  const openEdit = (b: Banner) => {
    setEditingId(b.id)
    setForm(bannerToForm(b))
    setError(null)
    setModalOpen(true)
  }

  const closeModal = () => setModalOpen(false)

  const uploadImage = async (archivo: File, field: 'imageSrc' | 'imageSrcMobile') => {
    const setUploading = field === 'imageSrc' ? setUploadingDesktop : setUploadingMobile
    setUploading(true)
    setError(null)
    try {
      const formData = new FormData()
      formData.append('file', archivo)
      const res = await fetch('/api/admin/banners/upload-image', { method: 'POST', body: formData })
      const data = await res.json()
      if (!res.ok) {
        setError(data.error ?? 'No se pudo subir la imagen')
        return
      }
      setForm((f) => ({ ...f, [field]: data.url }))
    } finally {
      setUploading(false)
    }
  }

  const save = async () => {
    if (!form.name.trim() || !form.href.trim() || !form.imageSrc.trim()) {
      setError('Nombre, link (CTA) e imagen son obligatorios')
      return
    }
    setSaving(true)
    setError(null)
    try {
      const payload = formToPayload(form)
      const res = editingId
        ? await fetch(`/api/admin/banners/${editingId}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          })
        : await fetch('/api/admin/banners', {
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
    if (!confirm('¿Borrar este banner? Esta acción no se puede deshacer.')) return
    await fetch(`/api/admin/banners/${id}`, { method: 'DELETE' })
    await load()
  }

  const toggleActive = async (b: Banner) => {
    await fetch(`/api/admin/banners/${b.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ active: !b.active }),
    })
    await load()
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-5">
        <h2 className="text-lg font-black text-gray-800 flex items-center gap-2">
          <ImageIcon size={18} className="text-indigo-600" />
          Banners publicitarios
        </h2>
        <button
          onClick={openCreate}
          className="inline-flex items-center gap-1.5 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold rounded-xl transition-colors"
        >
          <Plus size={16} /> Nuevo banner
        </button>
      </div>

      {loading ? (
        <p className="text-sm text-gray-400">Cargando...</p>
      ) : banners.length === 0 ? (
        <p className="text-sm text-gray-400">Todavía no hay banners creados.</p>
      ) : (
        <div className="space-y-3">
          {banners.map((b) => {
            const status = statusLabel(b)
            const pct = (a: number, bb: number) => (bb > 0 ? `${((a / bb) * 100).toFixed(1)}%` : '—')
            return (
              <div key={b.id} className="bg-white border border-gray-100 rounded-2xl p-4 shadow-sm">
                <div className="flex items-start justify-between gap-3 flex-wrap">
                  <div className="flex items-center gap-3">
                    <img src={b.imageSrc} alt={b.imageAlt || b.name} className="w-20 h-12 object-cover rounded-lg bg-gray-100 shrink-0" />
                    <div>
                      <div className="flex items-center gap-2 mb-1 flex-wrap">
                        <p className="text-sm font-bold text-gray-800">{b.name}</p>
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${status.className}`}>{status.label}</span>
                        <span className="text-[10px] text-gray-400">prioridad {b.priority}</span>
                      </div>
                      <p className="text-[11px] text-gray-400 truncate max-w-xs">{b.href}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => toggleActive(b)}
                      className={`text-[11px] font-bold px-3 py-1.5 rounded-lg transition-colors ${b.active ? 'bg-gray-100 text-gray-600 hover:bg-gray-200' : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'}`}
                    >
                      {b.active ? 'Pausar' : 'Activar'}
                    </button>
                    <button onClick={() => openEdit(b)} className="p-2 text-gray-400 hover:text-indigo-600 rounded-lg hover:bg-gray-50">
                      <Pencil size={15} />
                    </button>
                    <button onClick={() => remove(b.id)} className="p-2 text-gray-400 hover:text-red-600 rounded-lg hover:bg-gray-50">
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-3 mt-3 pt-3 border-t border-gray-100">
                  <div>
                    <p className="text-lg font-black text-indigo-600 leading-none">{b.metrics.clicksTotal}</p>
                    <p className="text-[10px] text-gray-400 mt-1 uppercase">Clics (+{b.metrics.clicksToday} hoy)</p>
                  </div>
                  <div>
                    <p className="text-lg font-black text-indigo-600 leading-none">{b.metrics.viewsTotal}</p>
                    <p className="text-[10px] text-gray-400 mt-1 uppercase">Vistas (+{b.metrics.viewsToday} hoy)</p>
                  </div>
                  <div>
                    <p className="text-lg font-black text-emerald-600 leading-none">{pct(b.metrics.clicksTotal, b.metrics.viewsTotal)}</p>
                    <p className="text-[10px] text-gray-400 mt-1 uppercase">CTR</p>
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
            className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-5">
              <h3 className="text-base font-black text-gray-800">{editingId ? 'Editar banner' : 'Nuevo banner'}</h3>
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
                <input className={FIELD_CLS} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Ej: McDonald's dic 2026" />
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
                <label className={LABEL_CLS}>Link del banner</label>
                <input className={FIELD_CLS} value={form.href} onChange={(e) => setForm({ ...form, href: e.target.value })} placeholder="/comercios/mcdonald-s o https://..." />
              </div>

              <div className="sm:col-span-2">
                <label className={LABEL_CLS}>Nombre de entidad (para modal "Promos en...", opcional)</label>
                <input className={FIELD_CLS} value={form.entityName} onChange={(e) => setForm({ ...form, entityName: e.target.value })} placeholder="McDonald's" />
              </div>

              <div>
                <label className={LABEL_CLS}>Imagen (desktop)</label>
                <div className="flex items-center gap-2">
                  <input className={FIELD_CLS} value={form.imageSrc} onChange={(e) => setForm({ ...form, imageSrc: e.target.value })} placeholder="https://.../banner.jpg" />
                  <label className="shrink-0 cursor-pointer rounded-xl border border-gray-200 px-3 py-2 text-xs font-bold text-gray-600 hover:bg-gray-50">
                    {uploadingDesktop ? '...' : '📤 Subir'}
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      disabled={uploadingDesktop}
                      onChange={(e) => {
                        const archivo = e.target.files?.[0]
                        e.target.value = ''
                        if (archivo) uploadImage(archivo, 'imageSrc')
                      }}
                    />
                  </label>
                </div>
                {form.imageSrc && (
                  <img src={form.imageSrc} alt="" className="mt-2 h-16 rounded-lg object-cover border border-gray-100" />
                )}
              </div>
              <div>
                <label className={LABEL_CLS}>Imagen (mobile, opcional)</label>
                <div className="flex items-center gap-2">
                  <input className={FIELD_CLS} value={form.imageSrcMobile} onChange={(e) => setForm({ ...form, imageSrcMobile: e.target.value })} />
                  <label className="shrink-0 cursor-pointer rounded-xl border border-gray-200 px-3 py-2 text-xs font-bold text-gray-600 hover:bg-gray-50">
                    {uploadingMobile ? '...' : '📤 Subir'}
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      disabled={uploadingMobile}
                      onChange={(e) => {
                        const archivo = e.target.files?.[0]
                        e.target.value = ''
                        if (archivo) uploadImage(archivo, 'imageSrcMobile')
                      }}
                    />
                  </label>
                </div>
                {form.imageSrcMobile && (
                  <img src={form.imageSrcMobile} alt="" className="mt-2 h-16 rounded-lg object-cover border border-gray-100" />
                )}
              </div>
              <div className="sm:col-span-2">
                <label className={LABEL_CLS}>Texto alternativo</label>
                <input className={FIELD_CLS} value={form.imageAlt} onChange={(e) => setForm({ ...form, imageAlt: e.target.value })} />
              </div>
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
