const https = require('https');
function get(u) {
  return new Promise((res, rej) => https.get(u, { headers: { 'User-Agent': 'Mozilla/5.0' } }, r => {
    const c = []; r.on('data', d => c.push(d)); r.on('end', () => res(Buffer.concat(c).toString('utf8')));
  }).on('error', rej));
}
(async () => {
  const h = await get('https://www.ksponco.or.kr/olympicpark/menu.es?mid=a20203000000');
  const links = [...h.matchAll(/href="([^"]*)"[^>]*>([^<]*주차[^<]*)</g)].map(m => ({ href: m[1], label: m[2].trim() }));
  console.log('Parking links:', links);
  for (const lk of links.slice(0, 4)) {
    const url = new URL(lk.href, 'https://www.ksponco.or.kr').href;
    const sub = await get(url);
    const txt = sub.replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    const idx = txt.indexOf('주차');
    console.log('\n=== ' + lk.label + ' (' + url + ') ===');
    console.log(txt.slice(Math.max(0, idx), idx + 2500));
    const apiHints = [...sub.matchAll(/https?:\/\/[^"'<\s)]+Api[^"'<\s)]*|\/online\/[^"'<\s)]+|\.do\?[^"'<\s)]+/gi)].map(m => m[0]);
    if (apiHints.length) console.log('API hints:', [...new Set(apiHints)]);
  }
})();
