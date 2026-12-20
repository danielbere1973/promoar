// lib/scrapers/farmacity.ts
// Scraper de Farmacity (medios de pago) — a diferencia de los scrapers bancarios
// (storeName fijo, N comercios), acá storeName está fijo en "Farmacity" y lo que
// varía por bloque es el banco/tarjeta/billetera. Lógica compartida con Simplicity
// (mismo VTEX IO app "payment-methods") en pharmacyPaymentMethods.ts.

import { makePharmacyPaymentMethodsScraper } from './pharmacyPaymentMethods';

export const FarmacityScraper = makePharmacyPaymentMethodsScraper({
  name: 'Farmacity',
  url: 'https://www.farmacity.com/farmacity/medios-de-pago',
  storeName: 'Farmacity',
  categoria: 'Farmacias',
  classPrefix: 'farmacityar-payment-methods-0-x',
  // Coinag: excluido a pedido explícito de Pablo (baja popularidad), no se carga
  // como Bank/Wallet en la DB.
  excludedBanks: ['coinag'],
});
