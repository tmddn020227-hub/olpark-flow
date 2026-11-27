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
  // 1. Check all pages of ksponco.or.kr/pubData for any 2025/2026 parking/entry-exit/congestion datasets
  console.log('=== ksponco pubData all pages ===');
  for (let p = 1; p <= 5; p++) {
    const html = (await fetch(`https://www.ksponco.or.kr/pubData?mid=a10106020000&currentPage=${p}`)).data;
    const items = [...html.matchAll(/<a href="(\/pubData\/\d+[^"]*)"[^>]*class="item"[\s\S]*?<strong class="title">([\s\S]*?)<\/strong>/g)]
      .map(m => ({ href: m[1], title: m[2].replace(/\s+/g, ' ').trim() }));
    items.forEach(it => {
      if (/주차|입출차|혼잡|공연|대관|날씨|연계/.test(it.title)) {
        console.log(`p${p}:`, it.title, '=> https://www.ksponco.or.kr' + it.href);
      }
    });
  }

  // 2. Check culture.go.kr id=675 sample data or download links
  const cHtml = (await fetch('https://www.culture.go.kr/data/openapi/openapiView.do?id=675&gubun=A')).data;
  const sampIdx = cHtml.indexOf('샘플 데이터');
  if (sampIdx >= 0) {
    console.log('\n=== culture.go.kr 675 sample section ===');
    console.log(cHtml.slice(sampIdx, sampIdx + 2500).replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());
  }

  // 3. Check if api.kcisa.kr/openapi/API_CPM_009/request requires key (confirm exact HTTP/API error)
  const apiRes = await fetch('https://api.kcisa.kr/openapi/API_CPM_009/request?numOfRows=5&pageNo=1');
  console.log('\n=== api.kcisa.kr without key ===', apiRes.status, apiRes.data.slice(0, 500));
})();
