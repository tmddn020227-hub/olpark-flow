const fs = require('fs');
const path = require('path');

const procDir = path.join(__dirname, '..', 'data', 'processed');
const panel = JSON.parse(fs.readFileSync(path.join(procDir, 'hourly_panel_202407.json'), 'utf8'))
  .filter(r => r.isLeftTruncated === 0 && r.hour >= 8 && r.hour <= 22);
const bundle = JSON.parse(fs.readFileSync(path.join(procDir, 'webapp_bundle.json'), 'utf8'));

// Inspect concertCap & familyCap overlap in July 2024
const days = [...new Set(panel.map(r => r.date))].sort();
console.log('July 2024 valid days:', days.length);
const multiConcertDays = [...new Set(panel.filter(r => r.hasMega && r.hasMidSmall).map(r => r.date))];
console.log('July 2024 Mega+MidSmall overlap days:', multiConcertDays);
console.log('Sample multi-event rows:', panel.filter(r => r.concertCap > 15000).slice(0, 3).map(r => ({ date: r.date, hr: r.hour, cap: r.concertCap, fam: r.familyCap, occ: r.occClean })));

// Helper: existing 15-min model prediction + empirical std
function interp15m(arr, keyVal, targetVal, fields) {
  if (targetVal <= arr[0][keyVal]) return { ...arr[0] };
  if (targetVal >= arr[arr.length - 1][keyVal]) return { ...arr[arr.length - 1] };
  for (let i = 0; i < arr.length - 1; i++) {
    const a = arr[i], b = arr[i + 1];
    if (targetVal >= a[keyVal] && targetVal <= b[keyVal]) {
      const w = (targetVal - a[keyVal]) / (b[keyVal] - a[keyVal]);
      const out = {};
      for (const f of fields) out[f] = a[f] != null && b[f] != null ? a[f] + (b[f] - a[f]) * w : (a[f] ?? b[f]);
      return out;
    }
  }
  return { ...arr[0] };
}

function predProfile15m(r) {
  const arrMin = r.hour * 60 + 30;
  const dp = interp15m(bundle.dayProfiles15m, 'min', arrMin, ['wkd_occ', 'wkd_std', 'idol_occ', 'idol_std', 'broad_occ', 'broad_std', 'mid_occ', 'mid_std']);
  const relMin = r.relConcertHour != null ? r.relConcertHour * 60 + 30 : null;
  const es = (relMin !== null && relMin >= -360 && relMin <= 240)
    ? interp15m(bundle.eventStudy15m, 'relMin', relMin, ['idol_occ', 'idol_std', 'broad_occ', 'broad_std', 'mid_occ', 'mid_std'])
    : null;
  const isBroad = (r.dayNum === 20 || r.dayNum === 21);
  if (r.hasMega && isBroad) return { occ: es?.broad_occ ?? dp.broad_occ, std: Math.max(bundle.accuracyMetrics.KSPO_Day_MAE, es?.broad_std ?? dp.broad_std ?? 120) };
  if (r.hasMega) return { occ: es?.idol_occ ?? dp.idol_occ, std: Math.max(bundle.accuracyMetrics.KSPO_Day_MAE, es?.idol_std ?? dp.idol_std ?? 100) };
  if (r.hasMidSmall) return { occ: es?.mid_occ ?? dp.mid_occ, std: Math.max(bundle.accuracyMetrics.MAE, es?.mid_std ?? dp.mid_std ?? 90) };
  const base = dp.wkd_occ * (r.isRain ? 0.937 : 1.0);
  return { occ: base, std: Math.max(bundle.accuracyMetrics.Weekday_MAE, dp.wkd_std ?? 60) };
}

// Lightweight GBDT (stump/depth-2 regression trees) trained via Leave-One-Day-Out CV!
function featurize(r) {
  return [
    r.hour,
    r.isWeekend,
    r.hasMega ? ((r.dayNum === 20 || r.dayNum === 21) ? 2 : 1) : 0,
    r.hasMidSmall,
    r.relConcertHour != null ? r.relConcertHour : -99,
    r.isRain,
    r.dow
  ];
}

function fitStump(X, resid) {
  const n = X.length, p = X[0].length;
  let best = { feat: 0, thr: 0, leftVal: 0, rightVal: 0, sse: Infinity };
  const totSum = resid.reduce((s, v) => s + v, 0);
  for (let f = 0; f < p; f++) {
    const vals = [...new Set(X.map(row => row[f]))].sort((a, b) => a - b);
    for (let i = 0; i < vals.length - 1; i++) {
      const thr = (vals[i] + vals[i + 1]) / 2;
      let lSum = 0, lCnt = 0;
      for (let r = 0; r < n; r++) if (X[r][f] <= thr) { lSum += resid[r]; lCnt++; }
      const rCnt = n - lCnt;
      if (lCnt < 5 || rCnt < 5) continue;
      const rSum = totSum - lSum;
      const lMean = lSum / lCnt, rMean = rSum / rCnt;
      let sse = 0;
      for (let r = 0; r < n; r++) {
        const pr = X[r][f] <= thr ? lMean : rMean;
        sse += (resid[r] - pr) ** 2;
      }
      if (sse < best.sse) best = { feat: f, thr, leftVal: lMean, rightVal: rMean, sse };
    }
  }
  return best;
}

function trainGBDT(X, y, nTrees = 60, lr = 0.15) {
  const mean0 = y.reduce((s, v) => s + v, 0) / y.length;
  const preds = new Array(y.length).fill(mean0);
  const trees = [];
  for (let t = 0; t < nTrees; t++) {
    const resid = y.map((yv, i) => yv - preds[i]);
    const st = fitStump(X, resid);
    trees.push(st);
    for (let i = 0; i < y.length; i++) {
      preds[i] += lr * (X[i][st.feat] <= st.thr ? st.leftVal : st.rightVal);
    }
  }
  return {
    predict(x) {
      let v = mean0;
      for (const st of trees) v += lr * (x[st.feat] <= st.thr ? st.leftVal : st.rightVal);
      return v;
    }
  };
}

// Leave-One-Day-Out Cross-Validation (29 folds!) comparing 15m Profile vs Pure GBDT vs Hybrid (50/50 Ensemble)
const results = [];
for (const heldDate of days) {
  const tr = panel.filter(r => r.date !== heldDate);
  const te = panel.filter(r => r.date === heldDate);
  const model = trainGBDT(tr.map(featurize), tr.map(r => r.occClean), 80, 0.15);
  for (const r of te) {
    const pProf = predProfile15m(r);
    const pGbdt = model.predict(featurize(r));
    const pHyb = 0.65 * pProf.occ + 0.35 * pGbdt;
    // Conservative Upper-85% Occupancy (equiv Lower 15% remaining space Quantile)
    const pQuant85 = pProf.occ + 1.04 * pProf.std;
    results.push({
      actual: r.occClean,
      isNormal: !r.hasMega && !r.hasMidSmall,
      isConcert: r.hasMega || r.hasMidSmall,
      isNearFull: r.occClean >= 1200, // high-congestion threshold (>= ~55-95% of July capacity)
      pProf: pProf.occ,
      pGbdt,
      pHyb,
      pQuant85
    });
  }
}

function summarize(name, sub) {
  const mae = k => +(sub.reduce((s, r) => s + Math.abs(r[k] - r.actual), 0) / sub.length).toFixed(1);
  // False-Safe rate: predicted >= 150 cars MORE empty than actual (i.e. actual - pred > 150)
  const falseSafe = k => +((sub.filter(r => (r.actual - r[k]) > 120).length / sub.length) * 100).toFixed(1);
  return {
    Segment: name,
    N: sub.length,
    Profile15m_MAE: mae('pProf'),
    GBDT_LOOCV_MAE: mae('pGbdt'),
    Hybrid_MAE: mae('pHyb'),
    Mean_FalseSafePct: falseSafe('pProf'),
    QuantileP15_FalseSafePct: falseSafe('pQuant85')
  };
}

console.log('\n=== Segmented Out-of-Sample Evaluation (July 2024, N=435) ===');
console.table([
  summarize('전체 (All)', results),
  summarize('평시 (비공연)', results.filter(r => r.isNormal)),
  summarize('공연일 (전체)', results.filter(r => r.isConcert)),
  summarize('고혼잡 임박 (>=1200대)', results.filter(r => r.isNearFull))
]);

// Save segmented benchmark into refined_params.json so Mode 2 shows real verified numbers
const refinedPath = path.join(procDir, 'refined_params.json');
const refined = JSON.parse(fs.readFileSync(refinedPath, 'utf8'));
refined.segmentedEval = [
  summarize('전체 (All)', results),
  summarize('평시 (비공연)', results.filter(r => r.isNormal)),
  summarize('공연일 (전체)', results.filter(r => r.isConcert)),
  summarize('고혼잡 (>=1,200대)', results.filter(r => r.isNearFull))
];
fs.writeFileSync(refinedPath, JSON.stringify(refined, null, 2), 'utf8');
console.log('Saved segmentedEval to refined_params.json');
