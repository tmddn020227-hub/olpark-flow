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
  const r = await fetch('https://www.culture.go.kr/data/openapi/openapiView.do?id=675&gubun=A');
  console.log('Status:', r.status, 'Len:', r.data.length);
  const endpoints = [...r.data.matchAll(/https?:\/\/[^"'<\s)]+(?:kcisa|culture|apis\.data|bigdata)[^"'<\s)]*/gi)].map(m => m[0]);
  console.log('Endpoints:', [...new Set(endpoints)].filter(u => !u.includes('css') && !u.includes('js') && !u.includes('images')));
  const txt = r.data.replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  const idx = txt.indexOf('요청');
  console.log('API spec text:', idx > 0 ? txt.slice(Math.max(0, idx - 300), idx + 1500) : txt.slice(0, 1500));
})();
