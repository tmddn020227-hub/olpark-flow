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
  const html = (await fetch('https://www.data.go.kr/data/15164156/fileData.do')).data;
  const scripts = [...html.matchAll(/<script[^>]*src="([^"]+)"/gi)].map(m => m[1]);
  console.log('Scripts:', scripts.filter(s => /data|file|common|detail/i.test(s)));
  const inlineIdx = html.indexOf('fileDetailObj');
  if (inlineIdx >= 0) {
    console.log('fileDetailObj occurrences:', [...html.matchAll(/fileDetailObj[\s\S]{0,400}/g)].map(m => m[0]).slice(0, 4));
  }
  // Check referenced JS files for fn_fileDataDown
  for (const s of scripts.filter(x => x.includes('tcs') || x.includes('dss') || x.includes('file') || x.includes('biz'))) {
    const jsUrl = new URL(s, 'https://www.data.go.kr').href;
    const js = (await fetch(jsUrl)).data;
    const idx = js.indexOf('fn_fileDataDown');
    if (idx >= 0) {
      console.log('Found fn_fileDataDown in', jsUrl, ':\n', js.slice(Math.max(0, idx - 100), idx + 1500));
    }
  }

  // Also check OpenAPI 15164822 remaining part of tab-layer-api-01
  const apiHtml = (await fetch('https://www.data.go.kr/data/15164822/openapi.do')).data;
  const t1 = apiHtml.indexOf('id="tab-layer-api-01"');
  const t2 = apiHtml.indexOf('id="tab-layer-api-02"');
  if (t1 > 0 && t2 > t1) {
    console.log('\n=== 15164822 tab-layer-api-01 ===\n', apiHtml.slice(t1, t2).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());
  }
})();
