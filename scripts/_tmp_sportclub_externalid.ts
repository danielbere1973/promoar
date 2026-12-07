import { PrismaClient } from '@prisma/client';
const prisma = new PrismaClient();

async function main() {
  const promos = await prisma.promo.findMany({
    where: { requirements: { some: { wallet: { slug: 'sportclub' } } }, externalId: { not: null } },
    select: { externalId: true },
    take: 500,
  });
  console.log('total con externalId:', promos.length);
  console.log(promos.slice(0, 20).map(p => p.externalId));

  const reintegro = await prisma.promoRequirement.count({ where: { wallet: { slug: 'sportclub' }, discountType: 'PERCENTAGE_REINTEGRO' } });
  console.log('reintegro count:', reintegro);

  const nullValidUntil = await prisma.promo.count({ where: { requirements: { some: { wallet: { slug: 'sportclub' } } }, validUntil: null } });
  console.log('sin validUntil:', nullValidUntil);

  const distinctValidUntil = await prisma.promo.groupBy({
    by: ['validUntil'],
    where: { requirements: { some: { wallet: { slug: 'sportclub' } } } },
    _count: true,
  });
  console.log('distinct validUntil:', JSON.stringify(distinctValidUntil, null, 2));

  const total = await prisma.promo.count({ where: { requirements: { some: { wallet: { slug: 'sportclub' } } } } });
  console.log('total promos sportclub:', total);
}

main().finally(() => prisma.$disconnect());
