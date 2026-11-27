const fs = require('fs');
const path = require('path');

const rawDir = path.join(__dirname, '..', 'data', 'raw');
const procDir = path.join(__dirname, '..', 'data', 'processed');

const lines = fs.readFileSync(path.join(rawDir, 'entry_exit_2025.csv'), 'utf8').trim().split(/\r?\n/).slice(1);
const kcisa = JSON.parse(fs.readFileSync(path.join(rawDir, 'linked_2025_kcisa.json'), 'utf8'));
const refined = JSON.parse(fs.readFileSync(path.join(procDir, 'refined_params.json'), 'utf8'));

const cd = new Map();
for (const x of kcisa) {
  const m = (x.TITLE || '').match(/공연관람객수:(\d+)/);
  if (m) cd.set(x.ISSUED_DATE.slice(0, 10), Math.max(cd.get(x.ISSUED_DATE.slice(0, 10)) || 0, Number(m[1])));
}

const coreGates = new Set(['북2문', '동2문', '남2문']);
const hrWk = new Array(24).fill(0);
const hrWkd = new Array(24).fill(0);
const gateByBin = {
  wk: { M: {}, A: {}, E: {} },
  wkd: { M: {}, A: {}, E: {} }
};

let validN = 0;
for (const ln of lines) {
  const [, inG, inT, , outT] = ln.split(',');
  if (!inT || !outT) continue;
  const dur = (Date.parse(outT.replace(' ', 'T') + '+09:00') - Date.parse(inT.replace(' ', 'T') + '+09:00')) / 60000;
  if (isNaN(dur) || dur < 0 || dur > 1440) continue;
  validN++;
  const dt = inT.slice(0, 10), hr = Number(inT.slice(11, 13));
  const dow = new Date(dt + 'T00:00:00+09:00').getDay();
  const isWkd = (dow === 0 || dow === 6);
  const aud = cd.get(dt) || 0;
  const gate = (inG || '').replace(/입구.*/, '').replace(/CMB.*/, '');
  const gGroup = coreGates.has(gate) ? gate : '외곽게이트';
  const tb = hr < 13 ? 'M' : hr <= 18 ? 'A' : 'E';
  const wkKey = isWkd ? 'wkd' : 'wk';
  gateByBin[wkKey][tb][gGroup] = (gateByBin[wkKey][tb][gGroup] || 0) + 1;

  if (coreGates.has(gate)) {
    const extH = Math.min(23, Math.floor((hr * 60 + dur) / 60));
    if (!isWkd && aud < 5000) {
      for (let h = hr; h <= extH; h++) hrWk[h]++;
    } else if (isWkd && aud < 7000) {
      for (let h = hr; h <= extH; h++) hrWkd[h]++;
    }
  }
}

// Compute smoothed 2025 Weekend-to-Weekday hourly shape ratio (08h..22h, normalized mean=1.0)
const slWk = hrWk.slice(8, 23);
const slWkd = hrWkd.slice(8, 23);
const sumWk = slWk.reduce((a, b) => a + b, 0);
const sumWkd = slWkd.reduce((a, b) => a + b, 0);
const rawRatio = slWk.map((v, i) => (slWkd[i] / sumWkd) / (v / sumWk));
// 3-point kernel smoothing [0.25, 0.5, 0.25] + mean normalization to 1.0
const smoothed = rawRatio.map((r, i) => {
  const prev = i > 0 ? rawRatio[i - 1] : r;
  const next = i < rawRatio.length - 1 ? rawRatio[i + 1] : r;
  return 0.25 * prev + 0.5 * r + 0.25 * next;
});
const smMean = smoothed.reduce((a, b) => a + b, 0) / smoothed.length;
const wkdShapeRatio2025 = {};
smoothed.forEach((v, i) => {
  wkdShapeRatio2025[8 + i] = +Math.min(1.50, Math.max(0.45, v / smMean)).toFixed(4);
});

// Gate inflow percentages by (wk/wkd x M/A/E)
const gateShare2025 = {};
for (const wkKey of ['wk', 'wkd']) {
  gateShare2025[wkKey] = {};
  for (const tb of ['M', 'A', 'E']) {
    const obj = gateByBin[wkKey][tb];
    const tot = Object.values(obj).reduce((a, b) => a + b, 0) || 1;
    gateShare2025[wkKey][tb] = Object.fromEntries(
      Object.entries(obj).map(([g, c]) => [g, +((c / tot) * 100).toFixed(1)])
    );
  }
}

console.log(`Processed valid 2025 micro rows: ${validN}`);
console.log('wkdShapeRatio2025 (mean=1.0, 08h..22h):', wkdShapeRatio2025);
console.log('gateShare2025:', JSON.stringify(gateShare2025, null, 2));

refined.micro2025SampleN = validN;
refined.wkdShapeRatio2025 = wkdShapeRatio2025;
refined.gateShare2025 = gateShare2025;
fs.writeFileSync(path.join(procDir, 'refined_params.json'), JSON.stringify(refined, null, 2), 'utf8');
console.log('Updated refined_params.json');
