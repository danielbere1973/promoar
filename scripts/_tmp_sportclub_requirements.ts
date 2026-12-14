import { PrismaClient } from '@prisma/client';
const prisma = new PrismaClient();

async function main() {
  const promos = await prisma.promo.findMany({
    where: { requirements: { some: { wallet: { slug: 'sportclub' } } } },
    select: {
      id: true, title: true, description: true, sourceText: true, sourceUrl: true, externalId: true,
      validDays: true, validUntil: true, category: { select: { name: true } },
      requirements: { select: { discountType: true, discountValue: true, paymentChannel: true, cardType: true } },
      commerce: { select: { name: true, logoUrl: true } },
    },
    take: 15,
  });
  for (const p of promos) {
    console.log(JSON.stringify(p, null, 2));
  }

  const discountTypes = await prisma.promoRequirement.groupBy({
    by: ['discountType', 'paymentChannel'],
    where: { wallet: { slug: 'sportclub' } },
    _count: true,
  });
  console.log('\nDiscount types + channels:', JSON.stringify(discountTypes, null, 2));

  const cats = await prisma.promo.groupBy({
    by: ['categoryId'],
    where: { requirements: { some: { wallet: { slug: 'sportclub' } } } },
    _count: true,
  });
  console.log('\nCategoryId counts:', JSON.stringify(cats, null, 2));
}

main().finally(() => prisma.$disconnect());
