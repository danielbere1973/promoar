// lib/scrapers/pharmacyPaymentMethods.ts
// Lógica compartida por los scrapers de cadenas de farmacias que usan el mismo
// VTEX IO app "payment-methods" (Farmacity, Simplicity) — misma estructura de
// DOM, solo cambia el prefijo de clase CSS, la URL y el nombre del comercio.

import { chromium } from 'playwright';
import { ScrapedPromo, Scraper } from './types';
import {
  extractValidDays,
  extractCap,
  extractCardNetworks,
  extractWallets,
  dedup,
  detectSalesChannel,
} from './bank-helpers';

interface BankBlock {
  bankName: string;
  descriptions: string[];
}

interface PharmacyConfig {
  name: string;
  url: string;
  storeName: string;
  categoria: string;
  classPrefix: string; // ej. 'farmacityar-payment-methods-0-x', 'simplicityar-payment-methods-0-x'
  excludedBanks?: string[]; // nombres (o substrings, case-insensitive) de bloques a descartar
}

async function fetchBankBlocks(cfg: PharmacyConfig): Promise<BankBlock[]> {
  const browser = await chromium.launch({
    headless: false,
    ...(process.env.PLAYWRIGHT_EXECUTABLE_PATH ? { executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH } : {}),
  });
  try {
    const page = await browser.newPage();
    await page.goto(cfg.url, { waitUntil: 'load', timeout: 30000 });
    await page.waitForTimeout(6000);

    const blocks = await page.evaluate((prefix: string) => {
      const els = Array.from(document.querySelectorAll(`.${prefix}-bank`));
      return els.map((el) => {
        const titleEl = el.querySelector(`.${prefix}-bank-header__title`);
        const bankName = titleEl?.textContent?.trim() ?? '';
        const descEls = Array.from(el.querySelectorAll(`.${prefix}-bank-description`));
        const descriptions = descEls
          .map((d) => d.textContent?.trim() ?? '')
          .filter((t) => t.length > 0);
        return { bankName, descriptions };
      });
    }, cfg.classPrefix);

    const excluded = cfg.excludedBanks ?? [];
    return blocks.filter((b) =>
      b.bankName &&
      b.descriptions.length > 0 &&
      !excluded.some((ex) => b.bankName.toLowerCase().includes(ex.toLowerCase()))
    );
  } finally {
    await browser.close();
  }
}

function descriptionToScraped(cfg: PharmacyConfig, bankName: string, text: string): ScrapedPromo[] {
  const validDays = extractValidDays(text);
  const cap = extractCap(text);
  const cardNetworks = extractCardNetworks(text);
  const walletNames = extractWallets(text);
  const salesChannel = detectSalesChannel(text);

  const base: Partial<ScrapedPromo> = {
    storeName: cfg.storeName,
    categoria: cfg.categoria,
    description: text,
    sourceText: text,
    sourceUrl: cfg.url,
    validDays,
    cap: cap ?? null,
    capPeriod: cap ? 'MONTHLY' : null,
    bankNames: [bankName],
    cardNetworks: cardNetworks.length > 0 ? cardNetworks : undefined,
    walletNames: walletNames.length > 0 ? walletNames : undefined,
    paymentChannel: 'ANY',
    salesChannel: salesChannel ?? null,
  };

  const promos: ScrapedPromo[] = [];

  const pctMatch = text.match(/(\d+(?:[.,]\d+)?)\s*%/);
  if (pctMatch) {
    const pct = parseFloat(pctMatch[1].replace(',', '.'));
    const isReintegro = /reintegro|reembolso|ahorro/i.test(text);
    promos.push({
      ...base,
      title: `${pct}% ${isReintegro ? 'reintegro' : 'descuento'} – ${bankName}`,
      discount: String(pct),
      discountType: isReintegro ? 'PERCENTAGE_REINTEGRO' : 'PERCENTAGE_DESCUENTO',
    } as ScrapedPromo);
  }

  if (!pctMatch) {
    const fixedMatch = text.match(/\$\s*([\d.,]+)\s*(?:de\s+)?(?:descuento|reintegro|ahorro)/i);
    if (fixedMatch) {
      const amount = parseFloat(fixedMatch[1].replace(/\./g, '').replace(',', '.'));
      promos.push({
        ...base,
        title: `$${amount} de descuento – ${bankName}`,
        discount: String(amount),
        discountType: 'FIXED_AMOUNT',
      } as ScrapedPromo);
    }
  }

  const cuotasMatch = text.match(/(\d+)\s+cuotas?\s+sin\s+inter[eé]s/i);
  if (cuotasMatch) {
    const cuotas = parseInt(cuotasMatch[1]);
    promos.push({
      ...base,
      title: `${cuotas} cuotas sin interés – ${bankName}`,
      discount: String(cuotas),
      discountType: 'CUOTAS_SIN_INTERES',
      cap: null,
      capPeriod: null,
    } as ScrapedPromo);
  }

  return promos;
}

export function makePharmacyPaymentMethodsScraper(cfg: PharmacyConfig): Scraper {
  return {
    name: cfg.name,
    async run(): Promise<ScrapedPromo[]> {
      const blocks = await fetchBankBlocks(cfg);
      const all: ScrapedPromo[] = [];
      for (const block of blocks) {
        for (const desc of block.descriptions) {
          all.push(...descriptionToScraped(cfg, block.bankName, desc));
        }
      }
      return dedup(all);
    },
  };
}
