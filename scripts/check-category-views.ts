import { prisma } from '../lib/prisma'

// Consulta rápida de los contadores de app/api/track/category-view. Uso:
//   npx tsx scripts/check-category-views.ts petshops
//   npx tsx scripts/check-category-views.ts        (todas las categorías con datos)
async function main() {
  const filterSlug = process.argv[2]

  const rows = await prisma.siteConfig.findMany({
    where: {
      key: {
        startsWith: 'category_view_',
        endsWith: '_total',
      },
      ...(filterSlug ? { key: { contains: `category_view_${filterSlug}_total` } } : {}),
    },
  })

  if (rows.length === 0) {
    console.log('Sin datos todavía (el contador arranca desde que se deployó CategoryViewTracker).')
    return
  }

  const parsed = rows
    .map((r) => ({
      slug: r.key.replace(/^category_view_/, '').replace(/_total$/, ''),
      views: parseInt(r.value) || 0,
    }))
    .sort((a, b) => b.views - a.views)

  console.log('Vistas acumuladas por categoría (detalle de promo):')
  for (const r of parsed) {
    console.log(`  ${r.slug.padEnd(25)} ${r.views}`)
  }
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect())
