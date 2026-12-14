// SportClub Scraper
// API JSON pública de beneficios para socios SportClub, sin WAF — ~5000 beneficios.
// api-beneficios.prod.sportclub.com.ar/api/beneficios?page=N (5 items por página fijo,
// confirmado totalPages≈1003 el 30/11/2026). No requiere tarjeta/banco: es un club de
// socios, el beneficio se canjea presentando el carnet/app — se modela como Wallet
// "Sportclub" (slug sportclub, ya existente en la DB), igual patrón que Clarín 365.
import { Scraper, ScrapedPromo } from './types';
import { detectCategoria } from './bank-helpers';

const API_BASE = 'https://api-beneficios.prod.sportclub.com.ar/api/beneficios';
const SITE_URL = 'https://beneficios.sportclub.com.ar/';
const WALLET_NAME = 'Sportclub';

const HEADERS = {
  'Accept': 'application/json',
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
  'Referer': SITE_URL,
  'Origin': 'https://beneficios.sportclub.com.ar',
};

// CategoriaGeneral.nombre (API) → categoría PromoAR
const CATEGORY_MAP: Record<string, string> = {
  'moda': 'Indumentaria',
  'gastronomia': 'Gastronomía',
  'salud-y-cuidado-personal': 'Salud y Belleza',
  'turismo': 'Viajes y Turismo',
  'entretenimiento': 'Entretenimiento',
  'hogar': 'Hogar',
  'rodados': 'Automotores',
  'deportes': 'Deportes',
  'otros': 'Otros',
};

function normalize(s: string): string {
  return (s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
}

function mapCategoria(categoriaGeneralNombre: string, comercio: string, descripcion: string): string {
  const mapped = CATEGORY_MAP[normalize(categoriaGeneralNombre)];
  if (mapped) return mapped;
  return detectCategoria(`${comercio} ${descripcion}`) || 'Otros';
}

// medios_pago (API) → paymentChannel del proyecto
function mapPaymentChannel(mediosPago: string[]): ScrapedPromo['paymentChannel'] {
  const medios = (mediosPago || []).map(m => normalize(m));
  if (medios.length === 0) return 'ANY';
  const hasTarjeta = medios.includes('tarjeta');
  const hasTransferencia = medios.includes('transferencia');
  const hasEfectivoOVirtual = medios.includes('efectivo') || medios.includes('virtual');
  if (hasTarjeta && !hasTransferencia && !hasEfectivoOVirtual) return 'TARJETA_FISICA';
  if (hasTransferencia && !hasTarjeta && !hasEfectivoOVirtual) return 'TRANSFERENCIA';
  return 'ANY';
}

function mapDiscountType(tipoPromocion: string): string {
  return normalize(tipoPromocion) === 'reintegro' ? 'PERCENTAGE_REINTEGRO' : 'PERCENTAGE_DESCUENTO';
}

// Dium (API: lunes..domingo booleanos) → bitmask del proyecto (bit0=domingo..bit6=sábado)
function mapValidDays(dium: any): number {
  if (!dium) return 127;
  const bits: Array<[string, number]> = [
    ['domingo', 0], ['lunes', 1], ['martes', 2], ['miercoles', 3],
    ['jueves', 4], ['viernes', 5], ['sabado', 6],
  ];
  let mask = 0;
  for (const [key, bit] of bits) {
    if (dium[key]) mask |= 1 << bit;
  }
  return mask > 0 ? mask : 127;
}

// Vencimiento: el club no fija una fecha dura por beneficio en la práctica (vencimiento
// casi siempre null); se usa un marcador rodante "fin del día de hoy" en vez de null
// para que el job de expiración lo vaya refrescando con cada corrida del scraper.
function computeValidUntil(vencimiento: string | null): string {
  if (vencimiento) {
    const d = new Date(vencimiento);
    if (!isNaN(d.getTime())) return d.toISOString();
  }
  const now = new Date();
  const endOfDayAr = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1, 2, 59, 59));
  return endOfDayAr.toISOString();
}

interface SportclubPromocion {
  id: number;
  medios_pago: string[];
  tipo_promocion: string;
  porcentaje: number;
  informacion_adicional?: string;
}

interface SportclubBeneficio {
  id: number;
  comercio: string;
  descripcion: string;
  aclaratoria?: string;
  archivado: boolean;
  vencimiento: string | null;
  CategoriaGeneral?: { nombre: string };
  Dium?: any;
  Imagens?: Array<{ url: string }>;
  promociones?: SportclubPromocion[];
}

async function fetchPage(page: number): Promise<{ beneficios: SportclubBeneficio[]; totalPages: number }> {
  const res = await fetch(`${API_BASE}?page=${page}`, { headers: HEADERS });
  if (!res.ok) throw new Error(`HTTP ${res.status} en page=${page}`);
  const data = await res.json();
  return {
    beneficios: data?.body?.beneficios ?? [],
    totalPages: data?.body?.totalPages ?? 0,
  };
}

function parseBeneficio(item: SportclubBeneficio): ScrapedPromo[] {
  if (item.archivado) return [];
  const comercio = (item.comercio || '').trim();
  if (!comercio) return [];

  const categoria = mapCategoria(item.CategoriaGeneral?.nombre ?? '', comercio, item.descripcion ?? '');
  const validDays = mapValidDays(item.Dium);
  const validUntil = computeValidUntil(item.vencimiento);
  const storeLogoUrl = item.Imagens?.[0]?.url;
  const description = item.descripcion || item.aclaratoria || comercio;

  const promos: ScrapedPromo[] = [];
  for (const promo of item.promociones ?? []) {
    const value = Number(promo.porcentaje);
    if (!value || value <= 0) continue;

    promos.push({
      storeName: comercio,
      storeLogoUrl,
      title: `${value}% descuento – ${comercio}`,
      description,
      sourceText: `${item.descripcion ?? ''} ${item.aclaratoria ?? ''} ${promo.informacion_adicional ?? ''}`.trim(),
      sourceUrl: SITE_URL,
      externalId: `sportclub-${item.id}-${promo.id}`,
      discount: String(value),
      discountType: mapDiscountType(promo.tipo_promocion),
      validDays,
      validUntil,
      paymentChannel: mapPaymentChannel(promo.medios_pago),
      walletNames: [WALLET_NAME],
      bankNames: [],
      cardNetworks: [],
      categoria,
    } as ScrapedPromo);
  }
  return promos;
}

export const SportClubScraper: Scraper = {
  name: 'SportClub',

  async run(): Promise<ScrapedPromo[]> {
    console.log('[SportClub] Iniciando scraper...');
    const allPromos: ScrapedPromo[] = [];

    try {
      const first = await fetchPage(1);
      allPromos.push(...first.beneficios.flatMap(parseBeneficio));
      const totalPages = first.totalPages || 1;
      console.log(`[SportClub] totalPages=${totalPages}`);

      for (let page = 2; page <= totalPages; page++) {
        const { beneficios } = await fetchPage(page);
        allPromos.push(...beneficios.flatMap(parseBeneficio));
        if (page % 50 === 0) console.log(`[SportClub] página ${page}/${totalPages} — ${allPromos.length} promos acumuladas`);
        await new Promise(r => setTimeout(r, 80));
      }
    } catch (err) {
      console.error('[SportClub] Error durante scraping:', err);
    }

    console.log(`[SportClub] Total: ${allPromos.length} promo(s) extraída(s)`);
    return allPromos;
  },
};
