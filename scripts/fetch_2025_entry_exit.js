const https = require('https');
const fs = require('fs');
const path = require('path');

const key = process.argv[2];
const mode = process.argv[3] || '--wave1'; // --wave1 (24 spaced pages) or --all (all remaining pages)
if (!key) { console.error('Usage: node fetch_2025_entry_exit.js <serviceKey> [--wave1|--all]'); process.exit(1); }

const rawDir = path.join(__dirname, '..', 'data', 'raw');
const outCsv = path.join(rawDir, 'entry_exit_2025.csv');
const metaPath = path.join(rawDir, 'entry_exit_2025_meta.json');

function fetchPage(pageNo, numOfRows = 10000) {
  const url = `https://api.kcisa.kr/openapi/API_CPM_008/request?serviceKey=${encodeURIComponent(key)}&numOfRows=${numOfRows}&pageNo=${pageNo}`;
  return new Promise((resolve, reject) => {
    const req = https.get(url, { headers: { 'User-Agent': 'Mozilla/5.0', 'Accept': 'application/json' }, timeout: 30000 }, res => {
      const c = [];
      res.on('data', d => c.push(d));
      res.on('end', () => resolve({ st: res.statusCode, body: Buffer.concat(c).toString('utf8') }));
    });
    req.on('timeout', () => { req.destroy(); resolve({ st: 504, body: 'timeout' }); });
    req.on('error', err => resolve({ st: 500, body: err.message }));
  });
}

function parseDesc(item) {
  const desc = String(item.DESCRIPTION || '');
  const m = desc.match(/입구:([^,]+),\s*입차시간:([^,]+),\s*출구:([^,]+),\s*출차시간:([^\s,].*)$/);
  if (m) return `${m[1].trim()},${m[2].trim()},${m[3].trim()},${m[4].trim()}`;
  const inT = (desc.match(/입차시간:([^,]+)/) || [])[1] || item.ISSUED_DATE || '';
  const outT = (desc.match(/출차시간:([^,]+)/) || [])[1] || '';
  const inG = (desc.match(/입구:([^,]+)/) || [])[1] || '';
  const outG = (desc.match(/출구:([^,]+)/) || [])[1] || '';
  return `${inG.trim()},${inT.trim()},${outG.trim()},${outT.trim()}`;
}

const wait = ms => new Promise(ok => setTimeout(ok, ms));

(async () => {
  fs.mkdirSync(rawDir, { recursive: true });
  let meta = fs.existsSync(metaPath) ? JSON.parse(fs.readFileSync(metaPath, 'utf8')) : { totalCount: 2411225, totalPages: 242, donePages: [], monthsSeen: {} };
  if (!fs.existsSync(outCsv)) {
    fs.writeFileSync(outCsv, 'pageNo,inGate,inTime,outGate,outTime\n', 'utf8');
  }
  const doneSet = new Set(meta.donePages);

  // Target page order:
  // --fast70: fast probe of pages 2..70 (no 504 timeout zone)
  // --wave1: spaced across 1..242
  // --p1to70: all pages 1..70 (700k records cleanly without deep-offset timeouts)
  // --all: all 242 pages
  const allPages = Array.from({ length: meta.totalPages }, (_, i) => i + 1);
  const wave1 = allPages.filter(p => (p - 1) % 10 === 0 || p === meta.totalPages);
  const fast70 = [2, 5, 15, 25, 35, 45, 55, 65, 68, 70];
  const p1to70 = allPages.filter(p => p <= 70);
  const list = mode === '--all' ? allPages : mode === '--p1to70' ? p1to70 : mode === '--fast70' ? fast70 : wave1;
  const queue = list.filter(p => !doneSet.has(p));

  console.log(`Starting mode=${mode}, remaining=${queue.length} pages (already done=${doneSet.size}/${meta.totalPages})`);

  for (let i = 0; i < queue.length; i++) {
    const p = queue[i];
    let ok = false;
    for (let attempt = 1; attempt <= 5 && !ok; attempt++) {
      await wait(attempt === 1 ? 10500 : 8000 * attempt);
      const r = await fetchPage(p, 10000);
      if (r.st === 429 || r.st >= 500) {
        console.log(`p${p} attempt ${attempt} HTTP ${r.st}, retrying...`);
        continue;
      }
      try {
        const j = JSON.parse(r.body);
        const body = j.response?.body;
        if (body?.totalCount) {
          meta.totalCount = Number(body.totalCount);
          meta.totalPages = Math.ceil(meta.totalCount / 10000);
        }
        const rawItems = body?.items?.item;
        const arr = Array.isArray(rawItems) ? rawItems : (rawItems ? [rawItems] : []);
        if (!arr.length) {
          console.log(`p${p} empty items, attempt ${attempt}`);
          continue;
        }
        const lines = [];
        for (const it of arr) {
          const parsed = parseDesc(it);
          lines.push(`${p},${parsed}`);
          const mo = String(it.ISSUED_DATE || '').slice(0, 7);
          if (mo) meta.monthsSeen[mo] = (meta.monthsSeen[mo] || 0) + 1;
        }
        fs.appendFileSync(outCsv, lines.join('\n') + '\n', 'utf8');
        meta.donePages.push(p);
        doneSet.add(p);
        fs.writeFileSync(metaPath, JSON.stringify(meta, null, 2), 'utf8');
        console.log(`[${i + 1}/${queue.length}] p${p} OK (+${arr.length} rows, done=${doneSet.size}/${meta.totalPages}, sampleMo=${arr[0]?.ISSUED_DATE?.slice(0, 7)}..${arr[arr.length - 1]?.ISSUED_DATE?.slice(0, 7)})`);
        ok = true;
      } catch (e) {
        console.log(`p${p} attempt ${attempt} parse err: ${e.message}`);
      }
    }
    if (!ok) {
      console.error(`Failed p${p} after 5 attempts; stopping safely with progress saved.`);
      break;
    }
  }
  console.log('Finished queue! Months seen:', meta.monthsSeen);
})();
