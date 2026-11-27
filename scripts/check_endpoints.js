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
  // 1. Check tyDetailCode & endpoints for 15164822, 15159093, 15015212, 3037877, 15168686
  for (const id of ['15164822', '15159093', '15015212', '3037877', '15168686']) {
    const html = (await fetch(`https://www.data.go.kr/data/${id}/openapi.do`)).data;
    const ty = (html.match(/let tyDetailCode = '([^']+)'/) || [])[1];
    const sw = (html.match(/const swaggerUrl = '([^']*)'/) || [])[1];
    const docMatch = html.match(/참고문서[\s\S]{0,600}|요청주소[\s\S]{0,600}|서비스URL[\s\S]{0,600}|상세기능[\s\S]{0,600}/);
    const ep = [...html.matchAll(/https?:\/\/[^"'<\s\\]*(?:apis\.data\.go\.kr|ksponco\.or\.kr|culture\.go\.kr|odcloud\.kr)[^"'<\s\\]*/gi)].map(m => m[0]);
    console.log(`[${id}] ty=${ty}, swaggerUrl=${sw}`);
    console.log(`  ep:`, [...new Set(ep)].slice(0, 8));
    if (docMatch) console.log(`  doc:`, docMatch[0].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 300));
  }

  // 2. Check ksponco eventInfoList (2025-2026 events!)
  const ev = await fetch('https://www.ksponco.or.kr/olympicpark/eventInfo/eventInfoList?mid=a20301010100');
  console.log('\n=== ksponco eventInfoList ===', ev.status, ev.data.length);
  const titles = [...ev.data.matchAll(/<strong[^>]*class="[^"]*tit[^"]*"[^>]*>([\s\S]*?)<\/strong>|<td[^>]*class="[^"]*subject[^"]*"[^>]*>([\s\S]*?)<\/td>|<a[^>]*href="[^"]*eventInfoView[^"]*"[^>]*>([\s\S]*?)<\/a>/gi)]
    .map(m => (m[1] || m[2] || m[3] || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim())
    .filter(Boolean);
  console.log('Event titles sample:', titles.slice(0, 15));

  // 3. Check odcloud swagger for 15164156
  const od = await fetch('https://infuser.odcloud.kr/oas/docs?namespace=15164156/v1');
  console.log('\n=== odcloud 15164156 ===', od.status, od.data.slice(0, 600));
})();
