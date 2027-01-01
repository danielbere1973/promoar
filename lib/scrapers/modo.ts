import axios from 'axios';
import { Scraper, ScrapedPromo, CardNetworkWithType } from './types';

const SLOTS_API = 'https://www.modo.com.ar/promos/api/rewards/slots';
const PROMO_BASE_URL = 'https://www.modo.com.ar/promos';

const SLOTS = [
  'web-modo-hub-carrousel_principal',
  'web-modo-hub-destacadas',
  'web-modo-hub-supermercados',
  'web-modo-hub-exclusivas-online',
  'web-modo-hub-promos-financiacion',
  'web-modo-hub-mas-promos',
].join(',');

// ─── Mapas de categorías MODO ─────────────────────────────────────────────────

// Subcategoría es el criterio más específico
const MODO_SUBCAT_MAP: Record<string, string> = {
  '43': 'Supermercados',
  '34': 'Supermercados',
  '26': 'Supermercados',
  '13': 'Gastronomía',
  '14': 'Gastronomía',
  '12': 'Gastronomía',
  '30': 'Gastronomía',
  '46': 'Gastronomía',
  '47': 'Gastronomía',
  '44': 'Gastronomía',
  '45': 'Gastronomía',
  '17': 'Gastronomía',
  '27': 'Gastronomía',
  '29': 'Heladerías',
  '35': 'Indumentaria',
  '38': 'Indumentaria',
  '48': 'Indumentaria',
  '49': 'Indumentaria',
  '16': 'Farmacias',
  '37': 'Salud y Belleza',
  '8':  'Salud y Belleza',
  '33': 'Salud y Belleza',
  '50': 'Salud y Belleza',
  '32': 'Salud y Belleza',
  '28': 'Combustible',
  '22': 'Deportes',
  '25': 'Hogar',
  '19': 'Hogar',
  '51': 'Hogar',
  '42': 'Hogar',
  '3':  'Hogar',
  '4':  'Hogar',
  '39': 'Hogar',
  '10': 'Hogar',
  '5':  'Automotores',
  '53': 'Automotores',
  '52': 'Automotores',
  '56': 'Mascotas',
  '40': 'Mascotas',
  '36': 'Tecnología',
  '41': 'Tecnología',
  '15': 'Jugueterías',
  '20': 'Librerías',
  '23': 'Librerías',
  '58': 'Entretenimiento',
  '9':  'Entretenimiento',
  '31': 'Viajes y Turismo',
  '57': 'Viajes y Turismo',
  '7':  'Transporte',
  '18': 'Otros',
  '24': 'Otros',
  '1':  'Otros',
  '2':  'Otros',
  '6':  'Otros',
  '11': 'Otros',
  '21': 'Otros',
  '54': 'Otros',
  '55': 'Otros',
};

// Fallback por map_category
const MODO_CAT_MAP: Record<string, string> = {
  '1':  'Supermercados',
  '2':  'Gastronomía',
  '3':  'Indumentaria',
  '4':  'Farmacias',
  '5':  'Combustible',
  '6':  'Deportes',
  '7':  'Hogar',
  '8':  'Automotores',
  '10': 'Tecnología',
  '11': 'Hogar',
  '12': 'Mascotas',
  '13': 'Jugueterías',
  '14': 'Entretenimiento',
  '15': 'Otros',
};

// ─── Interfaces ───────────────────────────────────────────────────────────────

interface ContentRow { text: string; type?: string; icon?: string; extra_data?: any[] }

interface ModoCard {
  id: string;
  slug: string;
  title: string;
  short_description: string;
  where: string;
  start_date: string;
  stop_date: string;
  days_of_week: string;
  payment_flow: string;      // "online" | "instore" | "trip"
  trigger_type: string;      // "qr" | "nfc" | "qr_nfc" | "app" | ...
  status: string;
  calculated_status: string;
  search_tags: string;
  promo_id: string;
  discount_info: string;
  minimum_amount: number;
  banks: string[];
  credit_list: string[] | null;
  debit_list: string[] | null;
  trigger_params?: {
    apply_to_credit?: boolean;
    apply_to_debit?: boolean;
    credit_list?: string[];
    debit_list?: string[];
    payment_type?: string[];   // ["qr"], ["nfc"], ["qr","nfc"], ...
  };
  categories_whitelist?: {
    categories: Array<{ map_category: number; sub_categories: number[] }>;
  };
  content: { row: ContentRow[] };
}

interface ModoApiResponse {
  data: { cards: ModoCard[] };
  metadata?: { pagination?: { page: number; page_results: number; total_pages: number; total_results: number } };
}

type ModoPaymentChannel = 'QR' | 'NFC' | 'DINERO_EN_CUENTA' | 'TARJETA_FISICA' | 'ANY';

interface CapDetails {
  cap: number | null;
  capUnlimited: boolean;
  capPeriod: 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'PER_TRANSACTION' | null;
  banks: Array<{ name: string; bcraCode?: string }>;
  cardNetworks: CardNetworkWithType[];
  paymentChannels: ModoPaymentChannel[];  // puede ser [QR, NFC] simultáneamente
  legalText: string;
  extraStoreNames?: string[];
  minPurchase: number | null;
  stackable: boolean | null;  // desde el texto legal de la página de detalle (más confiable que conditionsText de la API de listado)
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

const DAY_CHAR_TO_BIT: Record<string, number> = {
  D: 1 << 0, L: 1 << 1, M: 1 << 2, X: 1 << 3,
  J: 1 << 4, V: 1 << 5, S: 1 << 6,
};

function parseDaysOfWeek(raw: string | null | undefined): number {
  if (!raw) return 127;
  let mask = 0;
  for (const ch of raw.toUpperCase()) {
    if (DAY_CHAR_TO_BIT[ch] !== undefined) mask |= DAY_CHAR_TO_BIT[ch];
  }
  return mask || 127;
}

function normStr(s: string) {
  return (s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
}

function detectModoCategory(card: ModoCard): string | undefined {
  const cats = card.categories_whitelist?.categories ?? [];
  for (const c of cats) {
    for (const subId of (c.sub_categories ?? [])) {
      const mapped = MODO_SUBCAT_MAP[String(subId)];
      if (mapped) return mapped;
    }
    const mapped = MODO_CAT_MAP[String(c.map_category)];
    if (mapped) return mapped;
  }
  return undefined;
}

function extractNetworks(card: ModoCard): Array<{ network: string; type: 'CREDIT' | 'DEBIT' | null }> {
  const result: Array<{ network: string; type: 'CREDIT' | 'DEBIT' | null }> = [];
  const nameMap: Record<string, string> = {
    visa: 'Visa', master: 'Mastercard', mastercard: 'Mastercard',
    amex: 'American Express Banco', 'american express': 'American Express Banco',
    cabal: 'Cabal', maestro: 'Maestro', naranja: 'Naranja X',
  };
  for (const n of card.credit_list ?? []) {
    if (!n) continue;
    const network = nameMap[n.toLowerCase()];
    if (network) result.push({ network, type: 'CREDIT' });
  }
  for (const n of card.debit_list ?? []) {
    if (!n) continue;
    const network = nameMap[n.toLowerCase()];
    if (network) result.push({ network, type: 'DEBIT' });
  }
  return result;
}

function extractDiscount(card: ModoCard): Array<{ value: number; type: string }> {
  const raw: Array<{ value: number; type: string }> = [];
  const sources = [card.discount_info, card.title, card.short_description].filter(Boolean);

  for (const text of sources) {
    const pctMatch = text.match(/(\d+(?:\.\d+)?)\s*%/);
    if (pctMatch) {
      const value = parseFloat(pctMatch[1]);
      const type = /reintegro|cashback|devoluc|extra|adicional/i.test(text)
        ? 'PERCENTAGE_REINTEGRO' : 'PERCENTAGE_DESCUENTO';
      raw.push({ value, type });
    }
    const cuotasMatch = text.match(/(\d+)\s*(?:cuotas?\s+sin\s+inter[eé]s|CSI)/i);
    if (cuotasMatch) raw.push({ value: parseInt(cuotasMatch[1]), type: 'CUOTAS_SIN_INTERES' });
  }

  // Fallback: extraer desde slug cuando los campos principales no tienen descuento
  // Patrones: "30off", "30-off", "12csi", "12-csi", "10-comercio-banco-mes26" (número al inicio)
  if (raw.length === 0) {
    const slugOff = card.slug.match(/(?:^|-)(\d+)-?off(?:-|$)/i);
    if (slugOff) raw.push({ value: parseInt(slugOff[1]), type: 'PERCENTAGE_DESCUENTO' });
    const slugCsi = card.slug.match(/(?:^|-)(\d+)-?csi(?:-|$)/i);
    if (slugCsi) raw.push({ value: parseInt(slugCsi[1]), type: 'CUOTAS_SIN_INTERES' });
    // Patrón "N-comercio-banco": número al inicio del slug seguido de letra (ej: "10-simmons-credicoop").
    // Excluye prefijos tipo fecha (AAMM, ej. "2608-") que encabezan la mayoría de los slugs de Macro.
    if (raw.length === 0) {
      const slugLeading = card.slug.match(/^(\d+)-[a-z]/i);
      if (slugLeading) {
        const v = parseInt(slugLeading[1]);
        if (v > 0 && v <= 100) raw.push({ value: v, type: 'PERCENTAGE_DESCUENTO' });
      }
    }
    // Patrón "comercio-N" al final del slug sin sufijo "off"/"csi" explícito
    // (ej: "2608-macro-casadeesteban-30", "...-autoservicioperrone-10"). Último
    // recurso: solo corre si nada anterior matcheó.
    if (raw.length === 0) {
      const slugTrailing = card.slug.match(/-(\d{1,2})$/);
      if (slugTrailing) {
        const v = parseInt(slugTrailing[1]);
        if (v > 0 && v <= 100) raw.push({ value: v, type: 'PERCENTAGE_DESCUENTO' });
      }
    }
  }

  // Deduplicar: REINTEGRO gana sobre DESCUENTO para mismo valor
  const pctMap = new Map<number, string>();
  const cuotasSet = new Set<number>();
  const result: Array<{ value: number; type: string }> = [];

  for (const d of raw) {
    if (d.type === 'CUOTAS_SIN_INTERES') {
      if (!cuotasSet.has(d.value)) { cuotasSet.add(d.value); result.push(d); }
    } else {
      if (!pctMap.has(d.value)) pctMap.set(d.value, d.type);
      else if (d.type === 'PERCENTAGE_REINTEGRO') pctMap.set(d.value, 'PERCENTAGE_REINTEGRO');
    }
  }
  for (const [value, type] of pctMap) result.push({ value, type });
  return result;
}

type CardTier = 'CLASSIC' | 'GOLD' | 'PLATINUM' | 'SIGNATURE' | 'BLACK' | 'INFINITE' | 'EMINENT' | 'SELECTA';

function extractCardTier(card: ModoCard): CardTier | null {
  // Buscar en slug, search_tags, título y content (legales)
  const contentText = card.content?.row?.map(r => r.text).filter(Boolean).join(' ') ?? '';
  const text = normStr([card.slug, card.search_tags, card.title, card.short_description, contentText].join(' '));

  // Orden importante: más restrictivo primero para evitar que "gold" matchee "gold infinite"
  if (text.includes('infinite')) return 'INFINITE';
  if (text.includes('signature')) return 'SIGNATURE';
  if (text.includes('platinum')) return 'PLATINUM';
  if (text.includes('black')) return 'BLACK';
  if (text.includes('eminent')) return 'EMINENT';
  if (text.includes('selecta')) return 'SELECTA';
  if (text.includes('gold')) return 'GOLD';
  if (text.includes('classic')) return 'CLASSIC';
  return null;
}

function extractStoreName(card: ModoCard): string {
  const where = card.where?.trim() || '';
  // "where" basura (ej. ".", "-", solo puntuación/dígitos) no debe tratarse como
  // nombre de comercio real — sin este chequeo, extractStoreName lo devolvía tal
  // cual (no es "genérico" según las palabras clave de abajo ni está vacío), y
  // ese nombre de 1 carácter generaba un slug vacío en toSlug() que colapsaba
  // comercios no relacionados en un único Commerce fantasma (ver CLAUDE.md).
  const isJunk = where.length < 3 || !/[A-Za-zÁ-ÿ]{2,}/.test(where);
  const isGeneric = isJunk || /consultar|adheridos|locales|tienda online/i.test(normStr(where)) || !where;

  if (!isGeneric) return where;

  const titleMatch = card.title.match(/\ben\s+([A-Za-zÁ-ÿ\s&,]+?)(?:\s*[·\-\d%]|$)/i);
  if (titleMatch?.[1]?.trim()) return titleMatch[1].trim();

  const descRows = card.content?.row?.map(r => r.text).filter(Boolean) || [];
  const descMatch = descRows.join(' ').match(/^([^·\-\d%·\n]{3,40}?)(?:\s*·|\s*-|\s*\d)/);
  if (descMatch?.[1]?.trim()) return descMatch[1].trim();

  return 'MODO';
}

// ─── Fetch individual promo (solo cap + bcra_code de bancos) ──────────────────

function sleep(ms: number) {
  return new Promise(r => setTimeout(r, ms));
}

async function getWithRetry(url: string, headers: Record<string, string>, timeout: number, maxRetries = 3) {
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await axios.get(url, { headers, timeout });
    } catch (e: any) {
      const status = e?.response?.status;
      if (status === 429 && attempt < maxRetries) {
        const retryAfterHeader = e.response.headers?.['retry-after'];
        const retryAfterMs = retryAfterHeader ? parseFloat(retryAfterHeader) * 1000 : NaN;
        const backoffMs = !isNaN(retryAfterMs) ? retryAfterMs : 1000 * 2 ** attempt;
        console.log(`[MODO] 429 en ${url}, reintentando en ${backoffMs}ms (intento ${attempt + 1}/${maxRetries})`);
        await sleep(backoffMs);
        continue;
      }
      throw e;
    }
  }
  throw new Error('unreachable');
}

async function fetchCapAndBanks(promoUrl: string, slug: string): Promise<CapDetails> {
  const result: CapDetails = { cap: null, capUnlimited: false, capPeriod: null, banks: [], cardNetworks: [], paymentChannels: [], legalText: '', minPurchase: null, stackable: null };
  try {
    const { data: html } = await getWithRetry(promoUrl, { 'User-Agent': 'Mozilla/5.0', 'Accept': 'text/html' }, 10000);

    // Prioridad: cap_amount_period (mensual) > cap_amount (genérico) > cap_transaction (por transacción)
    const capPeriodMatch    = html.match(/\\"cap_amount_period\\":\s*(\d+(?:\.\d+)?)/);
    const capAmountMatch    = html.match(/\\"cap_amount\\":\s*(\d+(?:\.\d+)?)/);
    const capTransMatch     = html.match(/\\"cap_transaction\\":\s*(\d+(?:\.\d+)?)/);
    const capPeriodVal      = capPeriodMatch  ? parseFloat(capPeriodMatch[1])  : 0;
    const capAmountVal      = capAmountMatch  ? parseFloat(capAmountMatch[1])  : 0;
    const capTransVal       = capTransMatch   ? parseFloat(capTransMatch[1])   : 0;
    if (capPeriodVal > 0) {
      result.cap = capPeriodVal;
    } else if (capAmountVal > 0) {
      result.cap = capAmountVal;
    } else if (capTransVal > 0) {
      result.cap = capTransVal;
      result.capPeriod = 'PER_TRANSACTION';
    } else if (capPeriodMatch || capAmountMatch || capTransMatch) {
      // Campos presentes pero todos en 0 → sin tope explícito
      result.capUnlimited = true;
    }

    // period_type / cap_period → capPeriod (el rediseño ~09/2026 renombró la key y
    // los valores pasaron de "monthly"/"daily"/"weekly" a "month"/"day"/"week")
    const periodMatch = html.match(/\\"(?:period_type|cap_period)\\":\s*\\"([^"]+)\\"/);
    if (periodMatch) {
      const p = periodMatch[1].toLowerCase();
      if (p === 'daily' || p === 'day') result.capPeriod = 'DAILY';
      else if (p === 'weekly' || p === 'week') result.capPeriod = 'WEEKLY';
      else if (p === 'monthly' || p === 'month') result.capPeriod = 'MONTHLY';
    }

    // Método 1: banks[] con bcra_code (promos de banco único) — legacy, ya no aparece
    // embebido en el HTML desde el rediseño ~09/2026, se mantiene como fallback.
    const banksMatch = html.match(/\\"banks\\":\s*(\[[\s\S]*?\])/);
    if (banksMatch) {
      try {
        const jsonStr = banksMatch[1].replace(/\\"/g, '"').replace(/\\\\/g, '\\');
        const banksArray = JSON.parse(jsonStr);
        for (const bank of banksArray) {
          if (bank.name) result.banks.push({ name: bank.name, bcraCode: bank.bcra_code });
        }
      } catch {}
    }

    // Método 2: name_bank en extra_data (promos multi-banco como ChangoMás)
    // Aparece en card.content.row[N].extra_data cuando hay "Bancos adheridos"
    if (result.banks.length === 0) {
      const nameBankMatches = [...html.matchAll(/\\"name_bank\\":\s*\\"([^"\\]+)\\"/g)];
      for (const m of nameBankMatches) {
        result.banks.push({ name: m[1] });
      }
    }

    // Método 3: endpoint dedicado /api/rewards/v2/benefit/{slug}/banks — desde el
    // rediseño ~09/2026 la lista de bancos ya no viene embebida en el HTML en absoluto
    // (ni banks[] ni name_bank), se carga client-side vía este endpoint. Es la fuente
    // principal ahora; los métodos 1/2 quedan como fallback por si alguna promo vieja
    // todavía la trae embebida.
    if (result.banks.length === 0) {
      try {
        const banksUrl = `${PROMO_BASE_URL}/api/rewards/v2/benefit/${slug}/banks`;
        const { data: banksData } = await getWithRetry(banksUrl, { 'User-Agent': 'Mozilla/5.0', 'Accept': 'application/json' }, 10000);
        for (const bank of banksData?.banks ?? []) {
          if (bank.name) result.banks.push({ name: bank.name, bcraCode: bank.bcra_code });
        }
      } catch (e) {
        console.error(`[MODO] Error fetching banks endpoint for ${slug}:`, e);
      }
    }

    // Medios de pago: paymentMethodListWithTags → cardNetworks con tipo
    // id tiene formato "visa_Crédito_Débito", "american_express_Crédito", etc.
    const MODO_NETWORK_MAP: Record<string, string> = {
      'visa': 'Visa',
      'master': 'Mastercard',
      'american_express': 'American Express',
      'cabal': 'Cabal',
      'diners': 'Diners',
      'dinners_club': 'Diners',
      'confiable': 'Confiable',
      'maestro': 'Maestro',
    };
    const pmIdMatches = [...html.matchAll(/\\"id\\":\s*\\"((?:visa|master|american_express|cabal|diners|dinners_club|confiable|maestro)[^"\\]+)\\"/g)];
    for (const m of pmIdMatches) {
      const parts = m[1].split('_');
      // El nombre de red puede ser de 1 o 2 palabras (american_express)
      const isAmex = m[1].startsWith('american_express');
      const netKey = isAmex ? 'american_express' : parts[0];
      const netName = MODO_NETWORK_MAP[netKey];
      if (!netName) continue;
      const rest = isAmex ? m[1].replace('american_express_', '') : parts.slice(1).join('_');
      const hasCredit = rest.includes('Cr') || rest.includes('cr');
      const hasDebit  = rest.includes('D') && (rest.includes('bito') || rest.includes('ebit'));
      if (hasCredit) result.cardNetworks.push({ network: netName, type: 'CREDIT' });
      if (hasDebit)  result.cardNetworks.push({ network: netName, type: 'DEBIT' });
      if (!hasCredit && !hasDebit) result.cardNetworks.push({ network: netName, type: null });
    }

    // legal text — capturar bloques en mayúsculas (texto legal típico de MODO)
    const legalMatches = html.match(/V[ÁA]LID[OA][^<]{30,2000}/gi) ?? [];
    if (legalMatches.length > 0) {
      result.legalText = legalMatches
        .map((m: string) => m.replace(/\s+/g, ' ').trim())
        .join(' | ')
        .slice(0, 3000);
    }

    // Términos y condiciones completos (editor-paragraph/editor-listitem): el HTML viene
    // con entities escapadas (< en vez de <, \" en vez de "), así que se decodifica
    // antes de buscar texto en prosa. Es la única fuente de minPurchase y, para varias
    // promos, la única mención real de "acumulable" — la API de listado (card.content.row)
    // no siempre trae ninguno de los dos datos (confirmado en la promo Jumbo MJ septiembre26,
    // donde minimum_amount viene ausente en la API pero el HTML dice "monto mayor o igual a
    // $100.000" y "La Bonificación podrá ser acumulable con otros descuentos bancarios").
    const decodedTerms = html
      .replace(/\\u003c/g, '<').replace(/\\u003e/g, '>')
      .replace(/\\"/g, '"').replace(/\\u0026nbsp;/g, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ');

    const minPurchaseMatch = decodedTerms.match(/(?:monto\s+(?:mayor\s+o\s+igual\s+a|m[íi]nimo\s+de)|compra\s+m[íi]nima\s+de|consumo\s+m[íi]nimo\s+de)\s*\$?\s*([\d.,]+)/i);
    if (minPurchaseMatch) {
      const num = parseFloat(minPurchaseMatch[1].replace(/\./g, '').replace(',', '.'));
      if (num > 0) result.minPurchase = num;
    }

    if (/no\s+(?:ser[áa]|es|podr[áa]\s+ser)\s+acumulable/i.test(decodedTerms)) {
      result.stackable = false;
    } else if (/(?:ser[áa]|es|podr[áa]\s+ser)\s+acumulable/i.test(decodedTerms)) {
      result.stackable = true;
    }

    // múltiples comercios desde og:description ("en YPF, SHELL Y AXION con Ciudad")
    const ogDescMatch = html.match(/<meta[^>]+property="og:description"[^>]+content="([^"]+)"/i)
      ?? html.match(/<meta[^>]+content="([^"]+)"[^>]+property="og:description"/i);
    if (ogDescMatch) {
      const storesMatch = ogDescMatch[1].match(/\ben\s+([A-Za-zÁ-ÿ\s,&]+?)\s+con\s+/i);
      if (storesMatch) {
        const names = storesMatch[1].split(/\s+y\s+|,\s*/i)
          .map((s: string) => s.trim())
          .filter((s: string) => s.length >= 2);
        if (names.length >= 2) result.extraStoreNames = names;
      }
    }

    // Medios de pago: detecta QR y NFC simultáneamente desde el HTML
    const lowerHtml = html.toLowerCase();
    const hasQR = lowerHtml.includes('qr') || lowerHtml.includes('escaneando') || lowerHtml.includes('pagando con qr');
    const hasNFC = lowerHtml.includes('sin contacto') || lowerHtml.includes('nfc') || lowerHtml.includes('contactless') || lowerHtml.includes('acercando');
    const hasDinero = lowerHtml.includes('dinero en cuenta') || lowerHtml.includes('dinero de la cuenta');
    const hasTarjeta = lowerHtml.includes('tarjeta física') || lowerHtml.includes('pagan con tarjeta');
    if (hasDinero) result.paymentChannels.push('DINERO_EN_CUENTA');
    if (hasQR) result.paymentChannels.push('QR');
    if (hasNFC) result.paymentChannels.push('NFC');
    if (hasTarjeta && !hasQR && !hasNFC) result.paymentChannels.push('TARJETA_FISICA');
  } catch (e) {
    console.error(`[MODO] Error fetching cap/banks for ${promoUrl}:`, e);
  }
  return result;
}

// ─── Fetch paginado ───────────────────────────────────────────────────────────

async function fetchAllPromos(categoria?: string): Promise<ModoCard[]> {
  const all: ModoCard[] = [];
  let page = 1;
  let totalPages = 1;

  const categoryIdMap: Record<string, string> = {
    'Supermercados': '1', 'Gastronomía': '2', 'Indumentaria': '3',
    'Farmacias': '4', 'Combustible': '5', 'Deportes': '6',
    'Hogar': '7', 'Automotores': '8', 'Tecnología': '10',
    'Mascotas': '12', 'Jugueterías': '13', 'Entretenimiento': '14',
  };
  const categoryId = categoria ? (categoryIdMap[categoria] || '') : '';

  while (page <= totalPages) {
    const params = new URLSearchParams({
      slots: SLOTS, banks: '', user_bank_ids: '',
      limit: '50', page: String(page),
      search_text: '', source: 'web_modo', origin: 'web_modo',
      fcalcstatus: 'running', fdoweeks: '', fflow: '',
      slot_info: 'true', categories: categoryId,
    });

    const { data } = await axios.get<ModoApiResponse>(`${SLOTS_API}?${params}`, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        'Accept': 'application/json',
        'Referer': 'https://www.modo.com.ar/promos',
      },
      timeout: 15000,
    });

    const cards = data?.data?.cards ?? [];
    all.push(...cards);
    totalPages = data.metadata?.pagination?.total_pages ?? 1;
    console.log(`[MODO] Página ${page}/${totalPages} — ${cards.length} cards — Total: ${all.length}`);
    page++;
    if (page <= totalPages) await new Promise(r => setTimeout(r, 200));
  }
  return all;
}

// ─── Scraper principal ────────────────────────────────────────────────────────

export const ModoScraper: Scraper = {
  name: 'MODO',

  async run(categoria?: string): Promise<ScrapedPromo[]> {
    console.log('[MODO] Obteniendo promos...');
    const cards = await fetchAllPromos(categoria);
    console.log(`[MODO] Total recibidas: ${cards.length}`);
    if (cards.length === 0) return [];

    const filteredCards = categoria
      ? cards.filter(card => detectModoCategory(card) === categoria)
      : cards;

    console.log(`[MODO] A procesar${categoria ? ` (${categoria})` : ''}: ${filteredCards.length}/${cards.length}`);

    const promos: ScrapedPromo[] = [];

    // Pre-filtrar cards sin descuento
    const cardsWithDiscount = filteredCards.filter(card => {
      const d = extractDiscount(card);
      if (d.length === 0) { console.log(`[MODO] Sin descuento, saltando: ${card.slug}`); return false; }
      return true;
    });

    // Fetch cap+banks en paralelo (lotes chicos + pausa entre lotes para evitar 429)
    const CAP_BATCH = 4;
    const BATCH_DELAY_MS = 500;
    const capDetailsMap = new Map<string, CapDetails>();
    for (let i = 0; i < cardsWithDiscount.length; i += CAP_BATCH) {
      const batch = cardsWithDiscount.slice(i, i + CAP_BATCH);
      const results = await Promise.all(
        batch.map(card => fetchCapAndBanks(`${PROMO_BASE_URL}/${card.slug}`, card.slug))
      );
      batch.forEach((card, j) => capDetailsMap.set(card.slug, results[j]));
      console.log(`[MODO] Cap fetch ${Math.min(i + CAP_BATCH, cardsWithDiscount.length)}/${cardsWithDiscount.length}`);
      if (i + CAP_BATCH < cardsWithDiscount.length) await sleep(BATCH_DELAY_MS);
    }

    for (const card of cardsWithDiscount) {
      const discountInfoArray = extractDiscount(card);
      const validFrom = card.start_date ? new Date(card.start_date) : new Date();
      const validUntil = card.stop_date ? new Date(card.stop_date) : null;
      const validDays = parseDaysOfWeek(card.days_of_week);
      const cardNetworks = extractNetworks(card);
      const cardTier = extractCardTier(card);
      const storeName = extractStoreName(card);
      const capDetails = capDetailsMap.get(card.slug) ?? { cap: null, capUnlimited: false, capPeriod: null, banks: [], cardNetworks: [] as CardNetworkWithType[], paymentChannels: [] as ModoPaymentChannel[], legalText: '', minPurchase: null, stackable: null };
      const storeNames = capDetails.extraStoreNames && capDetails.extraStoreNames.length >= 2
        ? capDetails.extraStoreNames
        : [storeName];
      const detectedCategoria = categoria ?? detectModoCategory(card);
      const salesChannel: 'ONLINE' | 'FISICA' | null =
        card.payment_flow === 'online' ? 'ONLINE' :
        card.payment_flow === 'instore' || card.payment_flow === 'trip' ? 'FISICA' : null;

      // Medios de pago: derivar desde trigger_type/trigger_params del slots API
      // y combinar con lo detectado en la página individual
      let effectiveChannels: ModoPaymentChannel[] = [...capDetails.paymentChannels];
      const ttype = (card.trigger_type ?? '').toLowerCase();
      const tparams = card.trigger_params?.payment_type ?? [];
      const hasQR_api  = ttype.includes('qr')  || tparams.some(p => p.toLowerCase().includes('qr'));
      const hasNFC_api = ttype.includes('nfc') || tparams.some(p => p.toLowerCase().includes('nfc'));
      if (hasQR_api  && !effectiveChannels.includes('QR'))  effectiveChannels.push('QR');
      if (hasNFC_api && !effectiveChannels.includes('NFC')) effectiveChannels.push('NFC');
      if (!['qr','nfc','tarjeta','dinero'].some(k => ttype.includes(k)) && effectiveChannels.length === 0) {
        // trigger_type desconocido — logueamos para mejorar el mapeo en el futuro
        if (ttype && ttype !== 'app' && ttype !== 'modo') {
          console.log(`[MODO] trigger_type desconocido: "${card.trigger_type}" (slug: ${card.slug})`);
        }
      }
      // Si no detectamos nada específico, ANY (sin restricción de canal)
      if (effectiveChannels.length === 0) effectiveChannels = ['ANY'];

      let description = card.content?.row?.map(r => r.text).filter(Boolean).join(' · ') || card.title;
      description = description
        .replace(/\b(?:Desde|Del)\s+el\s+\d{1,2}\/\d{1,2}(?:\/\d{2,4})?\s+(?:al|hasta)\s+(?:el\s+)?\d{1,2}\/\d{1,2}(?:\/\d{2,4})?\b/gi, '')
        .replace(/\s*·\s*·\s*/g, ' · ').replace(/\s+/g, ' ').trim();

      const promoUrl = `${PROMO_BASE_URL}/${card.slug}`;

      const allBanks = capDetails.banks.length > 0
        ? capDetails.banks
        : (card.banks ?? []).map(name => ({ name }));

      const conditionsText = card.content?.row?.map(r => r.text).filter(Boolean).join(' | ') || '';
      let stackable: boolean | null = null;
      if (/no\s+(?:es\s+)?acumulable/i.test(conditionsText)) stackable = false;
      else if (/(?:es\s+)?acumulable/i.test(conditionsText)) stackable = true;
      // El texto de la API de listado (card.content.row) no siempre menciona acumulabilidad;
      // cuando no dice nada, el texto legal completo de la página de detalle puede tenerlo
      // (confirmado en Jumbo MJ septiembre26: "podrá ser acumulable con otros descuentos
      // bancarios" solo aparece ahí). Se usa como fallback, nunca pisa un match explícito
      // de conditionsText.
      if (stackable === null && capDetails.stackable !== null) stackable = capDetails.stackable;

      // Toda promo MODO debe tener al menos un banco — sin banco no existe en la práctica
      if (allBanks.length === 0) {
        console.log(`[MODO] Promo sin banco detectado, saltando: ${card.title} (${promoUrl})`);
        continue;
      }

      for (const sName of storeNames) {
        for (const discountInfo of discountInfoArray) {
          for (const pChannel of effectiveChannels) {
            promos.push({
              title: card.title.trim(),
              description,
              sourceText: capDetails.legalText || conditionsText,
              sourceUrl: promoUrl,
              discount: String(discountInfo.value),
              discountType: discountInfo.type,
              cap: capDetails.cap,
              capUnlimited: capDetails.capUnlimited,
              capPeriod: capDetails.capPeriod ?? (capDetails.cap ? 'MONTHLY' : undefined),
              capTarget: capDetails.cap ? 'USER' : null,
              minPurchase: (card.minimum_amount > 0 ? card.minimum_amount : null) ?? capDetails.minPurchase,
              stackable,
              singleUse: undefined,
              validFrom,
              validUntil,
              specificDates: undefined,
              validDays,
              bankNames: allBanks,
              walletNames: ['MODO'],
              cardNetworks: capDetails.cardNetworks.length > 0 ? capDetails.cardNetworks : undefined,
              cardType: null,
              cardTier,
              paymentChannel: pChannel,
              accountType: 'ANY',
              storeName: sName,
              categoria: detectedCategoria,
              salesChannel,
            });
          }
        }
      }
    }

    console.log(`[MODO] ${promos.length} promos procesadas`);
    return promos;
  },
};
