'use client'
import { Suspense } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useSession } from 'next-auth/react'
import { LogIn } from 'lucide-react'
import SidebarMultiSelect from './SidebarMultiSelect'
import SidebarLinkList from './SidebarLinkList'

const NAV_ITEMS = [
  { label: 'Inicio', icon: '🏠', href: '/promos' },
  { label: 'Explorar', icon: '🔍', href: '/promos/explorar' },
  { label: 'Mi perfil', icon: '👤', href: '/perfil' },
]

export type SidebarCategory = { name: string; icon: string; color: string; count: number; anchor: string; slug?: string }
export type SidebarEntity = { id: string; name: string; slug: string; logoUrl: string | null; type: 'bank' | 'wallet' }
export type SidebarCommerce = { id: string; name: string; slug: string; logoUrl: string | null }

type Props = {
  categories?: SidebarCategory[]
  otherEntities?: SidebarEntity[]
  commerces?: SidebarCommerce[]
  entityFilters?: SidebarEntity[]
}

// Sidebar desktop exclusivo de /promos/[slug] y páginas de detalle (banco,
// comercio) — el resto del sitio sigue con BottomNav en todos los tamaños
// de pantalla (tiene filtros/favoritos que este layout nuevo todavía no
// cubre). categories/otherEntities son opcionales: sólo las páginas de
// banco/billetera las pasan, como desplegables debajo de la navegación.
export default function DetailSidebar({ categories, otherEntities, commerces, entityFilters }: Props) {
  const pathname = usePathname()
  const { data: session, status } = useSession()
  const isLoggedIn = status === 'authenticated'

  const iniciales = (() => {
    const name = (session?.user as any)?.name || session?.user?.email || ''
    const parts = name.trim().split(/\s+/)
    if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase()
    return name.slice(0, 2).toUpperCase()
  })()

  return (
    <div className="hidden lg:flex flex-col w-72 h-screen sticky top-0 border-r border-gray-200/50 dark:border-slate-700/50 bg-white dark:bg-slate-950 z-30 overflow-hidden">
      <div className="flex items-center justify-center bg-white border-b border-gray-100 dark:border-slate-700 py-6 px-6 shrink-0">
        <Link href="/promos" className="w-full">
          <Image src="/promoar_gabi_transparente.png" alt="PromoAR" width={240} height={240} className="w-full h-auto object-contain" />
        </Link>
      </div>

      <div className="flex-1 flex flex-col overflow-y-auto no-scrollbar px-6 pt-4 gap-7">
        <nav className="flex flex-col gap-1">
          {NAV_ITEMS.map(item => {
            const active = pathname === item.href
            return (
              <Link
                key={item.label}
                href={item.href}
                className={`flex items-center gap-2.5 text-[13px] font-bold px-2.5 py-2 rounded-xl transition-colors ${
                  active
                    ? 'text-[#D94F2B] bg-[#fdf1ec] dark:bg-[#D94F2B]/10'
                    : 'text-gray-400 dark:text-slate-500 hover:text-gray-600 dark:hover:text-slate-300'
                }`}
              >
                <span>{item.icon}</span>
                <span>{item.label}</span>
              </Link>
            )
          })}
        </nav>

        {/* EXPERIMENTO cdn-cache-static-detail (26/11/2026), portado a A3: Suspense
            obligatorio — SidebarMultiSelect usa useSearchParams(), y sin este
            boundary Next.js tira "useSearchParams() should be wrapped in a
            suspense boundary" y falla el prerender estático de /comercios/[slug]
            (que sí pasa entityFilters/commerces no vacíos). */}
        {categories && categories.length > 1 && (
          <Suspense fallback={null}>
            <SidebarMultiSelect
              title="Categorías"
              paramKey="cats"
              options={categories.map(cat => ({ value: cat.slug ?? cat.anchor, label: cat.name, icon: cat.icon, count: cat.count }))}
            />
          </Suspense>
        )}

        {commerces && commerces.length > 0 && (
          <Suspense fallback={null}>
            <SidebarMultiSelect
              title="Comercios"
              paramKey="commerces"
              searchable
              searchPlaceholder="Buscar comercio..."
              options={commerces.map(c => ({ value: c.slug, label: c.name, logoUrl: c.logoUrl }))}
            />
          </Suspense>
        )}

        {entityFilters && entityFilters.length > 0 && (
          <Suspense fallback={null}>
            <SidebarMultiSelect
              title="Bancos y billeteras"
              paramKey="entities"
              searchable
              searchPlaceholder="Buscar banco o billetera..."
              options={entityFilters.map(e => ({ value: e.slug, label: e.name, logoUrl: e.logoUrl }))}
            />
          </Suspense>
        )}

        {otherEntities && otherEntities.length > 0 && (
          <SidebarLinkList
            title="Otros bancos y billeteras"
            searchable
            searchPlaceholder="Buscar banco o billetera..."
            options={otherEntities.map(e => ({ href: `/bancos/${e.slug}`, label: e.name, logoUrl: e.logoUrl }))}
          />
        )}
      </div>

      <div className="shrink-0 pt-4 border-t border-gray-100/50 dark:border-slate-800/50 space-y-3 px-6 pb-6">
        {isLoggedIn ? (
          <Link href="/perfil" className="flex items-center gap-3 p-2 rounded-2xl hover:bg-gray-50 dark:hover:bg-slate-800 transition-colors">
            <div className="w-10 h-10 rounded-full bg-[#EEF2F8] dark:bg-[#1E3A5F]/30 flex items-center justify-center text-[#1E3A5F] dark:text-blue-300 font-bold shadow-inner">
              {iniciales[0]}
            </div>
            <div className="min-w-0">
              <p className="text-sm font-bold text-gray-900 dark:text-white truncate">
                {(session?.user as any)?.name || session?.user?.email}
              </p>
              <p className="text-[10px] text-gray-500 dark:text-slate-400 truncate">Mi Perfil</p>
            </div>
          </Link>
        ) : (
          <Link href="/login?next=/promos" className="flex items-center justify-center gap-2 w-full py-3 bg-[#1E3A5F] text-white rounded-2xl font-bold text-xs uppercase tracking-widest hover:bg-[#142840] transition-all active:scale-95">
            <LogIn size={14} /> Iniciar Sesión
          </Link>
        )}
      </div>
    </div>
  )
}
