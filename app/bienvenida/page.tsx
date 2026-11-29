import Link from 'next/link'
import { prisma } from '@/lib/prisma'
import type { Metadata } from 'next'

// Auditoría A3 (28/11/2026): esta página hace prisma.promo.count() en el server
// en cada render. Al sacar getServerSession() de RootLayout (ver app/layout.tsx)
// esta ruta pasó de ƒ (dinámica, recalculaba los counts en cada request) a ○
// (estática, los counts quedarían congelados en el valor de build-time) — a
// diferencia de la mayoría de las rutas que pasan a estáticas sin tener ningún
// dato propio que dependa del momento. Revalidate explícito para no perder el
// refresco periódico de "X promos activas hoy".
export const revalidate = 3600

export const metadata: Metadata = {
  title: 'PromoAR — Todas las promos de tus tarjetas, en un lugar',
  description: 'Descubrí descuentos, cuotas sin interés y reintegros de tus bancos y billeteras. Galicia, BBVA, Santander, Nación, ICBC y más de 20 entidades. Gratis.',
  keywords: 'promociones bancarias, descuentos tarjetas, promos bancos argentina, cuotas sin interés',
  openGraph: {
    title: 'PromoAR — Todas las promos de tus tarjetas',
    description: 'Descubrí descuentos y cuotas sin interés de más de 20 bancos y billeteras. Filtrado por tu perfil financiero.',
    type: 'website',
  },
}

const BANKS = [
  { name: 'Galicia',    slug: 'galicia',      logo: 'https://www.google.com/s2/favicons?sz=128&domain=galicia.ar' },
  { name: 'BBVA',       slug: 'bbva',         logo: 'https://www.bbva.com.ar/favicon.ico' },
  { name: 'Santander',  slug: 'santander',    logo: 'https://www.google.com/s2/favicons?sz=128&domain=santander.com.ar' },
  { name: 'Nación',     slug: 'banco-nacion', logo: 'https://www.google.com/s2/favicons?sz=128&domain=bna.com.ar' },
  { name: 'Macro',      slug: 'macro',        logo: 'https://www.google.com/s2/favicons?sz=128&domain=macro.com.ar' },
  { name: 'ICBC',       slug: 'icbc',         logo: 'https://logo-teka.com/wp-content/uploads/2026/01/icbc-vertical-logo.svg' },
  { name: 'Naranja X',  slug: 'naranja-x',    logo: 'https://www.google.com/s2/favicons?sz=128&domain=naranjax.com' },
  { name: 'Brubank',    slug: 'brubank',      logo: 'https://www.google.com/s2/favicons?sz=128&domain=brubank.com' },
  { name: 'Ciudad',     slug: 'ciudad',       logo: 'https://www.bancociudad.com.ar/beneficios/assets/img/logo-banco-ciudad.svg' },
  { name: 'Ualá',       slug: 'uala-bank',    logo: 'https://www.google.com/s2/favicons?sz=128&domain=ualabee.com' },
]

const FEATURES = [
  { icon: '🏷️', title: 'Promos personalizadas', desc: 'Solo ves las promos de tus bancos y tarjetas. Sin ruido, sin promos que no te aplican.' },
  { icon: '⭐', title: 'Favoritos y alertas', desc: 'Guardá tus categorías favoritas y comercios de cabecera para encontrarlos rápido.' },
  { icon: '🔍', title: 'Buscar por producto', desc: '"¿Dónde compro zapatillas con descuento?" La búsqueda inteligente conecta productos con promos.' },
  { icon: '📈', title: 'Tasas en tiempo real', desc: 'Plazos fijos, FCI y tasas de billeteras actualizados diariamente. El único comparador que une promos con finanzas.' },
  { icon: '📅', title: 'Promos de hoy y semana', desc: 'Filtrá por día para saber exactamente qué promos aplican hoy o este fin de semana.' },
  { icon: '🏦', title: 'Todos tus bancos', desc: 'Galicia, BBVA, Santander, Nación, ICBC, Supervielle y 15+ bancos y billeteras más.' },
]

const TESTIMONIALS = [
  { name: 'Martina R.', city: 'Buenos Aires', text: 'Antes perdía promos porque no me acordaba de revisar cada app. Ahora en 30 segundos sé qué descuentos tengo para el supermercado.', rating: 5 },
  { name: 'Diego L.', city: 'Córdoba', text: 'Lo uso todas las semanas para planificar las compras. Me ahorra fácil $20.000 por mes solo con las promos de combustible y supermercados.', rating: 5 },
  { name: 'Sol M.', city: 'Rosario', text: 'Me encanta que puedo buscar "heladera" y me dice en qué banco tengo descuento en tecnología. Es exactamente lo que necesitaba.', rating: 5 },
]

const FAQS = [
  {
    q: '¿Es gratis?',
    a: 'Sí, 100% gratis. Nunca te vamos a cobrar por ver tus promos. El modelo es sostenible porque las entidades financieras nos actualizan sus promos directamente.',
  },
  {
    q: '¿Cómo funciona?',
    a: 'Te registrás, cargás tus tarjetas y cuentas bancarias (solo el nombre del banco y tipo de tarjeta — nunca credenciales), y el sistema filtra automáticamente las promos que aplican para vos.',
  },
  {
    q: '¿Mis datos están seguros?',
    a: 'Solo guardamos información sobre qué bancos y tarjetas tenés (tipo: "Visa Gold del Galicia"). Nunca pedimos claves, contraseñas ni acceso a tu homebanking.',
  },
  {
    q: '¿Qué bancos y billeteras incluye?',
    a: 'Galicia, BBVA, Santander, Nación, ICBC, Supervielle, Macro, Patagonia, Ciudad, Provincia, Brubank, Naranja X, MODO, MercadoPago, CuentaDNI, y más de 20 entidades. Se agregan nuevas regularmente.',
  },
  {
    q: '¿Funciona sin registrarme?',
    a: 'Sí. Podés explorar todas las promos disponibles sin cuenta. Si querés el filtrado personalizado ("solo mis bancos"), ahí sí necesitás registrarte — te lleva 2 minutos.',
  },
]

export default async function LandingPage() {
  const [promoCount, superCount, fuelCount, pharmaCount] = await Promise.all([
    prisma.promo.count({ where: { status: 'ACTIVE' } }).catch(() => 11000),
    prisma.promo.count({ where: { status: 'ACTIVE', category: { slug: 'supermercados' } } }).catch(() => 0),
    prisma.promo.count({ where: { status: 'ACTIVE', category: { slug: 'combustible' } } }).catch(() => 0),
    prisma.promo.count({ where: { status: 'ACTIVE', category: { slug: 'farmacias' } } }).catch(() => 0),
  ])

  return (
    <div className="min-h-screen bg-white text-gray-900">

      {/* ── Navbar ── */}
      <nav className="sticky top-0 z-50 bg-white/95 backdrop-blur border-b border-gray-100">
        <div className="max-w-6xl mx-auto px-4 h-14 flex items-center justify-between">
          <Link href="/">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logo_promoar.jpeg" alt="PromoAR" className="h-10 w-auto max-w-[180px] object-contain rounded-lg" />
          </Link>
          <div className="flex items-center gap-3">
            <Link
              href="/ahorro-interactivo"
              className="text-sm font-semibold text-gray-600 hover:text-[#D94F2B] transition-colors hidden sm:inline-flex items-center gap-1.5"
            >
              <span>Comparadores</span>
              <span className="bg-[#D94F2B]/10 text-[#D94F2B] text-[10px] font-black px-1.5 py-0.5 rounded-full">Nuevo</span>
            </Link>
            <Link href="/login" className="text-sm font-semibold text-gray-600 hover:text-gray-900 transition-colors">
              Ingresar
            </Link>
            <Link href="/promos" className="px-4 py-2 bg-[#D94F2B] text-white rounded-xl text-sm font-bold hover:bg-[#c44325] transition-colors">
              Ver promos gratis
            </Link>
          </div>
        </div>
      </nav>

      {/* ── 1. HERO ── */}
      <section className="relative overflow-hidden bg-gradient-to-br from-[#1E3A5F] via-[#1E3A5F] to-[#2a4f82] text-white">
        <div className="absolute inset-0 opacity-10">
          <div className="absolute top-10 left-10 w-40 h-40 bg-[#D94F2B] rounded-full blur-3xl" />
          <div className="absolute bottom-10 right-10 w-64 h-64 bg-blue-400 rounded-full blur-3xl" />
        </div>
        <div className="relative max-w-6xl mx-auto px-4 py-20 lg:py-28 grid lg:grid-cols-2 gap-12 items-center">
          <div>
            <div className="inline-flex items-center gap-2 bg-white/10 border border-white/20 rounded-full px-3 py-1 text-xs font-semibold mb-6">
              <span className="w-2 h-2 bg-green-400 rounded-full animate-pulse" />
              {promoCount.toLocaleString('es-AR')} promos activas hoy
            </div>
            <h1 className="text-4xl lg:text-5xl font-black leading-tight mb-4">
              Todas las promos de tus tarjetas,{' '}
              <span className="text-[#D94F2B]">en un lugar</span>
            </h1>
            <p className="text-lg text-blue-100 mb-8 leading-relaxed">
              Descubrí descuentos, cuotas sin interés y reintegros de tus bancos y billeteras.
              Filtrado para vos. Actualizado todos los días.
            </p>
            <div className="flex flex-col sm:flex-row gap-3">
              <Link href="/promos"
                className="inline-flex items-center justify-center gap-2 px-6 py-3.5 bg-[#D94F2B] hover:bg-[#c44325] text-white rounded-2xl font-black text-base transition-all hover:scale-105 active:scale-95 shadow-lg">
                Ver mis promos gratis →
              </Link>
              <Link href="/promos"
                className="inline-flex items-center justify-center gap-2 px-6 py-3.5 bg-white/10 hover:bg-white/20 border border-white/20 text-white rounded-2xl font-semibold text-base transition-all">
                Explorar sin cuenta
              </Link>
            </div>
            <p className="mt-4 text-xs text-blue-200">Sin tarjeta de crédito. Sin sorpresas. Siempre gratis.</p>
          </div>

          {/* Mockup visual */}
          <div className="hidden lg:block">
            <div className="bg-white/10 backdrop-blur rounded-3xl p-4 border border-white/20 shadow-2xl">
              <div className="bg-[#0f2540] rounded-2xl p-3 mb-3">
                <div className="flex items-center gap-2 mb-2">
                  <div className="w-2 h-2 bg-green-400 rounded-full" />
                  <span className="text-[10px] text-blue-200 font-bold uppercase tracking-widest">Para tu perfil</span>
                </div>
                <p className="text-white font-black text-xl">{promoCount.toLocaleString('es-AR')} promos</p>
                <p className="text-[#D94F2B] text-sm font-bold">· hasta 100%</p>
              </div>
              <div className="space-y-2">
                {[
                  { store: 'Jumbo', bank: 'Galicia', disc: '20%', cat: '🛒 Supermercados' },
                  { store: 'YPF', bank: 'BBVA', disc: '25%', cat: '⛽ Combustible' },
                  { store: 'Farmacity', bank: 'Nación', disc: '30%', cat: '💊 Farmacias' },
                  { store: 'Personal Pay', bank: 'Santander', disc: '15%', cat: '🍽️ Gastronomía' },
                ].map((p) => (
                  <div key={p.store} className="bg-white rounded-xl p-2.5 flex items-center gap-3">
                    <div className="w-8 h-8 bg-gray-100 rounded-lg flex items-center justify-center text-[10px] font-black text-gray-500 shrink-0">
                      {p.store.slice(0,2).toUpperCase()}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-black text-gray-900 truncate">{p.store}</p>
                      <p className="text-[10px] text-gray-400 truncate">{p.cat}</p>
                    </div>
                    <div className="shrink-0 text-right">
                      <span className="bg-[#D94F2B] text-white text-[10px] font-black px-1.5 py-0.5 rounded-md">{p.disc}</span>
                      <p className="text-[9px] text-gray-400 mt-0.5">{p.bank}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ── 2. LOGOS ── */}
      <section className="border-b border-gray-100 py-10">
        <div className="max-w-6xl mx-auto px-4">
          <p className="text-center text-xs font-bold text-gray-400 uppercase tracking-widest mb-6">
            Promos de las principales entidades del país
          </p>
          <div className="flex flex-wrap justify-center items-center gap-6 lg:gap-10">
            {BANKS.map((bank) => (
              <Link key={bank.name} href={`/bancos/${bank.slug}`}
                className="flex flex-col items-center gap-1.5 opacity-70 hover:opacity-100 transition-opacity group">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={bank.logo} alt={bank.name} className="h-8 w-8 object-contain rounded group-hover:scale-110 transition-transform" />
                <span className="text-[10px] font-semibold text-gray-500 group-hover:text-[#1E3A5F]">{bank.name}</span>
              </Link>
            ))}
            <div className="flex flex-col items-center gap-1.5 opacity-50">
              <div className="w-8 h-8 rounded-full bg-gray-100 flex items-center justify-center">
                <span className="text-[10px] font-black text-gray-500">+10</span>
              </div>
              <span className="text-[10px] font-semibold text-gray-400">y más</span>
            </div>
          </div>
        </div>
      </section>

      {/* ── 3. VALOR ── */}
      <section className="py-16 bg-gray-50">
        <div className="max-w-6xl mx-auto px-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
            {[
              { icon: '🏦', stat: '20+', label: 'Bancos y billeteras', sub: 'Galicia, BBVA, MODO, MercadoPago y más' },
              { icon: '🎯', stat: 'Para vos', label: 'Filtrado por tu perfil', sub: 'Solo las promos de tus tarjetas y cuentas' },
              { icon: '🔄', stat: 'Hoy', label: 'Actualizado a diario', sub: 'Scrapers automáticos que revisan las promos todos los días' },
            ].map((item) => (
              <div key={item.label} className="bg-white rounded-2xl p-6 text-center border border-gray-100 shadow-sm">
                <div className="text-3xl mb-3">{item.icon}</div>
                <p className="text-2xl font-black text-[#1E3A5F] mb-1">{item.stat}</p>
                <p className="text-sm font-bold text-gray-800 mb-1">{item.label}</p>
                <p className="text-xs text-gray-500">{item.sub}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── DIFERENCIAL: Búsqueda por producto ── */}
      <section className="py-20 bg-gradient-to-br from-[#1E3A5F] to-[#2a4f82] text-white overflow-hidden relative">
        <div className="absolute inset-0 opacity-10">
          <div className="absolute top-0 right-0 w-96 h-96 bg-[#D94F2B] rounded-full blur-3xl" />
          <div className="absolute bottom-0 left-0 w-64 h-64 bg-blue-300 rounded-full blur-3xl" />
        </div>
        <div className="relative max-w-6xl mx-auto px-4 grid lg:grid-cols-2 gap-12 items-center">
          <div>
            <div className="inline-flex items-center gap-2 bg-[#D94F2B]/20 border border-[#D94F2B]/40 rounded-full px-3 py-1 text-xs font-bold text-[#ff8066] mb-6 uppercase tracking-widest">
              ✦ Solo en PromoAR
            </div>
            <h2 className="text-3xl lg:text-4xl font-black leading-tight mb-4">
              Buscá el producto.<br />
              <span className="text-[#D94F2B]">Nosotros te decimos<br />quién tiene promo.</span>
            </h2>
            <p className="text-blue-100 text-lg leading-relaxed mb-6">
              Otras apps te muestran promos. PromoAR hace algo que nadie más hace: buscás <strong className="text-white">"zapatillas"</strong>, <strong className="text-white">"colchón"</strong> o <strong className="text-white">"notebook"</strong> y te decimos exactamente qué tiendas tienen descuento hoy para tus tarjetas.
            </p>
            <ul className="space-y-2 mb-8">
              {[
                'Buscá por nombre de producto',
                'Solo te muestra tiendas con promo activa',
                'Filtrado por tus tarjetas y bancos',
              ].map(item => (
                <li key={item} className="flex items-center gap-2 text-sm text-blue-100">
                  <span className="w-5 h-5 rounded-full bg-[#D94F2B] flex items-center justify-center text-white text-[10px] font-black shrink-0">✓</span>
                  {item}
                </li>
              ))}
            </ul>
            <Link href="/promos"
              className="inline-flex items-center gap-2 px-6 py-3.5 bg-[#D94F2B] hover:bg-[#c44325] text-white rounded-2xl font-black text-base transition-all hover:scale-105 active:scale-95 shadow-lg">
              Probarlo ahora →
            </Link>
          </div>
          {/* Mockup búsqueda */}
          <div className="flex justify-center">
            <div className="bg-white/10 backdrop-blur rounded-3xl p-4 border border-white/20 shadow-2xl w-full max-w-[320px]">
              {/* Barra de búsqueda */}
              <div className="flex items-center bg-white rounded-2xl px-3 h-11 mb-4 gap-2 shadow-sm">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#9ca3af" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="shrink-0"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
                <span className="text-gray-400 text-sm flex-1">zapatillas nike</span>
                <div className="bg-[#D94F2B] rounded-lg px-2 py-0.5 text-[10px] font-black text-white">Productos</div>
              </div>
              {/* Resultados */}
              <p className="text-[10px] font-bold text-blue-200 uppercase tracking-widest mb-2 px-1">3 tiendas con promo hoy</p>
              <div className="space-y-2">
                {[
                  { init: 'AD', name: 'Adidas', cat: 'Indumentaria · Zapatillas', pct: '20%', bank: 'Galicia' },
                  { init: 'NI', name: 'Nike Factory', cat: 'Indumentaria · Calzado', pct: '15%', bank: 'BBVA' },
                  { init: 'SP', name: 'Sportline', cat: 'Deportes · Zapatillas', pct: '25%', bank: 'Nación' },
                ].map((p) => (
                  <div key={p.name} className="bg-white rounded-2xl px-3 py-2.5 flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-xl bg-gray-100 flex items-center justify-center text-[11px] font-black text-gray-500 shrink-0">{p.init}</div>
                    <div className="flex-1 min-w-0">
                      <p className="text-[13px] font-black text-gray-900 leading-tight">{p.name}</p>
                      <p className="text-[10px] text-gray-400">{p.cat}</p>
                    </div>
                    <div className="text-right shrink-0">
                      <span className="bg-[#D94F2B] text-white text-[11px] font-black px-2 py-0.5 rounded-lg block">{p.pct}</span>
                      <span className="text-[9px] text-gray-400 mt-0.5 block">{p.bank}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ── NUEVO: COMPARADORES DE AHORRO INTERACTIVO ── */}
      <section className="py-20 bg-gradient-to-b from-slate-50 to-white border-y border-gray-100">
        <div className="max-w-6xl mx-auto px-4">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-12">
            <div>
              <div className="inline-flex items-center gap-2 bg-[#D94F2B]/10 border border-[#D94F2B]/20 text-[#D94F2B] rounded-full px-3 py-1 text-xs font-black uppercase tracking-wider mb-3">
                <span>⚡ Herramientas exclusivas</span>
                <span className="w-1.5 h-1.5 rounded-full bg-[#D94F2B]" />
                <span>Simulador en vivo</span>
              </div>
              <h2 className="text-3xl lg:text-4xl font-black text-[#1E3A5F] tracking-tight">
                Calculá tu ahorro real antes de pagar
              </h2>
              <p className="text-gray-600 mt-2 max-w-2xl text-base">
                Elegí el día, ingresá el monto de tu compra y compará qué banco o billetera te conviene usar calculando el tope de reintegro exacto.
              </p>
            </div>
            <Link
              href="/ahorro-interactivo"
              className="inline-flex items-center gap-2 text-sm font-black text-[#1E3A5F] hover:text-[#D94F2B] transition-colors shrink-0 group"
            >
              <span>Ver todos los comparadores</span>
              <span className="transition-transform group-hover:translate-x-1">→</span>
            </Link>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {/* Supermercados */}
            <div className="group bg-white rounded-3xl p-6 border-2 border-slate-100 hover:border-emerald-500/40 shadow-sm hover:shadow-xl hover:-translate-y-1 transition-all flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between mb-4">
                  <div className="w-12 h-12 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center text-2xl group-hover:scale-110 transition-transform">
                    🛒
                  </div>
                  <span className="text-[11px] font-black uppercase tracking-wider bg-emerald-100/70 text-emerald-800 px-2.5 py-1 rounded-full">
                    {superCount > 0 ? `${superCount.toLocaleString('es-AR')} promos` : 'Top rubro'}
                  </span>
                </div>
                <h3 className="text-xl font-black text-gray-900 group-hover:text-emerald-700 transition-colors">
                  Supermercados
                </h3>
                <p className="text-xs font-bold text-gray-400 mt-0.5 mb-3">Coto, Carrefour, Jumbo, Disco, Vea y más</p>
                <p className="text-sm text-gray-600 leading-relaxed mb-6">
                  Simulá tu changuito mensual. Descubrí si tu reintegro se corta en el tope y cuál tarjeta te da el mejor ahorro neto.
                </p>
              </div>
              <Link
                href="/ahorro-interactivo/supermercados"
                className="w-full inline-flex items-center justify-center gap-2 py-3 px-4 bg-emerald-600 hover:bg-emerald-700 text-white font-black text-sm rounded-xl transition-colors shadow-sm"
              >
                <span>Simular supermercados</span>
                <span>→</span>
              </Link>
            </div>

            {/* Combustible */}
            <div className="group bg-white rounded-3xl p-6 border-2 border-slate-100 hover:border-amber-500/40 shadow-sm hover:shadow-xl hover:-translate-y-1 transition-all flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between mb-4">
                  <div className="w-12 h-12 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center text-2xl group-hover:scale-110 transition-transform">
                    ⛽
                  </div>
                  <span className="text-[11px] font-black uppercase tracking-wider bg-amber-100/70 text-amber-800 px-2.5 py-1 rounded-full">
                    {fuelCount > 0 ? `${fuelCount.toLocaleString('es-AR')} promos` : 'Nafta & Diésel'}
                  </span>
                </div>
                <h3 className="text-xl font-black text-gray-900 group-hover:text-amber-700 transition-colors">
                  Combustible
                </h3>
                <p className="text-xs font-bold text-gray-400 mt-0.5 mb-3">YPF, Shell, Axion, Puma y Gulf</p>
                <p className="text-sm text-gray-600 leading-relaxed mb-6">
                  Calculá la carga del tanque con topes de reintegro de MODO, Personal Pay, YPF App y bancos por día de la semana.
                </p>
              </div>
              <Link
                href="/ahorro-interactivo/combustible"
                className="w-full inline-flex items-center justify-center gap-2 py-3 px-4 bg-amber-600 hover:bg-amber-700 text-white font-black text-sm rounded-xl transition-colors shadow-sm"
              >
                <span>Simular combustible</span>
                <span>→</span>
              </Link>
            </div>

            {/* Farmacias */}
            <div className="group bg-white rounded-3xl p-6 border-2 border-slate-100 hover:border-blue-500/40 shadow-sm hover:shadow-xl hover:-translate-y-1 transition-all flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between mb-4">
                  <div className="w-12 h-12 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center text-2xl group-hover:scale-110 transition-transform">
                    💊
                  </div>
                  <span className="text-[11px] font-black uppercase tracking-wider bg-blue-100/70 text-blue-800 px-2.5 py-1 rounded-full">
                    {pharmaCount > 0 ? `${pharmaCount.toLocaleString('es-AR')} promos` : 'Salud & Cuidado'}
                  </span>
                </div>
                <h3 className="text-xl font-black text-gray-900 group-hover:text-blue-700 transition-colors">
                  Farmacias y Perfumerías
                </h3>
                <p className="text-xs font-bold text-gray-400 mt-0.5 mb-3">Farmacity, Selma, Openfarma, GPS Farma</p>
                <p className="text-sm text-gray-600 leading-relaxed mb-6">
                  Compará descuentos en medicamentos y perfumería según días activos, tope mensual y forma de pago.
                </p>
              </div>
              <Link
                href="/ahorro-interactivo/farmacias"
                className="w-full inline-flex items-center justify-center gap-2 py-3 px-4 bg-blue-600 hover:bg-blue-700 text-white font-black text-sm rounded-xl transition-colors shadow-sm"
              >
                <span>Simular farmacias</span>
                <span>→</span>
              </Link>
            </div>
          </div>

          {/* Banner de acceso directo */}
          <div className="mt-8 bg-gradient-to-r from-[#1E3A5F] to-[#2a4f82] rounded-2xl p-4 sm:p-6 text-white flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="flex items-center gap-3 text-center sm:text-left">
              <span className="text-3xl">🎯</span>
              <div>
                <p className="font-black text-base">¿Querés ver el comparador centralizado?</p>
                <p className="text-xs text-blue-200">Podés saltar entre las 3 categorías con un solo clic en nuestro Hub interactivo.</p>
              </div>
            </div>
            <Link
              href="/ahorro-interactivo"
              className="px-5 py-2.5 bg-white text-[#1E3A5F] hover:bg-blue-50 rounded-xl font-black text-sm transition-all shrink-0 shadow"
            >
              Ir al Hub de Ahorro →
            </Link>
          </div>
        </div>
      </section>

      {/* ── 4. DEMO ── */}
      <section className="py-20">
        <div className="max-w-6xl mx-auto px-4 grid lg:grid-cols-2 gap-12 items-center">
          <div>
            <span className="text-xs font-bold text-[#D94F2B] uppercase tracking-widest">Cómo funciona</span>
            <h2 className="text-3xl font-black text-[#1E3A5F] mt-2 mb-4">
              En 30 segundos sabés qué promos tenés hoy
            </h2>
            <ul className="space-y-4">
              {[
                { n: '1', t: 'Cargá tus tarjetas', d: 'Decile al sistema qué banco y tipo de tarjeta tenés. Sin claves ni contraseñas.' },
                { n: '2', t: 'El sistema filtra por vos', d: 'Solo ves las promos que aplican a tus tarjetas y cuentas. Nada más.' },
                { n: '3', t: 'Filtrá por categoría o día', d: 'Supermercados, combustible, farmacias... o simplemente "qué hay para hoy".' },
                { n: '4', t: 'Buscá comercios y productos', d: '¿Necesitás una zapatilla o un colchón? Buscá el producto y te mostramos qué tiendas tienen promo hoy.' },
              ].map((step) => (
                <li key={step.n} className="flex gap-4">
                  <div className="w-8 h-8 rounded-full bg-[#D94F2B] text-white flex items-center justify-center text-sm font-black shrink-0 mt-0.5">
                    {step.n}
                  </div>
                  <div>
                    <p className="font-bold text-gray-900">{step.t}</p>
                    <p className="text-sm text-gray-500">{step.d}</p>
                  </div>
                </li>
              ))}
            </ul>
            <Link href="/promos"
              className="inline-flex items-center gap-2 mt-8 px-6 py-3 bg-[#1E3A5F] text-white rounded-2xl font-bold hover:bg-[#142840] transition-colors">
              Probarlo ahora →
            </Link>
          </div>
          {/* Mockup de la app */}
          <div className="flex justify-center">
            <div className="bg-[#1E3A5F] rounded-[2.5rem] p-4 shadow-2xl shadow-[#1E3A5F]/30 w-full max-w-[300px]">
              {/* Search bar */}
              <div className="flex items-center bg-white/10 rounded-2xl px-3 h-9 mb-3 gap-2">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="opacity-60 shrink-0"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
                <span className="text-white/50 text-[11px]">zapatillas nike...</span>
                <div className="ml-auto bg-white/20 rounded-lg px-2 py-0.5 text-[9px] font-bold text-white/70">Productos</div>
              </div>
              {/* Header */}
              <div className="mb-3">
                <p className="text-[10px] font-bold text-green-400 uppercase tracking-widest flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-green-400 inline-block"></span>
                  Para tu perfil
                </p>
                <p className="text-2xl font-black text-white mt-0.5">11.400 promos</p>
                <p className="text-[#D94F2B] text-sm font-bold">· hasta 100%</p>
              </div>
              {/* Promo cards */}
              <div className="space-y-2">
                {[
                  { init: 'JU', name: 'Jumbo', cat: '🛒 Supermercados', pct: '20%', bank: 'Galicia' },
                  { init: 'YP', name: 'YPF', cat: '⛽ Combustible', pct: '25%', bank: 'BBVA' },
                  { init: 'FA', name: 'Farmacity', cat: '💊 Farmacias', pct: '30%', bank: 'Nación' },
                  { init: 'PP', name: 'Personal Pay', cat: '🍽 Gastronomía', pct: '15%', bank: 'Santander' },
                ].map((p) => (
                  <div key={p.name} className="bg-white rounded-2xl px-3 py-2.5 flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-xl bg-gray-100 flex items-center justify-center text-[11px] font-black text-gray-500 shrink-0">
                      {p.init}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-[13px] font-black text-gray-900 leading-tight">{p.name}</p>
                      <p className="text-[10px] text-gray-400">{p.cat}</p>
                    </div>
                    <div className="text-right shrink-0">
                      <span className="bg-[#D94F2B] text-white text-[11px] font-black px-2 py-0.5 rounded-lg block">{p.pct}</span>
                      <span className="text-[9px] text-gray-400 mt-0.5 block">{p.bank}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ── 5. FEATURES ── */}
      <section className="py-20 bg-gray-50">
        <div className="max-w-6xl mx-auto px-4">
          <div className="text-center mb-12">
            <span className="text-xs font-bold text-[#D94F2B] uppercase tracking-widest">Features</span>
            <h2 className="text-3xl font-black text-[#1E3A5F] mt-2">Todo lo que necesitás, en una app</h2>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {FEATURES.map((f) => (
              <div key={f.title} className="bg-white rounded-2xl p-6 border border-gray-100 hover:border-[#D94F2B]/30 hover:shadow-md transition-all">
                <div className="text-3xl mb-4">{f.icon}</div>
                <h3 className="font-black text-gray-900 mb-2">{f.title}</h3>
                <p className="text-sm text-gray-500 leading-relaxed">{f.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── 6. SOCIAL PROOF ── */}
      <section className="py-20">
        <div className="max-w-6xl mx-auto px-4">
          <div className="text-center mb-12">
            <div className="inline-flex items-center gap-2 bg-green-50 border border-green-100 rounded-full px-4 py-2 mb-6">
              <span className="w-2 h-2 bg-green-500 rounded-full animate-pulse" />
              <span className="text-sm font-bold text-green-700">
                {promoCount.toLocaleString('es-AR')} promos disponibles hoy
              </span>
            </div>
            <h2 className="text-3xl font-black text-[#1E3A5F]">Lo que dicen los usuarios</h2>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {TESTIMONIALS.map((t) => (
              <div key={t.name} className="bg-white border border-gray-100 rounded-2xl p-6 shadow-sm">
                <div className="flex mb-3">
                  {'★★★★★'.split('').map((s, i) => (
                    <span key={i} className="text-amber-400 text-base">{s}</span>
                  ))}
                </div>
                <p className="text-sm text-gray-700 leading-relaxed mb-4">"{t.text}"</p>
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-full bg-[#1E3A5F] flex items-center justify-center text-white text-xs font-black">
                    {t.name.slice(0, 1)}
                  </div>
                  <div>
                    <p className="text-xs font-bold text-gray-900">{t.name}</p>
                    <p className="text-[10px] text-gray-400">{t.city}</p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── 7. FINANZAS ── */}
      <section className="py-20 bg-gradient-to-br from-[#1E3A5F] to-[#2a4f82] text-white">
        <div className="max-w-6xl mx-auto px-4 grid lg:grid-cols-2 gap-12 items-center">
          <div>
            <span className="text-xs font-bold text-[#D94F2B] uppercase tracking-widest">Diferenciador único</span>
            <h2 className="text-3xl font-black mt-2 mb-4">
              No solo promos. También tus <span className="text-[#D94F2B]">finanzas</span>.
            </h2>
            <p className="text-blue-100 leading-relaxed mb-6">
              PromoAR es el único comparador que combina las promos de tus tarjetas con las
              tasas de interés del mercado. Plazos fijos, FCI y billeteras digitales,
              actualizados diariamente.
            </p>
            <ul className="space-y-3 mb-8">
              {[
                'Tasas de plazos fijos de todos los bancos',
                'Rendimientos de billeteras (Mercado Pago, Ualá, Personal Pay)',
                'Fondos de inversión de liquidez inmediata',
                'Comparativa para saber dónde conviene más',
              ].map((item) => (
                <li key={item} className="flex items-start gap-2 text-sm text-blue-100">
                  <span className="text-[#D94F2B] font-black mt-0.5">✓</span>
                  {item}
                </li>
              ))}
            </ul>
            <Link href="/finanzas"
              className="inline-flex items-center gap-2 px-6 py-3 bg-[#D94F2B] text-white rounded-2xl font-bold hover:bg-[#c44325] transition-colors">
              Ver tasas de hoy →
            </Link>
          </div>
          <div className="bg-white/10 backdrop-blur rounded-2xl p-5 border border-white/20">
            <p className="text-xs font-bold text-blue-200 uppercase tracking-widest mb-3">Tasas actuales</p>
            {[
              { name: 'Mercado Pago', type: 'Cuenta remunerada', rate: '~85% TNA' },
              { name: 'Ualá', type: 'Cuenta remunerada', rate: '~82% TNA' },
              { name: 'Banco Nación', type: 'Plazo fijo 30d', rate: '~78% TNA' },
              { name: 'Banco Galicia', type: 'Plazo fijo 30d', rate: '~76% TNA' },
            ].map((r) => (
              <div key={r.name} className="flex items-center justify-between py-2.5 border-b border-white/10 last:border-0">
                <div>
                  <p className="text-sm font-bold">{r.name}</p>
                  <p className="text-xs text-blue-200">{r.type}</p>
                </div>
                <span className="text-[#D94F2B] font-black text-sm">{r.rate}</span>
              </div>
            ))}
            <p className="text-[10px] text-blue-300 mt-3">* Tasas de referencia — verificar en PromoAR</p>
          </div>
        </div>
      </section>

      {/* ── 8. FAQ ── */}
      <section className="py-20">
        <div className="max-w-3xl mx-auto px-4">
          <div className="text-center mb-12">
            <span className="text-xs font-bold text-[#D94F2B] uppercase tracking-widest">FAQ</span>
            <h2 className="text-3xl font-black text-[#1E3A5F] mt-2">Preguntas frecuentes</h2>
          </div>
          <div className="space-y-3">
            {FAQS.map((faq) => (
              <details key={faq.q} className="group bg-white border border-gray-200 rounded-2xl overflow-hidden">
                <summary className="flex items-center justify-between p-5 cursor-pointer font-bold text-gray-900 hover:bg-gray-50 transition-colors list-none">
                  {faq.q}
                  <span className="text-[#D94F2B] text-xl font-black transition-transform group-open:rotate-45 shrink-0 ml-3">+</span>
                </summary>
                <div className="px-5 pb-5 text-sm text-gray-600 leading-relaxed border-t border-gray-100 pt-4">
                  {faq.a}
                </div>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* ── 9. CTA FINAL ── */}
      <section className="py-24 bg-gradient-to-br from-[#D94F2B] to-[#e8612d]">
        <div className="max-w-3xl mx-auto px-4 text-center text-white">
          <h2 className="text-4xl font-black mb-4">
            Empezá gratis hoy
          </h2>
          <p className="text-lg text-orange-100 mb-8">
            {promoCount.toLocaleString('es-AR')} promos disponibles ahora mismo.<br />
            Sin tarjeta de crédito. Sin sorpresas. Siempre gratis.
          </p>
          <Link href="/promos"
            className="inline-flex items-center gap-2 px-8 py-4 bg-white text-[#D94F2B] rounded-2xl font-black text-lg hover:scale-105 active:scale-95 transition-all shadow-xl">
            Ver mis promos gratis →
          </Link>
          <p className="mt-4 text-sm text-orange-200">¿Ya tenés cuenta? <Link href="/login" className="underline font-bold">Ingresá acá</Link></p>
        </div>
      </section>

      {/* ── Footer ── */}
      <footer className="bg-[#1E3A5F] text-white py-12">
        <div className="max-w-6xl mx-auto px-4 grid sm:grid-cols-4 gap-8">
          <div>
            <p className="font-black text-lg mb-3">PromoAR</p>
            <p className="text-sm text-blue-200 leading-relaxed">
              El agregador de promos bancarias más completo de Argentina.
            </p>
            <div className="flex items-center gap-3 mt-4">
              <a href="https://www.instagram.com/promoar.com.ar" target="_blank" rel="noopener noreferrer"
                aria-label="Instagram"
                className="w-9 h-9 rounded-xl bg-white/10 flex items-center justify-center hover:bg-white/20 transition-colors">
                📷
              </a>
              <a href="https://wa.me/541173691613" target="_blank" rel="noopener noreferrer"
                aria-label="WhatsApp"
                className="w-9 h-9 rounded-xl bg-white/10 flex items-center justify-center hover:bg-white/20 transition-colors">
                💬
              </a>
            </div>
          </div>
          <div>
            <p className="font-bold text-sm uppercase tracking-widest text-blue-300 mb-3">App</p>
            <ul className="space-y-2 text-sm text-blue-200">
              <li><Link href="/promos/explorar" className="hover:text-white transition-colors">Ver promos</Link></li>
              <li>
                <Link href="/ahorro-interactivo" className="hover:text-white transition-colors flex items-center gap-1.5">
                  <span>Comparadores de ahorro</span>
                  <span className="text-[9px] bg-[#D94F2B] text-white font-black px-1.5 py-0.5 rounded-full">Nuevo</span>
                </Link>
              </li>
              <li><Link href="/finanzas" className="hover:text-white transition-colors">Tasas</Link></li>
              <li><Link href="/perfil" className="hover:text-white transition-colors">Mi perfil</Link></li>
            </ul>
          </div>
          <div>
            <p className="font-bold text-sm uppercase tracking-widest text-blue-300 mb-3">Empresa</p>
            <ul className="space-y-2 text-sm text-blue-200">
              <li><Link href="/quienes-somos" className="hover:text-white transition-colors">Quiénes somos</Link></li>
              <li><Link href="/contacto" className="hover:text-white transition-colors">Contacto</Link></li>
            </ul>
          </div>
          <div>
            <p className="font-bold text-sm uppercase tracking-widest text-blue-300 mb-3">Legal</p>
            <ul className="space-y-2 text-sm text-blue-200">
              <li><Link href="/privacidad" className="hover:text-white transition-colors">Privacidad</Link></li>
              <li><Link href="/terminos" className="hover:text-white transition-colors">Términos y Condiciones</Link></li>
            </ul>
          </div>
        </div>
        <div className="max-w-6xl mx-auto px-4 mt-8 pt-6 border-t border-white/10 text-xs text-blue-300 text-center">
          © {new Date().getFullYear()} PromoAR. Las promociones son provistas por cada entidad financiera. Verificá vigencia y condiciones antes de usar.
        </div>
      </footer>

    </div>
  )
}
