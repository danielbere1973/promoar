import { chromium } from 'playwright';

async function main() {
  const browser = await chromium.launch({
    headless: true,
    args: ['--no-sandbox', '--disable-blink-features=AutomationControlled'],
    ...(process.env.PLAYWRIGHT_EXECUTABLE_PATH ? { executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH } : {}),
  });
  const page = await browser.newPage();

  const apiCalls: string[] = [];
  page.on('request', req => {
    const url = req.url();
    if (/\/api\/|\.json/i.test(url) && !/\.(png|jpg|jpeg|svg|css|woff)/i.test(url)) {
      apiCalls.push(`${req.method()} ${url}`);
    }
  });

  console.log('Navegando a sportclub.com.ar ...');
  await page.goto('https://www.sportclub.com.ar/', { waitUntil: 'networkidle', timeout: 45000 }).catch(e => console.log('goto error:', e.message));
  await page.waitForTimeout(2000);

  // Buscar links a beneficios
  const links = await page.evaluate(() => Array.from(document.querySelectorAll('a')).map(a => a.href).filter(h => /benefici|descuent|promoc/i.test(h)));
  console.log('Links candidatos:', links);

  for (const link of links.slice(0, 3)) {
    console.log(`\nNavegando a ${link} ...`);
    await page.goto(link, { waitUntil: 'networkidle', timeout: 45000 }).catch(e => console.log('goto error:', e.message));
    await page.waitForTimeout(3000);
  }

  console.log('\n--- API calls detectadas ---');
  console.log(apiCalls.join('\n'));

  await browser.close();
}

main();
