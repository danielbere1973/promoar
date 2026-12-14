const HEADERS = {
  'Accept': 'application/json',
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
  'Referer': 'https://beneficios.sportclub.com.ar/',
  'Origin': 'https://beneficios.sportclub.com.ar',
};

async function check(url: string) {
  console.log(`\n=== ${url} ===`);
  try {
    const res = await fetch(url, { headers: HEADERS });
    console.log('status', res.status);
    const text = await res.text();
    console.log(text.slice(0, 3000));
  } catch (e) {
    console.log('error', e);
  }
}

async function main() {
  await check('https://api-beneficios.prod.sportclub.com.ar/api/beneficios/nuevos-beneficios/');
  await check('https://api-beneficios.prod.sportclub.com.ar/api/beneficios/todos/tracking/');
  await check('https://api-beneficios.prod.sportclub.com.ar/api/beneficios?page=1');
  await check('https://api-beneficios.prod.sportclub.com.ar/api/categoria-general?archivado=false&plain=true');
}

main();
