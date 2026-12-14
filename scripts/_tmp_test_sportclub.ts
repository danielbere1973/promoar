import { SportClubScraper } from '../lib/scrapers/sportclub';

async function main() {
  const promos = await SportClubScraper.run();
  console.log(`\nTotal promos: ${promos.length}`);
  console.log('Sample (first 3):');
  console.log(JSON.stringify(promos.slice(0, 3), null, 2));
  const withBadCategoria = promos.filter(p => !p.categoria).length;
  console.log(`\nSin categoria: ${withBadCategoria}`);
  const uniqueExternalIds = new Set(promos.map(p => p.externalId)).size;
  console.log(`Unique externalId: ${uniqueExternalIds} / ${promos.length}`);
}

main().catch(e => { console.error(e); process.exit(1); });
