const fs = require('fs');
const path = require('path');

const rawDir = path.join(__dirname, '..', 'data', 'raw');
const procDir = path.join(__dirname, '..', 'data', 'processed');

const kcisa = JSON.parse(fs.readFileSync(path.join(rawDir, 'linked_2025_kcisa.json'), 'utf8'));
const pcPanel = JSON.parse(fs.readFileSync(path.join(procDir, 'congestion_panel.json'), 'utf8'));
const weather25 = JSON.parse(fs.readFileSync(path.join(rawDir, 'weather_2025_2026.json'), 'utf8'));

// Build 2025 hourly map from KCISA: key = "YYYY-MM-DDTHH" -> { title, audience }
const kMap = new Map();
const kDateMaxAudience = new Map();
for (const item of kcisa) {
  const dt = item.ISSUED_DATE; // "2025-09-13 17:00:00"
  if (!dt) continue;
  const key = dt.slice(0, 10) + 'T' + dt.slice(11, 13);
  const m = (item.TITLE || '').match(/공연관람객수:(\d+)/);
  const aud = m ? Number(m[1]) : 0;
  const showName = (item.TITLE || '').replace(/^공연명:/, '').replace(/,?\s*공연관람객수:\d+/, '').replace(/\s+/g, ' ').trim();
  kMap.set(key, { aud, showName });
  const dStr = dt.slice(0, 10);
  kDateMaxAudience.set(dStr, Math.max(kDateMaxAudience.get(dStr) || 0, aud));
}

console.log('KCISA unique hours:', kMap.size, 'unique dates with audience > 0:', [...kDateMaxAudience.values()].filter(v => v > 0).length);

// Join 2025 rows of congestion_panel.json with KCISA audience!
const pc2025 = pcPanel.filter(r => r.regDate.startsWith('2025-')).map(r => {
  const hrStr = String(r.hour).padStart(2, '0');
  const kExact = kMap.get(`${r.regDate}T${hrStr}`);
  const dayMaxAud = kDateMaxAudience.get(r.regDate) || 0;
  return {
    ...r,
    hrAud: kExact ? kExact.aud : 0,
    dayMaxAud,
    aud_1000: dayMaxAud / 1000
  };
});

console.log('2025 congestion rows:', pc2025.length, 'with dayMaxAud > 0:', pc2025.filter(r => r.dayMaxAud > 0).length);

// Group by dayMaxAud buckets
const buckets = [
  { label: '0명 (공연 없음)', min: 0, max: 1 },
  { label: '1~4,999명 (소·중형)', min: 1, max: 5000 },
  { label: '5,000~9,999명 (대형)', min: 5000, max: 10000 },
  { label: '10,000명+ (초대형·복수)', min: 10000, max: 999999 }
].map(b => {
  const sub = pc2025.filter(r => r.dayMaxAud >= b.min && r.dayMaxAud < b.max);
  const full = sub.filter(r => r.statusNum === 2).length;
  const busyFull = sub.filter(r => r.statusNum >= 1).length;
  return {
    label: b.label, n: sub.length,
    fullPct: sub.length ? +((full / sub.length) * 100).toFixed(1) : null,
    busyOrFullPct: sub.length ? +((busyFull / sub.length) * 100).toFixed(1) : null
  };
});
console.log('\n2025 Actual Audience vs Congestion Log Full Rate:');
console.table(buckets);

// Run OLS+HC3 on 2025 congestion_panel with actual dayMaxAud (in 1,000s)
function invertMatrix(A) {
  const n = A.length;
  const M = A.map((row, i) => [...row, ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0))]);
  for (let i = 0; i < n; i++) {
    let mr = i; for (let k = i + 1; k < n; k++) if (Math.abs(M[k][i]) > Math.abs(M[mr][i])) mr = k;
    [M[i], M[mr]] = [M[mr], M[i]];
    const piv = M[i][i]; for (let j = 0; j < 2 * n; j++) M[i][j] /= piv;
    for (let k = 0; k < n; k++) { if (k === i) continue; const f = M[k][i]; for (let j = 0; j < 2 * n; j++) M[k][j] -= f * M[i][j]; }
  }
  return M.map(r => r.slice(n));
}
function normalP(z) {
  const x = Math.abs(z) / Math.SQRT2, t = 1 / (1 + 0.3275911 * x);
  return 1 - (1 - (((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t) * Math.exp(-x * x));
}
function runOLS(rows, yFn, specs) {
  const n = rows.length, k = specs.length + 1;
  const X = rows.map(r => [1, ...specs.map(f => f.fn(r))]), y = rows.map(yFn);
  const XtX = Array.from({ length: k }, () => new Array(k).fill(0)), Xty = new Array(k).fill(0);
  for (let i = 0; i < n; i++) for (let a = 0; a < k; a++) { Xty[a] += X[i][a] * y[i]; for (let b = 0; b < k; b++) XtX[a][b] += X[i][a] * X[i][b]; }
  const inv = invertMatrix(XtX), beta = inv.map(row => row.reduce((s, v, j) => s + v * Xty[j], 0));
  const resid = new Array(n), h = new Array(n), ym = y.reduce((s, v) => s + v, 0) / n;
  let rss = 0, tss = 0;
  for (let i = 0; i < n; i++) {
    let p = 0; for (let a = 0; a < k; a++) p += X[i][a] * beta[a];
    resid[i] = y[i] - p; rss += resid[i] ** 2; tss += (y[i] - ym) ** 2;
    let hi = 0; for (let a = 0; a < k; a++) { let tmp = 0; for (let b = 0; b < k; b++) tmp += inv[a][b] * X[i][b]; hi += X[i][a] * tmp; }
    h[i] = hi;
  }
  const r2 = 1 - rss / tss, fStat = ((tss - rss) / (k - 1)) / (rss / (n - k));
  const meat = Array.from({ length: k }, () => new Array(k).fill(0));
  for (let i = 0; i < n; i++) {
    const w = (resid[i] ** 2) / (Math.max(0.05, 1 - h[i]) ** 2);
    for (let a = 0; a < k; a++) for (let b = 0; b < k; b++) meat[a][b] += w * X[i][a] * X[i][b];
  }
  const tmpM = Array.from({ length: k }, (_, a) => Array.from({ length: k }, (_, b) => { let s = 0; for (let m = 0; m < k; m++) s += inv[a][m] * meat[m][b]; return s; }));
  const cov = Array.from({ length: k }, (_, a) => Array.from({ length: k }, (_, b) => { let s = 0; for (let m = 0; m < k; m++) s += tmpM[a][m] * inv[m][b]; return s; }));
  const names = ['Intercept', ...specs.map(f => f.name)];
  return {
    n, r2: +r2.toFixed(4), fStat: +fStat.toFixed(2),
    coefs: names.map((name, j) => {
      const se = Math.sqrt(Math.max(0, cov[j][j])), t = se > 0 ? beta[j] / se : 0, p = normalP(t);
      return { name, beta: +beta[j].toFixed(4), seHC3: +se.toFixed(4), t: +t.toFixed(3), p: +p.toFixed(5), sig: p < 0.001 ? '***' : p < 0.01 ? '**' : p < 0.05 ? '*' : '' };
    })
  };
}

const m2025 = runOLS(pc2025, r => (r.statusNum === 2 ? 1 : 0), [
  { name: 'aud_1000', fn: r => r.aud_1000 },
  { name: 'isWeekend', fn: r => r.isWeekend },
  { name: 'isRain', fn: r => r.isRain },
  { name: 'isAfternoon_13_18', fn: r => (r.hour >= 13 && r.hour <= 18 ? 1 : 0) },
  ...['P1A', 'P1B', 'P2', 'P4', 'P5', 'P6', 'P7', 'P8', 'P9', 'P10'].map(z => ({ name: 'zone_' + z, fn: r => (r.zone === z ? 1 : 0) }))
]);
console.log('\n=== 2025 Congestion Model with Actual Audience (N=' + m2025.n + ', R2=' + m2025.r2 + ', F=' + m2025.fStat + ') ===');
console.table(m2025.coefs);

// Update bundle with 2025 audience analysis
const bundle = JSON.parse(fs.readFileSync(path.join(procDir, 'webapp_bundle.json'), 'utf8'));
bundle.kcisa2025Summary = {
  totalRecords: kcisa.length,
  concertHours: kMap.size > 0 ? kcisa.filter(r => r.TITLE && !r.TITLE.includes('공연관람객수:0')).length : 0,
  audBuckets: buckets,
  m2025: { ...m2025, coefs: m2025.coefs.slice(0, 7) } // summary + P1A/P1B
};
bundle.m2025Full = m2025;
fs.writeFileSync(path.join(procDir, 'webapp_bundle.json'), JSON.stringify(bundle, null, 2), 'utf8');
