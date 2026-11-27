const fs = require('fs');
const path = require('path');

const procDir = path.join(__dirname, '..', 'data', 'processed');
const panel = JSON.parse(fs.readFileSync(path.join(procDir, 'hourly_panel_202407.json'), 'utf8'));
const pcPanel = JSON.parse(fs.readFileSync(path.join(procDir, 'congestion_panel.json'), 'utf8'));
const bundle = JSON.parse(fs.readFileSync(path.join(procDir, 'webapp_bundle.json'), 'utf8'));

// Reuse OLS+HC3
function invertMatrix(A) {
  const n = A.length;
  const M = A.map((row, i) => [...row, ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0))]);
  for (let i = 0; i < n; i++) {
    let maxRow = i;
    for (let k = i + 1; k < n; k++) if (Math.abs(M[k][i]) > Math.abs(M[maxRow][i])) maxRow = k;
    [M[i], M[maxRow]] = [M[maxRow], M[i]];
    const piv = M[i][i];
    for (let j = 0; j < 2 * n; j++) M[i][j] /= piv;
    for (let k = 0; k < n; k++) {
      if (k === i) continue;
      const f = M[k][i];
      for (let j = 0; j < 2 * n; j++) M[k][j] -= f * M[i][j];
    }
  }
  return M.map(r => r.slice(n));
}
function normalPValue(z) {
  const x = Math.abs(z) / Math.SQRT2, t = 1 / (1 + 0.3275911 * x);
  const erf = 1 - (((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t) * Math.exp(-x * x);
  return 1 - erf;
}
function runOLS(rows, yFn, featureSpecs) {
  const n = rows.length, k = featureSpecs.length + 1;
  const X = rows.map(r => [1, ...featureSpecs.map(f => f.fn(r))]);
  const y = rows.map(yFn);
  const XtX = Array.from({ length: k }, () => new Array(k).fill(0)), Xty = new Array(k).fill(0);
  for (let i = 0; i < n; i++) for (let a = 0; a < k; a++) {
    Xty[a] += X[i][a] * y[i];
    for (let b = 0; b < k; b++) XtX[a][b] += X[i][a] * X[i][b];
  }
  const inv = invertMatrix(XtX);
  const beta = inv.map(row => row.reduce((s, v, j) => s + v * Xty[j], 0));
  const resid = new Array(n), h = new Array(n);
  const ym = y.reduce((s, v) => s + v, 0) / n;
  let rss = 0, tss = 0;
  for (let i = 0; i < n; i++) {
    let p = 0; for (let a = 0; a < k; a++) p += X[i][a] * beta[a];
    resid[i] = y[i] - p; rss += resid[i] ** 2; tss += (y[i] - ym) ** 2;
    let hi = 0; for (let a = 0; a < k; a++) { let tmp = 0; for (let b = 0; b < k; b++) tmp += inv[a][b] * X[i][b]; hi += X[i][a] * tmp; }
    h[i] = hi;
  }
  const r2 = 1 - rss / tss, adjR2 = 1 - (1 - r2) * (n - 1) / (n - k);
  const rmse = Math.sqrt(rss / n), mae = resid.reduce((s, e) => s + Math.abs(e), 0) / n;
  const fStat = ((tss - rss) / (k - 1)) / (rss / (n - k));
  const meat = Array.from({ length: k }, () => new Array(k).fill(0));
  for (let i = 0; i < n; i++) {
    const w = (resid[i] ** 2) / (Math.max(0.05, 1 - h[i]) ** 2);
    for (let a = 0; a < k; a++) for (let b = 0; b < k; b++) meat[a][b] += w * X[i][a] * X[i][b];
  }
  const tmpM = Array.from({ length: k }, (_, a) => Array.from({ length: k }, (_, b) => { let s = 0; for (let m = 0; m < k; m++) s += inv[a][m] * meat[m][b]; return s; }));
  const cov = Array.from({ length: k }, (_, a) => Array.from({ length: k }, (_, b) => { let s = 0; for (let m = 0; m < k; m++) s += tmpM[a][m] * inv[m][b]; return s; }));
  const names = ['Intercept', ...featureSpecs.map(f => f.name)];
  const coefs = names.map((name, j) => {
    const se = Math.sqrt(Math.max(0, cov[j][j]));
    const t = se > 0 ? beta[j] / se : 0;
    const p = normalPValue(t);
    return { name, beta: +beta[j].toFixed(4), seHC3: +se.toFixed(4), t: +t.toFixed(3), p: +p.toFixed(5), sig: p < 0.001 ? '***' : p < 0.01 ? '**' : p < 0.05 ? '*' : '' };
  });
  return { n, r2: +r2.toFixed(4), adjR2: +adjR2.toFixed(4), rmse: +rmse.toFixed(1), mae: +mae.toFixed(1), fStat: +fStat.toFixed(2), coefs };
}

// Enrich July 3-31 daytime rows with artist demographic / multi-venue indicator
const valid = panel.filter(r => r.isLeftTruncated === 0 && r.hour >= 8 && r.hour <= 22).map(r => {
  const isBroadDemo = (r.date === '2024-07-20' || r.date === '2024-07-21') ? 1 : 0; // SG Wannabe (adult/general)
  const isIdolMega = (r.hasMega === 1 && !isBroadDemo) ? 1 : 0; // THE BOYZ, Baekhyun
  const isDualConcert = (r.date === '2024-07-06' || r.date === '2024-07-13' || r.date === '2024-07-14' || r.date === '2024-07-20' || r.date === '2024-07-21') ? 1 : 0;
  return { ...r, isBroadDemo, isIdolMega, isDualConcert };
});

const hrDummies = [];
for (let hr = 9; hr <= 22; hr++) hrDummies.push({ name: `hr_${hr}`, fn: r => (r.hour === hr ? 1 : 0) });

// Compare: Old Regime Model vs Refined Demographic+Venue Model (both Level and Log)
const m_old = runOLS(valid, r => r.occClean, [
  { name: 'FriMega', fn: r => (!r.isWeekend && r.hasMega ? 1 : 0) },
  { name: 'WkendMidSmall', fn: r => (r.isWeekend && !r.hasMega && r.hasMidSmall ? 1 : 0) },
  { name: 'WkendMega', fn: r => (r.isWeekend && r.hasMega ? 1 : 0) },
  { name: 'isRain', fn: r => r.isRain },
  { name: 'WkendMega_x_Rain', fn: r => (r.isWeekend && r.hasMega && r.isRain ? 1 : 0) },
  ...hrDummies
]);

const m_refinedLevel = runOLS(valid, r => r.occClean, [
  { name: 'IdolMega_KSPO', fn: r => r.isIdolMega },
  { name: 'BroadDemoMega_KSPO', fn: r => r.isBroadDemo },
  { name: 'MidSmallOnly', fn: r => (!r.hasMega && r.hasMidSmall ? 1 : 0) },
  { name: 'isDualConcert', fn: r => r.isDualConcert },
  { name: 'isRain', fn: r => r.isRain },
  { name: 'Mega_x_Rain', fn: r => (r.hasMega && r.isRain ? 1 : 0) },
  ...hrDummies
]);

const m_refinedLog = runOLS(valid, r => Math.log(r.occClean), [
  { name: 'IdolMega_KSPO', fn: r => r.isIdolMega },
  { name: 'BroadDemoMega_KSPO', fn: r => r.isBroadDemo },
  { name: 'MidSmallOnly', fn: r => (!r.hasMega && r.hasMidSmall ? 1 : 0) },
  { name: 'isDualConcert', fn: r => r.isDualConcert },
  { name: 'isRain', fn: r => r.isRain },
  { name: 'Mega_x_Rain', fn: r => (r.hasMega && r.isRain ? 1 : 0) },
  ...hrDummies
]);

console.log('=== Old Model (Level) ===', { R2: m_old.r2, MAE: m_old.mae, RMSE: m_old.rmse });
console.log('=== Refined Model (Level, separating Idol vs Broad/Adult Concert + Dual Venue) ===', { R2: m_refinedLevel.r2, AdjR2: m_refinedLevel.adjR2, MAE: m_refinedLevel.mae, RMSE: m_refinedLevel.rmse, F: m_refinedLevel.fStat });
console.table(m_refinedLevel.coefs.filter(c => !c.name.startsWith('hr_')));

console.log('=== Refined Model (Log) ===', { R2: m_refinedLog.r2, AdjR2: m_refinedLog.adjR2, F: m_refinedLog.fStat });
console.table(m_refinedLog.coefs.filter(c => !c.name.startsWith('hr_')));

// Also inspect 15-min event study separately for Idol KSPO vs Broad/Adult KSPO!
// And check 2025-2026 congestion_panel.json by month/season & artist type
const pcWithMonth = pcPanel.map(r => ({ ...r, month: Number(r.regDate.slice(5, 7)) }));
const m_pcSeason = runOLS(pcWithMonth, r => (r.statusNum === 2 ? 1 : 0), [
  { name: 'isWeekend', fn: r => r.isWeekend },
  { name: 'hasKspo', fn: r => r.hasKspo },
  { name: 'isPeakSeason_5_10_11', fn: r => ([5, 9, 10, 11].includes(r.month) ? 1 : 0) },
  { name: 'isRain', fn: r => r.isRain },
  { name: 'isAfternoon_13_18', fn: r => (r.hour >= 13 && r.hour <= 18 ? 1 : 0) },
  ...['P1A', 'P1B', 'P2', 'P4', 'P5', 'P6', 'P7', 'P8', 'P9', 'P10'].map(z => ({ name: 'zone_' + z, fn: r => (r.zone === z ? 1 : 0) }))
]);
console.log('\n=== 2025-2026 Congestion Panel (N=699) with Peak Season ===', { R2: m_pcSeason.r2, F: m_pcSeason.fStat });
console.table(m_pcSeason.coefs.slice(0, 7));

bundle.m_refinedLevel = { ...m_refinedLevel, coefs: m_refinedLevel.coefs.filter(c => !c.name.startsWith('hr_')) };
bundle.m_refinedLog = { ...m_refinedLog, coefs: m_refinedLog.coefs.filter(c => !c.name.startsWith('hr_')) };
fs.writeFileSync(path.join(procDir, 'webapp_bundle.json'), JSON.stringify(bundle, null, 2), 'utf8');
console.log('Saved m_refinedLevel & m_refinedLog to webapp_bundle.json');
