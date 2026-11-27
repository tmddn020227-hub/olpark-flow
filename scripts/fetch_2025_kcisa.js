const https = require('https');
const fs = require('fs');
const path = require('path');

const key = process.argv[2];
if (!key) { console.error('Usage: node fetch_2025_kcisa.js <serviceKey>'); process.exit(1); }

function get(url) {
  return new Promise((resolve, reject) => {
    https.get(url, { headers: { 'User-Agent': 'Mozilla/5.0', 'Accept': 'application/json' } }, res => {
      const c = [];
      res.on('data', d => c.push(d));
      res.on('end', () => resolve({ status: res.statusCode, body: Buffer.concat(c).toString('utf8') }));
    }).on('error', reject);
  });
}

(async () => {
  const numOfRows = 1000;
  await new Promise(res => setTimeout(res, 5500));
  const firstRaw = await get(`https://api.kcisa.kr/openapi/API_CPM_009/request?serviceKey=${encodeURIComponent(key)}&numOfRows=${numOfRows}&pageNo=1`);
  console.log('First raw status:', firstRaw.status, firstRaw.body.slice(0, 300));
  const first = JSON.parse(firstRaw.body);
  if (!first.response || !first.response.body) process.exit(1);
  const totalCount = Number(first.response.body.totalCount);
  const totalPages = Math.ceil(totalCount / numOfRows);
  const items = [...first.response.body.items.item];
  console.log(`Total: ${totalCount}, pages: ${totalPages}`);

  for (let p = 2; p <= totalPages; p++) {
    let ok = false;
    for (let attempt = 1; attempt <= 4 && !ok; attempt++) {
      await new Promise(res => setTimeout(res, 5500));
      const r = await get(`https://api.kcisa.kr/openapi/API_CPM_009/request?serviceKey=${encodeURIComponent(key)}&numOfRows=${numOfRows}&pageNo=${p}`);
      try {
        const j = JSON.parse(r.body);
        if (j.response && j.response.body && j.response.body.items && j.response.body.items.item) {
          const arr = Array.isArray(j.response.body.items.item) ? j.response.body.items.item : [j.response.body.items.item];
          items.push(...arr);
          ok = true;
          console.log(`p${p}/${totalPages}: total ${items.length}`);
        } else {
          console.log(`p${p} attempt ${attempt} unexpected:`, r.body.slice(0, 200));
        }
      } catch (e) {
        console.log(`p${p} attempt ${attempt} parse err:`, r.body.slice(0, 200));
      }
    }
  }
  const outPath = path.join(__dirname, '..', 'data', 'raw', 'linked_2025_kcisa.json');
  fs.writeFileSync(outPath, JSON.stringify(items, null, 2), 'utf8');
  console.log(`Saved ${items.length} / ${totalCount} items to linked_2025_kcisa.json`);

  // Show samples that have non-null DESCRIPTION and non-zero 공연관람객수
  const withDesc = items.filter(x => x.DESCRIPTION);
  const withShow = items.filter(x => x.TITLE && !x.TITLE.endsWith('수:0'));
  console.log('With DESCRIPTION:', withDesc.length, 'With Concert:', withShow.length);
  console.log('Sample withDesc:', withDesc.slice(0, 5));
  console.log('Sample withShow:', withShow.slice(0, 10));
})();
