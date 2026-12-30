import { unstable_cache } from 'next/cache'
import { prisma } from '@/lib/prisma'
import { PROMOS_PUBLIC_TAG } from '@/lib/cache/promosCache'
import { PRIORITY_CATEGORY_SLUGS } from '@/app/promos/categoria/[categoria]/page'

// Tira de enlaces internos reales (<a href>) hacia las páginas pilar de
// categoría (/promos/categoria/[categoria]) — sin esto, Googlebot nunca
// descubre esas páginas por link interno, solo por sitemap (más lento y
// menos señal de relevancia). Server component liviano, sin JS de cliente,
// para no interferir con el filtrado client-side de /promos/explorar ni
// con la Home v2 (ninguna de las dos linkea hoy a estas páginas).
const getCachedPriorityCategories = unstable_cache(
  async () => prisma.category.findMany({
    where: { slug: { in: PRIORITY_CATEGORY_SLUGS } },
    select: { name: true, slug: true, icon: true },
  }),
  ['category-pillar-links-priority'],
  { tags: [PROMOS_PUBLIC_TAG], revalidate: 21600 },
)

export default async function CategoryPillarLinks() {
  const categories = await getCachedPriorityCategories()
  const ordered = PRIORITY_CATEGORY_SLUGS
    .map(slug => categories.find(c => c.slug === slug))
    .filter((c): c is NonNullable<typeof c> => !!c)

  if (ordered.length === 0) return null

  return (
    <nav aria-label="Promos por rubro" className="max-w-5xl mx-auto px-6 pt-8">
      <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wide mb-3">
        Promos por rubro
      </p>
      <div className="flex flex-wrap gap-x-5 gap-y-2">
        {ordered.map(c => (
          <a
            key={c.slug}
            href={`/promos/categoria/${c.slug}`}
            className="flex items-center gap-1.5 text-xs text-slate-400 hover:text-white transition-colors"
          >
            <span aria-hidden="true">{c.icon}</span>
            {c.name}
          </a>
        ))}
      </div>
    </nav>
  )
}
