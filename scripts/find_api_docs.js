const https = require('https');

function fetch(url) {
  return new Promise((resolve, reject) => {
    https.get(url, { headers: { 'User-Agent': 'Mozilla/5.0' } }, res => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        return fetch(new URL(res.headers.location, url).href).then(resolve, reject);
      }
      const chunks = [];
      res.on('data', c => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, data: Buffer.concat(chunks).toString('utf8') }));
    }).on('error', reject);
  });
}

(async () => {
  const html = (await fetch('https://www.data.go.kr/data/15164822/openapi.do')).data;
  const idx = html.indexOf('상세기능');
  console.log('상세기능 idx:', idx);
  if (idx >= 0) console.log(html.slice(Math.max(0, idx - 200), idx + 3000));
  else {
    const idx2 = html.indexOf('오픈 API 정보');
    console.log('After 오픈 API 정보:', html.slice(idx2, idx2 + 5000).replace(/\s+/g, ' '));
  }

  // Check scripts in openapi.do
  const apiJs = [...html.matchAll(/<script[^>]*src="([^"]+)"/gi)].map(m => m[1]);
  console.log('\nAll JS:', apiJs.filter(x => x.includes('/js/')));

  // Check inline scripts for API detail fetch
  const inlines = [...html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/gi)].map(m => m[1]).filter(s => /api|detail|swagger|endpoint|select/i.test(s));
  console.log('\nInline scripts matching api/detail:');
  inlines.forEach((s, i) => {
    if (s.includes('anyid')) return;
    console.log(`--- script ${i} ---\n`, s.trim().slice(0, 1500));
  });
})();
