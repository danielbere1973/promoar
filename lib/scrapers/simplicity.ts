// lib/scrapers/simplicity.ts
// Scraper de Simplicity (medios de pago) — mismo VTEX IO app "payment-methods"
// que Farmacity, solo cambia el prefijo de clase CSS / URL / nombre de comercio.
// Lógica compartida en pharmacyPaymentMethods.ts.

import { makePharmacyPaymentMethodsScraper } from './pharmacyPaymentMethods';

export const SimplicityScraper = makePharmacyPaymentMethodsScraper({
  name: 'Simplicity',
  url: 'https://www.simplicity.com.ar/medios-de-pago',
  storeName: 'Simplicity',
  categoria: 'Farmacias',
  classPrefix: 'simplicityar-payment-methods-0-x',
  // Coinag: excluido a pedido explícito de Pablo (baja popularidad), no se carga
  // como Bank/Wallet en la DB.
  excludedBanks: ['coinag'],
});
