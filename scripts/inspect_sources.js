const https = require('https');

function fetch(url) {
  return new Promise((resolve, reject) => {
    https.get(url, { headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' } }, res => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        return fetch(new URL(res.headers.location, url).href).then(resolve, reject);
      }
      const chunks = [];
      res.on('data', c => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, data: Buffer.concat(chunks).toString('utf8') }));
    }).on('error', reject);
  });
}

function clean(s) {
  return s.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

(async () => {
  const urls = [
    { name: 'ksponco pubData/62 (연계데이터)', url: 'https://www.ksponco.or.kr/pubData/62?mid=a10106020000' },
    { name: 'ksponco pubData/64 (실시간주차)', url: 'https://www.ksponco.or.kr/pubData/64?mid=a10106020000' },
    { name: 'data.go.kr 연계데이터(15164822)', url: 'https://www.data.go.kr/data/15164822/openapi.do' },
    { name: 'data.go.kr 주차장혼잡도(15164156)', url: 'https://www.data.go.kr/data/15164156/fileData.do' },
    { name: 'data.go.kr 입출차202407(15138735)', url: 'https://www.data.go.kr/data/15138735/fileData.do' },
    { name: 'data.go.kr 입출차전체2025(15159093)', url: 'https://www.data.go.kr/data/15159093/openapi.do' },
    { name: 'data.go.kr 대관정보(15015212)', url: 'https://www.data.go.kr/data/15015212/openapi.do' },
    { name: 'data.go.kr 공연정보(3037877)', url: 'https://www.data.go.kr/data/3037877/openapi.do' }
  ];

  for (const u of urls) {
    console.log('==============================');
    console.log('TARGET:', u.name, u.url);
    try {
      const r = await fetch(u.url);
      console.log('Status:', r.status, 'Len:', r.data.length);
      // Extract meta description
      const metaDesc = r.data.match(/<meta[^>]*name="description"[^>]*content="([^"]*)"/i);
      if (metaDesc) console.log('Meta:', metaDesc[1].slice(0, 300));
      // Extract download links or api endpoints
      const links = [...r.data.matchAll(/href="([^"]*(?:download|file|csv|xlsx|api|openapi|uddi|atchFile)[^"]*)"/gi)].map(m => m[1]);
      if (links.length) console.log('Links:', [...new Set(links)].slice(0, 10));
      // For data.go.kr openapi: look for api.odcloud.kr or swagger or baseUrl or uddi
      const apiUrls = [...r.data.matchAll(/https?:\/\/[^"'<\s]+(?:odcloud\.kr|data\.go\.kr\/api|swagger|openapi|apis\.data\.go\.kr)[^"'<\s]*/gi)].map(m => m[0]);
      if (apiUrls.length) console.log('API URLs:', [...new Set(apiUrls)].slice(0, 10));
      // Look for table rows or col names in JSON/script
      const uddi = [...r.data.matchAll(/uddi:[a-z0-9-]+/gi)].map(m => m[0]);
      if (uddi.length) console.log('UDDI:', [...new Set(uddi)]);
      // For ksponco, print main content area
      if (u.url.includes('ksponco')) {
        const main = r.data.match(/<div class="board_view"[\s\S]*?<\/div>\s*<\/div>\s*<\/div>/) || r.data.match(/<div class="view_cont"[\s\S]{0,3000}/);
        if (main) console.log('Content:', clean(main[0]).slice(0, 1200));
        else {
          const idx = r.data.indexOf('연계');
          if (idx > 0) console.log('Near keyword:', clean(r.data.slice(Math.max(0, idx - 200), idx + 1000)));
        }
      }
      // For data.go.kr, extract json-ld or datasetDetail
      if (u.url.includes('data.go.kr')) {
        const jsonLd = r.data.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
        if (jsonLd) console.log('JSON-LD:', jsonLd[1].trim().slice(0, 800));
        const colMatch = r.data.match(/항목명[\s\S]{0,1500}/);
        if (colMatch) console.log('Columns:', clean(colMatch[0]).slice(0, 800));
      }
    } catch (e) {
      console.log('Error:', e.message);
    }
  }
})();
