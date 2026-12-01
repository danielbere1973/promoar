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
  console.log('--- categoria-general (buscando si Beneficios viene poblado) ---');
  const cat = await getJson('https://api-beneficios.prod.sportclub.com.ar/api/categoria-general?archivado=false&plain=true');
  console.log('status:', cat.status);
  const cats = cat.data?.body?.categoriaGenerales ?? [];
  console.log('cantidad categorias:', cats.length);
  for (const c of cats) {
    console.log(`- id=${c.id} nombre=${c.nombre} Beneficios.length=${c.Beneficios?.length ?? 'n/a'}`);
  }

  console.log('\n--- nuevos-beneficios con headers ---');
  const nuevos = await getJson('https://api-beneficios.prod.sportclub.com.ar/api/beneficios/nuevos-beneficios/');
  console.log(JSON.stringify(nuevos.data, null, 2).slice(0, 1500));

  console.log('\n--- /api/beneficios/todos/tracking/ (visto en el log de red) ---');
  const todos = await getJson('https://api-beneficios.prod.sportclub.com.ar/api/beneficios/todos/tracking/');
  console.log(JSON.stringify(todos.data, null, 2).slice(0, 1500));

  console.log('\n--- probar /api/beneficios (sin sufijo) ---');
  const plain = await getJson('https://api-beneficios.prod.sportclub.com.ar/api/beneficios');
  console.log('status:', plain.status);
  console.log(JSON.stringify(plain.data, null, 2).slice(0, 1500));

  console.log('\n--- probar /api/beneficios/todos ---');
  const todosNoSlash = await getJson('https://api-beneficios.prod.sportclub.com.ar/api/beneficios/todos');
  console.log('status:', todosNoSlash.status);
  console.log(JSON.stringify(todosNoSlash.data, null, 2).slice(0, 2000));
}

main().catch(e => console.error('ERROR:', e));
