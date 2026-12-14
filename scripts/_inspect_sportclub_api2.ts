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
  console.log('--- /api/beneficios sin params ---');
  const base = await getJson('https://api-beneficios.prod.sportclub.com.ar/api/beneficios');
  const b = base.data?.body;
  console.log('keys body:', b ? Object.keys(b) : null);
  console.log('cantidad beneficios:', b?.beneficios?.length);
  console.log('total/count/pages fields:', JSON.stringify({ total: b?.total, count: b?.count, totalPages: b?.totalPages, page: b?.page, limit: b?.limit }, null, 2));

  console.log('\n--- /api/beneficios?page=2 ---');
  const p2 = await getJson('https://api-beneficios.prod.sportclub.com.ar/api/beneficios?page=2');
  console.log('status:', p2.status, 'cantidad:', p2.data?.body?.beneficios?.length);
  console.log('primer item page2 id:', p2.data?.body?.beneficios?.[0]?.id, p2.data?.body?.beneficios?.[0]?.comercio);

  console.log('\n--- /api/beneficios?limit=1000 ---');
  const big = await getJson('https://api-beneficios.prod.sportclub.com.ar/api/beneficios?limit=1000');
  console.log('status:', big.status, 'cantidad:', big.data?.body?.beneficios?.length);

  console.log('\n--- /api/beneficios?page=1&limit=10000 ---');
  const huge = await getJson('https://api-beneficios.prod.sportclub.com.ar/api/beneficios?page=1&limit=10000');
  console.log('status:', huge.status, 'cantidad:', huge.data?.body?.beneficios?.length);

  console.log('\n--- /api/provincia ---');
  const prov = await getJson('https://api-beneficios.prod.sportclub.com.ar/api/provincia');
  console.log('status:', prov.status);
  console.log(JSON.stringify(prov.data, null, 2).slice(0, 1500));

  console.log('\n--- item completo de ejemplo (full, sin slice) ---');
  console.log(JSON.stringify(b?.beneficios?.[0], null, 2));
}

main().catch(e => console.error('ERROR:', e));
