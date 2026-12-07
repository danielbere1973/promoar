async function getJson(url: string) {
  const res = await fetch(url, {
    headers: {
      'Accept': 'application/json',
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
      'Referer': 'https://beneficios.sportclub.com.ar/',
      'Origin': 'https://beneficios.sportclub.com.ar',
    },
  });
  return { status: res.status, data: await res.json().catch(() => null) };
}

async function main() {
  const medios = new Set<string>();
  const tipos = new Set<string>();
  const catsGen = new Set<string>();
  let sample: any = null;
  let cuotasSample: any = null;
  let multiPromoSample: any = null;

  // Recorrer 60 páginas (300 items) para variedad representativa sin pegarle a las 1003.
  for (let page = 1; page <= 60; page++) {
    const res = await getJson(`https://api-beneficios.prod.sportclub.com.ar/api/beneficios?page=${page}`);
    const items = res.data?.body?.beneficios ?? [];
    for (const it of items) {
      catsGen.add(it.CategoriaGeneral?.nombre);
      for (const promo of it.promociones ?? []) {
        tipos.add(promo.tipo_promocion);
        for (const m of promo.medios_pago ?? []) medios.add(m);
        if (/cuota/i.test(promo.tipo_promocion ?? '') || /cuota/i.test(promo.display_app?.texto_promocion ?? '')) {
          if (!cuotasSample) cuotasSample = it;
        }
      }
      if ((it.promociones?.length ?? 0) > 1 && !multiPromoSample) multiPromoSample = it;
      if (!sample && it.vencimiento) sample = it;
    }
    await new Promise(r => setTimeout(r, 50));
  }

  console.log('medios_pago:', [...medios]);
  console.log('tipo_promocion:', [...tipos]);
  console.log('categorias generales:', [...catsGen]);
  console.log('\n--- sample con vencimiento ---');
  console.log(JSON.stringify(sample, null, 2)?.slice(0, 800));
  console.log('\n--- sample multi-promo ---');
  console.log(JSON.stringify(multiPromoSample?.promociones, null, 2));
  console.log('\n--- sample cuotas ---');
  console.log(JSON.stringify(cuotasSample?.promociones, null, 2));
}

main().catch(e => console.error('ERROR:', e));
