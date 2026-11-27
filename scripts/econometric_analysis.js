const fs = require('fs');
const path = require('path');

const procDir = path.join(__dirname, '..', 'data', 'processed');
const panel = JSON.parse(fs.readFileSync(path.join(procDir, 'hourly_panel_202407.json'), 'utf8'));
const pcPanel = JSON.parse(fs.readFileSync(path.join(procDir, 'congestion_panel.json'), 'utf8'));

// ==========================================
// Linear Algebra & Econometric Helpers (OLS + HC3 + VIF)
// ==========================================
function invertMatrix(A) {
  const n = A.length;
  const M = A.map((row, i) => [...row, ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0))]);
  for (let i = 0; i < n; i++) {
    let maxRow = i;
    for (let k = i + 1; k < n; k++) {
      if (Math.abs(M[k][i]) > Math.abs(M[maxRow][i])) maxRow = k;
    }
    [M[i], M[maxRow]] = [M[maxRow], M[i]];
    const piv = M[i][i];
    if (Math.abs(piv) < 1e-12) throw new Error('Singular matrix at col ' + i);
    for (let j = 0; j < 2 * n; j++) M[i][j] /= piv;
    for (let k = 0; k < n; k++) {
      if (k === i) continue;
      const factor = M[k][i];
      for (let j = 0; j < 2 * n; j++) M[k][j] -= factor * M[i][j];
    }
  }
  return M.map(row => row.slice(n));
}

function normalPValue(z) {
  // Two-sided p-value using Abramowitz-Stegun erf approximation
  const x = Math.abs(z) / Math.SQRT2;
  const t = 1 / (1 + 0.3275911 * x);
  const a1 = 0.254829592, a2 = -0.284496736, a3 = 1.421413741, a4 = -1.453152027, a5 = 1.061405429;
  const erf = 1 - (((((a5 * t + a4) * t) + a3) * t + a2) * t + a1) * t * Math.exp(-x * x);
  return 1 - erf;
}

function runOLS(rows, yFn, featureSpecs) {
  // featureSpecs: [{ name, fn }] (intercept added automatically)
  const n = rows.length;
  const k = featureSpecs.length + 1;
  const X = rows.map(r => [1, ...featureSpecs.map(f => f.fn(r))]);
  const y = rows.map(yFn);

  // XtX and Xty
  const XtX = Array.from({ length: k }, () => new Array(k).fill(0));
  const Xty = new Array(k).fill(0);
  for (let i = 0; i < n; i++) {
    for (let a = 0; a < k; a++) {
      Xty[a] += X[i][a] * y[i];
      for (let b = 0; b < k; b++) {
        XtX[a][b] += X[i][a] * X[i][b];
      }
    }
  }
  const XtXInv = invertMatrix(XtX);
  const beta = XtXInv.map(row => row.reduce((s, v, j) => s + v * Xty[j], 0));

  // Predictions, residuals, leverage h_i
  const yhat = new Array(n);
  const resid = new Array(n);
  const h = new Array(n);
  let yMean = y.reduce((s, v) => s + v, 0) / n;
  let rss = 0, tss = 0;

  for (let i = 0; i < n; i++) {
    let p = 0;
    for (let a = 0; a < k; a++) p += X[i][a] * beta[a];
    yhat[i] = p;
    resid[i] = y[i] - p;
    rss += resid[i] * resid[i];
    tss += (y[i] - yMean) ** 2;

    // h_i = x_i' (X'X)^-1 x_i
    let hi = 0;
    for (let a = 0; a < k; a++) {
      let tmp = 0;
      for (let b = 0; b < k; b++) tmp += XtXInv[a][b] * X[i][b];
      hi += X[i][a] * tmp;
    }
    h[i] = hi;
  }

  const r2 = 1 - rss / tss;
  const adjR2 = 1 - (1 - r2) * (n - 1) / (n - k);
  const fStat = ((tss - rss) / (k - 1)) / (rss / (n - k));

  // HC3 sandwich covariance: XtXInv * (sum_i x_i x_i' e_i^2 / (1 - h_i)^2) * XtXInv
  const meat = Array.from({ length: k }, () => new Array(k).fill(0));
  for (let i = 0; i < n; i++) {
    const denom = Math.max(0.05, 1 - h[i]);
    const w = (resid[i] * resid[i]) / (denom * denom);
    for (let a = 0; a < k; a++) {
      for (let b = 0; b < k; b++) {
        meat[a][b] += w * X[i][a] * X[i][b];
      }
    }
  }
  // temp = XtXInv * meat
  const temp = Array.from({ length: k }, (_, a) =>
    Array.from({ length: k }, (_, b) => {
      let s = 0;
      for (let m = 0; m < k; m++) s += XtXInv[a][m] * meat[m][b];
      return s;
    })
  );
  // cov = temp * XtXInv
  const covHC3 = Array.from({ length: k }, (_, a) =>
    Array.from({ length: k }, (_, b) => {
      let s = 0;
      for (let m = 0; m < k; m++) s += temp[a][m] * XtXInv[m][b];
      return s;
    })
  );

  const names = ['Intercept', ...featureSpecs.map(f => f.name)];
  const coefs = names.map((name, j) => {
    const se = Math.sqrt(Math.max(0, covHC3[j][j]));
    const t = se > 0 ? beta[j] / se : 0;
    const p = normalPValue(t);
    const sig = p < 0.001 ? '***' : p < 0.01 ? '**' : p < 0.05 ? '*' : '';
    return { name, beta: +beta[j].toFixed(4), seHC3: +se.toFixed(4), t: +t.toFixed(3), p: +p.toFixed(5), sig };
  });

  // Compute max VIF among non-intercept predictors
  let maxVif = 1;
  if (featureSpecs.length > 1) {
    for (let j = 0; j < featureSpecs.length; j++) {
      const otherSpecs = featureSpecs.filter((_, idx) => idx !== j);
      const Xo = rows.map(r => [1, ...otherSpecs.map(f => f.fn(r))]);
      const yo = rows.map(r => featureSpecs[j].fn(r));
      const ko = otherSpecs.length + 1;
      const XoTXo = Array.from({ length: ko }, () => new Array(ko).fill(0));
      const XoTyo = new Array(ko).fill(0);
      for (let i = 0; i < n; i++) {
        for (let a = 0; a < ko; a++) {
          XoTyo[a] += Xo[i][a] * yo[i];
          for (let b = 0; b < ko; b++) XoTXo[a][b] += Xo[i][a] * Xo[i][b];
        }
      }
      try {
        const inv = invertMatrix(XoTXo);
        const bo = inv.map(row => row.reduce((s, v, m) => s + v * XoTyo[m], 0));
        const ym = yo.reduce((s, v) => s + v, 0) / n;
        let rs = 0, ts = 0;
        for (let i = 0; i < n; i++) {
          let pr = 0;
          for (let a = 0; a < ko; a++) pr += Xo[i][a] * bo[a];
          rs += (yo[i] - pr) ** 2;
          ts += (yo[i] - ym) ** 2;
        }
        const r2j = ts > 0 ? 1 - rs / ts : 0;
        const vif = r2j < 0.9999 ? 1 / (1 - r2j) : 9999;
        if (vif > maxVif) maxVif = vif;
      } catch (e) {}
    }
  }

  return { n, k, r2: +r2.toFixed(4), adjR2: +adjR2.toFixed(4), fStat: +fStat.toFixed(2), maxVif: +maxVif.toFixed(2), coefs };
}

function welchTTest(a, b) {
  const n1 = a.length, n2 = b.length;
  const m1 = a.reduce((s, x) => s + x, 0) / n1;
  const m2 = b.reduce((s, x) => s + x, 0) / n2;
  const v1 = a.reduce((s, x) => s + (x - m1) ** 2, 0) / (n1 - 1);
  const v2 = b.reduce((s, x) => s + (x - m2) ** 2, 0) / (n2 - 1);
  const se = Math.sqrt(v1 / n1 + v2 / n2);
  const t = (m1 - m2) / se;
  const p = normalPValue(t);
  return { n1, n2, m1: +m1.toFixed(2), m2: +m2.toFixed(2), diff: +(m1 - m2).toFixed(2), t: +t.toFixed(3), p: +p.toFixed(6) };
}

// ==========================================
// 1. Data Cleaning & Right-Censoring Comparison
// ==========================================
const daytime = panel.filter(r => r.hour >= 8 && r.hour <= 22); // 15 hours/day * 31 = 465 rows
const daytimeNoTrunc = daytime.filter(r => r.isLeftTruncated === 0); // July 3~31: 29 * 15 = 435 rows

const maxLongStayGap = Math.max(...panel.map(r => r.longStayDiff));
const avgLongStayGap = +(panel.reduce((s, r) => s + r.longStayDiff, 0) / panel.length).toFixed(1);

// ==========================================
// 2. Model 1 & 2: Hourly Occupancy (OLS + HC3 + Hour FE)
// ==========================================
const hourDummies = [];
for (let hr = 9; hr <= 22; hr++) {
  hourDummies.push({ name: `hr_${hr}`, fn: r => (r.hour === hr ? 1 : 0) });
}

const baseFeatures = [
  { name: 'isWeekend', fn: r => r.isWeekend },
  { name: 'hasMega', fn: r => r.hasMega },
  { name: 'hasMidSmall', fn: r => r.hasMidSmall },
  { name: 'hasFamily', fn: r => r.hasFamily },
  { name: 'isRain', fn: r => r.isRain },
  { name: 'temp_c', fn: r => r.temp - 26.5 }, // centered around July mean
  ...hourDummies
];

const interactFeatures = [
  { name: 'isWeekend', fn: r => r.isWeekend },
  { name: 'hasMega', fn: r => r.hasMega },
  { name: 'hasMidSmall', fn: r => r.hasMidSmall },
  { name: 'hasFamily', fn: r => r.hasFamily },
  { name: 'isRain', fn: r => r.isRain },
  { name: 'hasConcert_x_isRain', fn: r => r.hasConcert * r.isRain },
  { name: 'temp_c', fn: r => r.temp - 26.5 },
  ...hourDummies
];

const m1_occ = runOLS(daytimeNoTrunc, r => r.occClean, baseFeatures);
const m1_lnOcc = runOLS(daytimeNoTrunc.filter(r => r.occClean > 0), r => Math.log(r.occClean), baseFeatures);
const m2_interact = runOLS(daytimeNoTrunc, r => r.occClean, interactFeatures);
const m2_lnInteract = runOLS(daytimeNoTrunc.filter(r => r.occClean > 0), r => Math.log(r.occClean), interactFeatures);

// Regime model avoiding weekend-concert collinearity in July 2024:
// Ref = Non-concert Weekday; Regimes: Fri_Mega (7/12), Wkend_MidSmall (7/6-7), Wkend_Mega (7/13-14, 20-21, 27-28)
const regimeFeatures = [
  { name: 'regime_FriMega', fn: r => (r.isWeekend === 0 && r.hasMega === 1 ? 1 : 0) },
  { name: 'regime_WkendMidSmall', fn: r => (r.isWeekend === 1 && r.hasMega === 0 && r.hasMidSmall === 1 ? 1 : 0) },
  { name: 'regime_WkendMega', fn: r => (r.isWeekend === 1 && r.hasMega === 1 ? 1 : 0) },
  { name: 'hasFamily', fn: r => r.hasFamily },
  { name: 'isRain', fn: r => r.isRain },
  { name: 'regime_WkendMega_x_Rain', fn: r => (r.isWeekend === 1 && r.hasMega === 1 && r.isRain === 1 ? 1 : 0) },
  { name: 'temp_c', fn: r => r.temp - 26.5 },
  ...hourDummies
];
const m1_regime = runOLS(daytimeNoTrunc, r => r.occClean, regimeFeatures);
const m1_lnRegime = runOLS(daytimeNoTrunc.filter(r => r.occClean > 0), r => Math.log(r.occClean), regimeFeatures);

// Robustness: full 31 days including July 1-2
const m1_robustFull = runOLS(daytime, r => r.occClean, baseFeatures);

// ==========================================
// 3. Event Study: Hours Relative to Concert Start (relConcertHour -5 to +4)
// ==========================================
const eventStudy = [];
for (let d = -6; d <= 4; d++) {
  const megaRows = panel.filter(r => r.hasMega === 1 && r.relConcertHour === d);
  const midRows = panel.filter(r => r.hasMega === 0 && r.hasMidSmall === 1 && r.relConcertHour === d);
  const avgFn = (arr, fn) => arr.length ? +(arr.reduce((s, x) => s + fn(x), 0) / arr.length).toFixed(1) : null;
  eventStudy.push({
    relHour: d,
    mega_n: megaRows.length,
    mega_occ: avgFn(megaRows, r => r.occClean),
    mega_inflow: avgFn(megaRows, r => r.inflow),
    mega_outflow: avgFn(megaRows, r => r.outflow),
    mega_shortTurnPct: avgFn(megaRows, r => r.shortTurnRate * 100),
    mid_n: midRows.length,
    mid_occ: avgFn(midRows, r => r.occClean),
    mid_inflow: avgFn(midRows, r => r.inflow),
    mid_shortTurnPct: avgFn(midRows, r => r.shortTurnRate * 100)
  });
}

// ==========================================
// 4. Short-Turn Rate (<= 15min) Threshold & Saturation Analysis
// ==========================================
// Check how shortTurnRate behaves across occupancy bins (0-400, 400-800, 800-1200, 1200-1600, 1600+)
const occBins = [
  { label: '0~400대 (여유)', min: 0, max: 400 },
  { label: '400~800대 (보통)', min: 400, max: 800 },
  { label: '800~1,200대 (주의)', min: 800, max: 1200 },
  { label: '1,200~1,600대 (혼잡)', min: 1200, max: 1600 },
  { label: '1,600대+ (포화)', min: 1600, max: 99999 }
].map(bin => {
  const sub = daytimeNoTrunc.filter(r => r.occClean >= bin.min && r.occClean < bin.max);
  const avgShort = sub.length ? +(sub.reduce((s, r) => s + r.shortTurnRate * 100, 0) / sub.length).toFixed(2) : null;
  const avgIn = sub.length ? +(sub.reduce((s, r) => s + r.inflow, 0) / sub.length).toFixed(1) : null;
  return { ...bin, n: sub.length, avgShortTurnPct: avgShort, avgInflow: avgIn };
});

// Model 3: Short-turn rate regression on occupancy & quadratic occupancy & concert & rain
const m3_shortTurn = runOLS(daytimeNoTrunc.filter(r => r.inflow >= 10), r => r.shortTurnRate * 100, [
  { name: 'occ_100', fn: r => r.occClean / 100 },
  { name: 'occ_100_sq', fn: r => ((r.occClean - 650) / 100) ** 2 },
  { name: 'hasMega', fn: r => r.hasMega },
  { name: 'hasMidSmall', fn: r => r.hasMidSmall },
  { name: 'isRain', fn: r => r.isRain },
  ...hourDummies
]);

// Welch's t-test: Occupancy >= 1200 vs < 1200 on shortTurnRate (excluding 22:00 exit pickup anomaly or restricting to 10-20h)
const peakWindow = daytimeNoTrunc.filter(r => r.hour >= 10 && r.hour <= 20 && r.inflow >= 20);
const hiOcc = peakWindow.filter(r => r.occClean >= 1200).map(r => r.shortTurnRate * 100);
const loOcc = peakWindow.filter(r => r.occClean < 1200).map(r => r.shortTurnRate * 100);
const tTestThreshold1200 = hiOcc.length && loOcc.length ? welchTTest(hiOcc, loOcc) : null;

// ==========================================
// 5. Congestion Panel (2025-2026, 11 Parking Zones, N = 699)
// ==========================================
const zoneStats = {};
for (const r of pcPanel) {
  if (!zoneStats[r.zone]) zoneStats[r.zone] = { zone: r.zone, n: 0, full: 0, busy: 0, smooth: 0, kspoFull: 0, kspoN: 0, nonKspoFull: 0, nonKspoN: 0 };
  const z = zoneStats[r.zone];
  z.n++;
  if (r.statusNum === 2) z.full++;
  else if (r.statusNum === 1) z.busy++;
  else z.smooth++;
  if (r.hasKspo) {
    z.kspoN++;
    if (r.statusNum === 2) z.kspoFull++;
  } else {
    z.nonKspoN++;
    if (r.statusNum === 2) z.nonKspoFull++;
  }
}
const zoneSummary = Object.values(zoneStats).map(z => ({
  zone: z.zone,
  n: z.n,
  fullPct: +((z.full / z.n) * 100).toFixed(1),
  busyOrFullPct: +(((z.full + z.busy) / z.n) * 100).toFixed(1),
  kspoFullPct: z.kspoN ? +((z.kspoFull / z.kspoN) * 100).toFixed(1) : null,
  nonKspoFullPct: z.nonKspoN ? +((z.nonKspoFull / z.nonKspoN) * 100).toFixed(1) : null
})).sort((a, b) => b.fullPct - a.fullPct);

// Model 4: LPM for Full (만차=1) in congestion_panel
const zonesList = ['P1A', 'P1B', 'P2', 'P4', 'P5', 'P6', 'P7', 'P8', 'P9', 'P10']; // P11 as reference (check which has lowest full rate)
const m4_zoneFullLPM = runOLS(pcPanel, r => (r.statusNum === 2 ? 1 : 0), [
  { name: 'isWeekend', fn: r => r.isWeekend },
  { name: 'hasKspo', fn: r => r.hasKspo },
  { name: 'hasAnyConcert', fn: r => r.hasAnyConcert },
  { name: 'isRain', fn: r => r.isRain },
  { name: 'isAfternoon_13_18', fn: r => (r.hour >= 13 && r.hour <= 18 ? 1 : 0) },
  ...zonesList.map(zn => ({ name: `zone_${zn}`, fn: r => (r.zone === zn ? 1 : 0) }))
]);

// Rain effect check on weekdays vs weekends in July 2024
const wkdayRows = daytimeNoTrunc.filter(r => r.isWeekend === 0 && r.hasConcert === 0);
const wkdayRain = wkdayRows.filter(r => r.isRain === 1).map(r => r.occClean);
const wkdayDry = wkdayRows.filter(r => r.isRain === 0).map(r => r.occClean);
const tTestRainWkday = wkdayRain.length && wkdayDry.length ? welchTTest(wkdayRain, wkdayDry) : null;

const concertRows = daytimeNoTrunc.filter(r => r.hasConcert === 1);
const concertRain = concertRows.filter(r => r.isRain === 1).map(r => r.occClean);
const concertDry = concertRows.filter(r => r.isRain === 0).map(r => r.occClean);
const tTestRainConcert = concertRain.length && concertDry.length ? welchTTest(concertRain, concertDry) : null;

// Hourly profile for non-concert weekday, mid/small concert day, mega concert day
const hourlyProfiles = [];
for (let hr = 0; hr < 24; hr++) {
  const wkd = panel.filter(r => r.isLeftTruncated === 0 && r.hour === hr && r.isWeekend === 0 && r.hasConcert === 0);
  const mid = panel.filter(r => r.isLeftTruncated === 0 && r.hour === hr && r.hasMega === 0 && r.hasMidSmall === 1);
  const mega = panel.filter(r => r.isLeftTruncated === 0 && r.hour === hr && r.hasMega === 1);
  const mean = (a, fn) => a.length ? +(a.reduce((s, x) => s + fn(x), 0) / a.length).toFixed(1) : null;
  hourlyProfiles.push({
    hour: hr,
    wkd_occ: mean(wkd, r => r.occClean),
    wkd_in: mean(wkd, r => r.inflow),
    wkd_short: mean(wkd, r => r.shortTurnRate * 100),
    mid_occ: mean(mid, r => r.occClean),
    mid_in: mean(mid, r => r.inflow),
    mega_occ: mean(mega, r => r.occClean),
    mega_in: mean(mega, r => r.inflow),
    mega_out: mean(mega, r => r.outflow),
    mega_short: mean(mega, r => r.shortTurnRate * 100)
  });
}

const results = {
  dataQuality: { maxLongStayGap, avgLongStayGap, nPanelFull: panel.length, nDaytimeNoTrunc: daytimeNoTrunc.length, nCongestion: pcPanel.length },
  m1_occ: { ...m1_occ, coefs: m1_occ.coefs.filter(c => !c.name.startsWith('hr_')) },
  m1_lnOcc: { ...m1_lnOcc, coefs: m1_lnOcc.coefs.filter(c => !c.name.startsWith('hr_')) },
  m1_regime: { ...m1_regime, coefs: m1_regime.coefs.filter(c => !c.name.startsWith('hr_')) },
  m1_lnRegime: { ...m1_lnRegime, coefs: m1_lnRegime.coefs.filter(c => !c.name.startsWith('hr_')) },
  m2_interact: { ...m2_interact, coefs: m2_interact.coefs.filter(c => !c.name.startsWith('hr_')) },
  m2_lnInteract: { ...m2_lnInteract, coefs: m2_lnInteract.coefs.filter(c => !c.name.startsWith('hr_')) },
  m1_robustFull: { ...m1_robustFull, coefs: m1_robustFull.coefs.filter(c => !c.name.startsWith('hr_')) },
  m3_shortTurn: { ...m3_shortTurn, coefs: m3_shortTurn.coefs.filter(c => !c.name.startsWith('hr_')) },
  m4_zoneFullLPM,
  eventStudy,
  occBins,
  tTestThreshold1200,
  tTestRainWkday,
  tTestRainConcert,
  zoneSummary,
  hourlyProfiles
};

fs.writeFileSync(path.join(procDir, 'analysis_results.json'), JSON.stringify(results, null, 2), 'utf8');
console.log('=== Model 1 (Regime): Occupancy (Clean, 08-22h, July 3-31) ===');
console.log(`N=${m1_regime.n}, R2=${m1_regime.r2}, AdjR2=${m1_regime.adjR2}, F=${m1_regime.fStat}, maxVIF=${m1_regime.maxVif}`);
console.table(results.m1_regime.coefs);
console.log('=== Model 1 (Regime Log): ln(Occupancy) ===');
console.log(`N=${m1_lnRegime.n}, R2=${m1_lnRegime.r2}, AdjR2=${m1_lnRegime.adjR2}, F=${m1_lnRegime.fStat}, maxVIF=${m1_lnRegime.maxVif}`);
console.table(results.m1_lnRegime.coefs);

console.log('\n=== Model 2: Occupancy with Concert x Rain Interaction ===');
console.log(`N=${m2_interact.n}, R2=${m2_interact.r2}, AdjR2=${m2_interact.adjR2}, F=${m2_interact.fStat}, maxVIF=${m2_interact.maxVif}`);
console.table(results.m2_interact.coefs);

console.log('\n=== Event Study (Hours relative to Concert Start) ===');
console.table(eventStudy);

console.log('\n=== Occupancy Bins vs Short-Turn Rate (<=15min) ===');
console.table(occBins);
console.log('Welch t-test (occ >= 1200 vs < 1200, 10-20h):', tTestThreshold1200);
console.log('Welch t-test Rain on Weekday:', tTestRainWkday);
console.log('Welch t-test Rain on Concert Day:', tTestRainConcert);

console.log('\n=== Model 3: Short-Turn Rate (%) ===');
console.log(`N=${m3_shortTurn.n}, R2=${m3_shortTurn.r2}, AdjR2=${m3_shortTurn.adjR2}, F=${m3_shortTurn.fStat}`);
console.table(results.m3_shortTurn.coefs);

console.log('\n=== Zone Congestion Summary (N=699) ===');
console.table(zoneSummary);

console.log('\n=== Model 4: Zone Full Probability LPM (N=699, ref=P11) ===');
console.log(`N=${m4_zoneFullLPM.n}, R2=${m4_zoneFullLPM.r2}, F=${m4_zoneFullLPM.fStat}, maxVIF=${m4_zoneFullLPM.maxVif}`);
console.table(m4_zoneFullLPM.coefs);
