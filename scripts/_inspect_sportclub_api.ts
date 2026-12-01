async function main() {
  const res = await fetch('https://api-beneficios.prod.sportclub.com.ar/api/beneficios/nuevos-beneficios/', {
    headers: { 'Accept': 'application/json', 'User-Agent': 'Mozilla/5.0' },
  });
  console.log('status:', res.status);
  const data = await res.json();
  console.log('tipo:', Array.isArray(data) ? 'array' : typeof data);
  console.log('keys (si es objeto):', Array.isArray(data) ? 'n/a' : Object.keys(data));
  const items = Array.isArray(data) ? data : (data.data ?? data.results ?? data.beneficios ?? []);
  console.log('cantidad items:', items.length);
  console.log('ejemplo item 0:', JSON.stringify(items[0], null, 2));
  console.log('ejemplo item 1:', JSON.stringify(items[1], null, 2));

  // También revisar categoria-general y provincia (para mapeo)
  const cat = await fetch('https://api-beneficios.prod.sportclub.com.ar/api/categoria-general?archivado=false&plain=true', { headers: { 'Accept': 'application/json' } });
  console.log('\ncategoria-general status:', cat.status);
  console.log(JSON.stringify(await cat.json(), null, 2).slice(0, 2000));
}

main().catch(e => console.error('ERROR:', e));
