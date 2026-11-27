const fs = require('fs');
const path = require('path');

const rawDir = path.join(__dirname, '..', 'data', 'raw');
const procDir = path.join(__dirname, '..', 'data', 'processed');

function invertMatrix(A) {
  const n = A.length;
  const M = A.map((row, i) => [...row, ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0))]);
  for (let i = 0; i < n; i++) {
    let mr = i; for (let k = i + 1; k < n; k++) if (Math.abs(M[k][i]) > Math.abs(M[mr][i])) mr = k;
    [M[i], M[mr]] = [M[mr], M[i]];
    const piv = M[i][i];
    if (Math.abs(piv) < 1e-12) throw new Error('Singular at ' + i);
    for (let j = 0; j < 2 * n; j++) M[i][j] /= piv;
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
  const r2 = 1 - rss / tss, adjR2 = 1 - (1 - r2) * (n - 1) / (n - k);
  const meat = Array.from({ length: k }, () => new Array(k).fill(0));
  for (let i = 0; i < n; i++) {
    const w = (resid[i] ** 2) / (Math.max(0.05, 1 - h[i]) ** 2);
    for (let a = 0; a < k; a++) for (let b = 0; b < k; b++) meat[a][b] += w * X[i][a] * X[i][b];
  }
  const tmpM = Array.from({ length: k }, (_, a) => Array.from({ length: k }, (_, b) => { let s = 0; for (let m = 0; m < k; m++) s += inv[a][m] * meat[m][b]; return s; }));
  const cov = Array.from({ length: k }, (_, a) => Array.from({ length: k }, (_, b) => { let s = 0; for (let m = 0; m < k; m++) s += tmpM[a][m] * inv[m][b]; return s; }));
  const names = ['Intercept', ...specs.map(f => f.name)];
  return {
    n, r2: +r2.toFixed(4), adjR2: +adjR2.toFixed(4),
    coefs: names.map((name, j) => {
      const se = Math.sqrt(Math.max(0, cov[j][j])), t = se > 0 ? beta[j] / se : 0, p = normalP(t);
      return { name, beta: +beta[j].toFixed(4), t: +t.toFixed(3), p: +p.toFixed(5), sig: p < 0.001 ? '***' : p < 0.01 ? '**' : p < 0.05 ? '*' : '' };
    })
  };
}

// 1. Test 2024.07 WITH FULL HOUR FIXED EFFECTS (8..22 -> 9..22 dummies)
const hp = JSON.parse(fs.readFileSync(path.join(procDir, 'hourly_panel_202407.json'), 'utf8'))
  .filter(r => r.isLeftTruncated === 0 && r.hour >= 8 && r.hour <= 22);
const hrDummies24 = Array.from({ length: 14 }, (_, i) => ({ name: 'hr_' + (9 + i), fn: r => r.hour === (9 + i) ? 1 : 0 }));
const m24FE = runOLS(hp, r => Math.log(Math.max(1, r.occClean)), [
  { name: 'hasMega', fn: r => r.hasMega },
  { name: 'hasMidSmall', fn: r => r.hasMidSmall },
  { name: 'isRain', fn: r => r.isRain },
  { name: 'temp', fn: r => r.temp ?? 25 },
  { name: 'humidity', fn: r => r.humidity ?? 75 },
  { name: 'wind', fn: r => r.wind ?? 2 },
  ...hrDummies24
]);
console.log('=== 1. 2024.07 ln(Occ) WITH Full Hour Fixed Effects (N=' + m24FE.n + ', R2=' + m24FE.r2 + ') ===');
console.table(m24FE.coefs.slice(0, 8));

// 2. Test 2025-2026 WITH Hour Fixed Effects
const pcPanel = JSON.parse(fs.readFileSync(path.join(procDir, 'congestion_panel.json'), 'utf8'));
const w25 = JSON.parse(fs.readFileSync(path.join(rawDir, 'weather_2025_2026.json'), 'utf8')).hourly;
const w25Map = new Map();
w25.time.forEach((t, i) => w25Map.set(t, { hum: w25.relative_humidity_2m[i], wind: w25.wind_speed_10m[i] }));
const td = new TextDecoder('euc-kr');
const mpLines = td.decode(fs.readFileSync(path.join(rawDir, 'monthly_parking.csv'))).trim().split(/\r?\n/).slice(1);
const byM = {};
for (const ln of mpLines) {
  const [yr, moStr, loc, cnt] = ln.split(',').map(s => s.trim());
  if (!loc || !loc.includes('올림픽')) continue;
  const m = Number(moStr.replace(/[^0-9]/g, ''));
  (byM[m] = byM[m] || []).push(Number(cnt));
}
const mMean = {}; let totM = 0;
for (let m = 1; m <= 12; m++) { mMean[m] = byM[m].reduce((a, b) => a + b, 0) / byM[m].length; totM += mMean[m]; }
const mIdx = {}; for (let m = 1; m <= 12; m++) mIdx[m] = +(mMean[m] / (totM / 12)).toFixed(4);

const pcRich = pcPanel.map(r => {
  const m = Number(r.regDate.slice(5, 7));
  const wm = w25Map.get(`${r.regDate}T${String(r.hour).padStart(2, '0')}:00`) || { hum: 60, wind: 2 };
  return { ...r, monthIdx: mIdx[m], hum: wm.hum ?? 60, wind: wm.wind ?? 2 };
});
const hrs25 = [...new Set(pcRich.map(r => r.hour))].sort((a, b) => a - b).slice(1);
const hrDummies25 = hrs25.map(h => ({ name: 'hr_' + h, fn: r => r.hour === h ? 1 : 0 })).filter(sp => new Set(pcRich.map(sp.fn)).size > 1);
const zoneDummies = ['P1A', 'P1B', 'P2', 'P4', 'P5', 'P6', 'P7', 'P8', 'P9', 'P10'].map(z => ({ name: 'zone_' + z, fn: r => r.zone === z ? 1 : 0 }));
const m25FE = runOLS(pcRich, r => r.statusNum, [
  { name: 'isWeekend', fn: r => r.isWeekend },
  { name: 'hasAnyConcert', fn: r => r.hasAnyConcert },
  { name: 'monthIdx', fn: r => r.monthIdx },
  { name: 'isRain', fn: r => r.isRain },
  { name: 'temp', fn: r => r.temp },
  { name: 'hum', fn: r => r.hum },
  ...zoneDummies,
  ...hrDummies25
]);
console.log('\n=== 2. 2025-2026 Status WITH Hour FE (N=' + m25FE.n + ', R2=' + m25FE.r2 + ', AdjR2=' + m25FE.adjR2 + ') ===');
console.table(m25FE.coefs.slice(0, 7));

// 3. 5-Fold Cross Validation on Zone Severity Prediction: Static Zone Mean vs Empirical Shrinkage (Zone x TimeBin x Weekend)
const zonesMain = ['P5', 'P6', 'P2', 'P4', 'P7', 'P1A', 'P1B'];
const pc7 = pcRich.filter(r => zonesMain.includes(r.zone));
const timeBin = h => h < 13 ? 'M' : h <= 18 ? 'A' : 'E';
let sseStatic = 0, sseDynamic = 0;
const nFolds = 5;
for (let fold = 0; fold < nFolds; fold++) {
  const train = pc7.filter((_, i) => i % nFolds !== fold);
  const test = pc7.filter((_, i) => i % nFolds === fold);
  for (const r of test) {
    const zTrain = train.filter(t => t.zone === r.zone);
    const statPred = zTrain.reduce((s, t) => s + t.statusNum / 2, 0) / zTrain.length;
    // Shrinkage towards zone mean and cell (zone, timeBin, isWeekend)
    const tb = timeBin(r.hour);
    const ztb = zTrain.filter(t => timeBin(t.hour) === tb);
    const zw = zTrain.filter(t => t.isWeekend === r.isWeekend);
    const zwb = zTrain.filter(t => t.isWeekend === r.isWeekend && timeBin(t.hour) === tb);
    // Bayesian shrinkage with pseudo-count k=6
    const pZ = statPred;
    const pTB = ztb.length ? (ztb.reduce((s, t) => s + t.statusNum / 2, 0) + 6 * pZ) / (ztb.length + 6) : pZ;
    const pWB = zwb.length ? (zwb.reduce((s, t) => s + t.statusNum / 2, 0) + 6 * pTB) / (zwb.length + 6) : pTB;
    // Combine weekday shift smoothly
    const y = r.statusNum / 2;
    sseStatic += (statPred - y) ** 2;
    sseDynamic += (pWB - y) ** 2;
  }
}
console.log('\n=== 3. 5-Fold CV Zone Congestion Brier/MSE (N=' + pc7.length + ', 7 Visitor Zones) ===');
console.log({
  staticZoneMean_MSE: +(sseStatic / pc7.length).toFixed(5),
  shrinkageDynamic_MSE: +(sseDynamic / pc7.length).toFixed(5),
  improvement_pct: +(((sseStatic - sseDynamic) / sseStatic) * 100).toFixed(2) + '%'
});

// 4. Today Nowcasting Backtest on 2024.07 (N=435): Given actual vs profile at t0, test lag dt=1h, 2h, 3h with exponential decay
const bundle = JSON.parse(fs.readFileSync(path.join(procDir, 'webapp_bundle.json'), 'utf8'));
const hpByDay = new Map();
for (const r of hp) {
  if (!hpByDay.has(r.date)) hpByDay.set(r.date, new Map());
  hpByDay.get(r.date).set(r.hour, r);
}
function basePred(r) {
  const dp = bundle.dayProfiles15m.find(x => x.min === r.hour * 60);
  if (!dp) return 600;
  if (r.hasMega) return dp.broad_occ && r.dayNum >= 20 && r.dayNum <= 21 ? dp.broad_occ : (dp.idol_occ || 900);
  if (r.hasMidSmall) return dp.mid_occ || 700;
  return dp.wkd_occ || 550;
}
for (const tauHr of [2, 3, 4, 6]) {
  let aeBase = 0, aeNow = 0, cnt = 0;
  for (const [dt, m] of hpByDay.entries()) {
    for (let h0 = 8; h0 <= 19; h0++) {
      const r0 = m.get(h0);
      if (!r0) continue;
      const err0 = r0.occClean - basePred(r0);
      for (const lead of [1, 2, 3]) {
        const r1 = m.get(h0 + lead);
        if (!r1) continue;
        const bp = basePred(r1);
        const nowP = Math.max(0, bp + err0 * Math.exp(-lead / tauHr));
        aeBase += Math.abs(bp - r1.occClean);
        aeNow += Math.abs(nowP - r1.occClean);
        cnt++;
      }
    }
  }
  console.log(`Nowcasting lead 1-3h (tau=${tauHr}h, N=${cnt}): Base MAE=${(aeBase / cnt).toFixed(1)} -> Nowcast MAE=${(aeNow / cnt).toFixed(1)} (${(((aeBase - aeNow) / aeBase) * 100).toFixed(1)}% reduction)`);
}
