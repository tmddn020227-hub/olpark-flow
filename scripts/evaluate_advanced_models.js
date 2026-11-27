const fs = require('fs');
const path = require('path');

const rawDir = path.join(__dirname, '..', 'data', 'raw');
const procDir = path.join(__dirname, '..', 'data', 'processed');

const CONCERT_SCHEDULE = {
  '2024-07-06': { type: 'mid', startMin: 18 * 60 },
  '2024-07-07': { type: 'mid', startMin: 18 * 60 },
  '2024-07-12': { type: 'idolMega', startMin: 19 * 60 },
  '2024-07-13': { type: 'idolMega', startMin: 17 * 60 },
  '2024-07-14': { type: 'idolMega', startMin: 16 * 60 },
  '2024-07-20': { type: 'broadMega', startMin: 18 * 60 },
  '2024-07-21': { type: 'broadMega', startMin: 17 * 60 },
  '2024-07-27': { type: 'idolMega', startMin: 18 * 60 },
  '2024-07-28': { type: 'idolMega', startMin: 16 * 60 }
};

const eeRaw = fs.readFileSync(path.join(rawDir, 'entry_exit_202407.csv'), 'utf8').trim().split(/\r?\n/);
const hourlyPanel = JSON.parse(fs.readFileSync(path.join(procDir, 'hourly_panel_202407.json'), 'utf8'));
const rainMap = new Map();
for (const r of hourlyPanel) rainMap.set(`${r.date}_${r.hour}`, r.isRain || 0);

const baseEpoch = Date.parse('2024-07-01T00:00:00+09:00');
const STEP = 15;
const SLOTS_PER_DAY = 96;
const TOTAL_SLOTS = 31 * SLOTS_PER_DAY;
const diffClean = new Int32Array(TOTAL_SLOTS + 2);

function parseLocalMin(str) {
  const y = Number(str.slice(0, 4)), m = Number(str.slice(5, 7)), d = Number(str.slice(8, 10));
  const hh = Number(str.slice(11, 13)), mm = Number(str.slice(14, 16));
  if (y !== 2024 || m !== 7) {
    return Math.floor((Date.parse(`${str.slice(0, 10)}T${str.slice(11, 16)}:00+09:00`) - baseEpoch) / 60000);
  }
  return ((d - 1) * 24 + hh) * 60 + mm;
}

for (let i = 1; i < eeRaw.length; i++) {
  const parts = eeRaw[i]?.split(',');
  if (!parts || !parts[1] || !parts[2]) continue;
  const entMin = parseLocalMin(parts[1].trim()), extMin = parseLocalMin(parts[2].trim());
  const dur = extMin - entMin;
  if (!Number.isFinite(dur) || dur < 0 || dur > 1440) continue;
  const sStart = Math.max(0, Math.ceil((entMin - 7) / STEP));
  const sEnd = Math.min(TOTAL_SLOTS - 1, Math.floor((extMin - 8) / STEP));
  if (sStart <= sEnd) { diffClean[sStart]++; diffClean[sEnd + 1]--; }
}
const occArr = new Int32Array(TOTAL_SLOTS);
let cur = 0;
for (let s = 0; s < TOTAL_SLOTS; s++) { cur += diffClean[s]; occArr[s] = cur; }

// Build 15-min panel for July 3..31, 08:00..22:30 (29 days * 59 slots = 1,711 rows)
const rows15 = [];
const allDates = [];
for (let d = 3; d <= 31; d++) {
  const date = `2024-07-${String(d).padStart(2, '0')}`;
  allDates.push(date);
  const dow = new Date(date + 'T00:00:00+09:00').getDay();
  const isWkd = (dow === 0 || dow === 6) ? 1 : 0;
  const sched = CONCERT_SCHEDULE[date];
  const regime = sched ? sched.type : 'none';
  for (let min = 480; min <= 1350; min += 15) {
    const slotIdx = (d - 1) * 96 + Math.floor(min / 15);
    const hr = Math.floor(min / 60);
    rows15.push({
      date, d, min, hr, isWkd,
      regime,
      isRain: rainMap.get(`${date}_${hr}`) || 0,
      relMin: sched ? (min - sched.startMin) : null,
      occ: occArr[slotIdx]
    });
  }
}

const CAP = 2200;
const logit = y => {
  const p = Math.min(0.985, Math.max(0.015, y / CAP));
  return Math.log(p / (1 - p));
};
const invLogit = z => CAP / (1 + Math.exp(-z));

function buildProfilePredictors(trainRows) {
  // 1) Clock-hour profile per (regime, min)
  const clockMap = new Map();
  const relMap = new Map();
  const noneMap = new Map();
  for (const r of trainRows) {
    const cKey = `${r.regime}_${r.min}`;
    if (!clockMap.has(cKey)) clockMap.set(cKey, []);
    clockMap.get(cKey).push(r.occ);

    if (r.regime === 'none') {
      if (!noneMap.has(r.min)) noneMap.set(r.min, []);
      noneMap.get(r.min).push(r.occ);
    } else if (r.relMin != null) {
      const rKey = `${r.regime}_${r.relMin}`;
      if (!relMap.has(rKey)) relMap.set(rKey, []);
      relMap.get(rKey).push(r.occ);
    }
  }
  const avg = a => a && a.length ? a.reduce((s, v) => s + v, 0) / a.length : null;
  const predClock = r => {
    let base = avg(clockMap.get(`${r.regime}_${r.min}`)) ?? avg(noneMap.get(r.min)) ?? 600;
    if (r.regime === 'none' && r.isRain) base *= 0.937;
    return base;
  };
  const predRel = r => {
    if (r.regime === 'none') {
      let b = avg(noneMap.get(r.min)) ?? 600;
      if (r.isRain) b *= 0.937;
      return b;
    }
    const exact = avg(relMap.get(`${r.regime}_${r.relMin}`));
    if (exact != null) return exact;
    // fallback nearest relMin within ±60m
    for (let off = 15; off <= 90; off += 15) {
      const a = avg(relMap.get(`${r.regime}_${r.relMin - off}`));
      const b = avg(relMap.get(`${r.regime}_${r.relMin + off}`));
      if (a != null && b != null) return (a + b) / 2;
      if (a != null || b != null) return a ?? b;
    }
    return predClock(r);
  };
  return { predClock, predRel };
}

// Shallow depth-2 regression tree (min_samples_leaf >= 20) for Two-Stage Residual Boost on Logit scale
function fitTreeDepth2(X, y, minLeaf = 20) {
  function bestSplit(indices) {
    const n = indices.length;
    if (n < 2 * minLeaf) return null;
    const sum = indices.reduce((s, i) => s + y[i], 0);
    const mean = sum / n;
    let baseSse = 0;
    for (const i of indices) baseSse += (y[i] - mean) ** 2;
    let best = { sse: baseSse, feat: -1, thr: 0, left: [], right: [] };
    const p = X[0].length;
    for (let f = 0; f < p; f++) {
      const uniq = [...new Set(indices.map(i => X[i][f]))].sort((a, b) => a - b);
      for (let k = 0; k < uniq.length - 1; k++) {
        const thr = (uniq[k] + uniq[k + 1]) / 2;
        const left = [], right = [];
        let lS = 0;
        for (const i of indices) {
          if (X[i][f] <= thr) { left.push(i); lS += y[i]; }
          else right.push(i);
        }
        if (left.length < minLeaf || right.length < minLeaf) continue;
        const lM = lS / left.length, rM = (sum - lS) / right.length;
        let sse = 0;
        for (const i of left) sse += (y[i] - lM) ** 2;
        for (const i of right) sse += (y[i] - rM) ** 2;
        if (sse < best.sse - 1e-6) best = { sse, feat: f, thr, left, right };
      }
    }
    return best.feat >= 0 ? best : null;
  }
  function build(indices, depth) {
    const mean = indices.reduce((s, i) => s + y[i], 0) / indices.length;
    if (depth >= 2) return { leaf: true, val: mean };
    const sp = bestSplit(indices);
    if (!sp) return { leaf: true, val: mean };
    return { leaf: false, feat: sp.feat, thr: sp.thr, left: build(sp.left, depth + 1), right: build(sp.right, depth + 1) };
  }
  const root = build(Array.from({ length: X.length }, (_, i) => i), 0);
  const predOne = x => {
    let curNode = root;
    while (!curNode.leaf) curNode = x[curNode.feat] <= curNode.thr ? curNode.left : curNode.right;
    return curNode.val;
  };
  return predOne;
}

function trainTwoStageResidualTree(X, zResid, nTrees = 15, lr = 0.12, minLeaf = 20) {
  const preds = new Array(X.length).fill(0);
  const trees = [];
  for (let t = 0; t < nTrees; t++) {
    const curResid = zResid.map((v, i) => v - preds[i]);
    const tree = fitTreeDepth2(X, curResid, minLeaf);
    trees.push(tree);
    for (let i = 0; i < X.length; i++) preds[i] += lr * tree(X[i]);
  }
  return x => trees.reduce((s, tr) => s + lr * tr(x), 0);
}

function featurizeLogit(r, yBase) {
  return [
    r.min,
    r.relMin != null ? r.relMin : -999,
    r.isWkd,
    r.regime === 'broadMega' ? 3 : r.regime === 'idolMega' ? 2 : r.regime === 'mid' ? 1 : 0,
    r.isRain,
    yBase
  ];
}

// Execute strict 29-Fold Leave-One-Day-Out Date-Grouped CV (ZERO leakage!)
const cvPreds = [];
for (const heldDate of allDates) {
  const train = rows15.filter(r => r.date !== heldDate);
  const test = rows15.filter(r => r.date === heldDate);
  const { predClock, predRel } = buildProfilePredictors(train);

  const trBase = train.map(r => predRel(r));
  const zResid = train.map((r, i) => logit(r.occ) - logit(trBase[i]));
  const trX = train.map((r, i) => featurizeLogit(r, trBase[i]));
  const residModel = trainTwoStageResidualTree(trX, zResid, 18, 0.10, 25);

  for (const r of test) {
    const yClock = predClock(r);
    const yRel = predRel(r);
    const zBase = logit(yRel);
    const zAdj = residModel(featurizeLogit(r, yRel));
    const yHybLogit = invLogit(zBase + zAdj);
    cvPreds.push({ ...r, yClock, yRel, yHybLogit });
  }
}

function mae(arr, fn) {
  return +(arr.reduce((s, r) => s + Math.abs(fn(r) - r.occ), 0) / arr.length).toFixed(1);
}
function rmse(arr, fn) {
  return +Math.sqrt(arr.reduce((s, r) => s + (fn(r) - r.occ) ** 2, 0) / arr.length).toFixed(1);
}

console.log('=== 1. STRICT DATE-GROUPED 29-FOLD CV (15-min Slots N=' + cvPreds.length + ', 29 Days) ===');
const segs = [
  { name: '전체 (All)', sub: cvPreds },
  { name: '평시 (비공연)', sub: cvPreds.filter(r => r.regime === 'none') },
  { name: '공연일 전체', sub: cvPreds.filter(r => r.regime !== 'none') },
  { name: '고혼잡 (>=1,200대)', sub: cvPreds.filter(r => r.occ >= 1200) }
];
console.table(segs.map(sg => ({
  구간: sg.name,
  n: sg.sub.length,
  Clock_MAE: mae(sg.sub, r => r.yClock),
  RelTime_MAE: mae(sg.sub, r => r.yRel),
  TwoStageLogit_MAE: mae(sg.sub, r => r.yHybLogit),
  RelTime_RMSE: rmse(sg.sub, r => r.yRel),
  TwoStageLogit_RMSE: rmse(sg.sub, r => r.yHybLogit)
})));

// Execute Grid Search on Exponential Decay Lambda/Tau using trailing 15-min mean residual vs instant residual!
console.log('\n=== 2. EXPONENTIAL DECAY GRID SEARCH (Out-of-Sample Days, h = 30m / 60m / 120m) ===');
const byDate = new Map();
for (const p of cvPreds) {
  if (!byDate.has(p.date)) byDate.set(p.date, []);
  byDate.get(p.date).push(p);
}

const taus = [30, 45, 60, 75, 90, 120];
const horizons = [30, 60, 120];
const decayTable = [];

for (const hMin of horizons) {
  const stepH = hMin / 15;
  const row = { horizon: hMin + 'm' };
  let baseErr = 0, instBestTau = 60, cnt = 0;
  const instErrs = {}, mean15Errs = {};
  for (const tau of taus) { instErrs[tau] = 0; mean15Errs[tau] = 0; }

  for (const [, dayRows] of byDate.entries()) {
    dayRows.sort((a, b) => a.min - b.min);
    for (let i = 1; i + stepH < dayRows.length; i++) {
      const t0 = dayRows[i];
      const tPrev = dayRows[i - 1]; // 15 min earlier -> 2-slot 15m smoothed mean residual!
      const tTarget = dayRows[i + stepH];
      const eInst = t0.occ - t0.yHybLogit;
      const eMean15 = ((t0.occ - t0.yHybLogit) + (tPrev.occ - tPrev.yHybLogit)) / 2;
      baseErr += Math.abs(tTarget.occ - tTarget.yHybLogit);
      cnt++;
      for (const tau of taus) {
        const w = Math.exp(-hMin / tau);
        const pInst = Math.min(2180, Math.max(40, tTarget.yHybLogit + eInst * w));
        const pM15 = Math.min(2180, Math.max(40, tTarget.yHybLogit + eMean15 * w));
        instErrs[tau] += Math.abs(tTarget.occ - pInst);
        mean15Errs[tau] += Math.abs(tTarget.occ - pM15);
      }
    }
  }
  row.NoDecay_MAE = +(baseErr / cnt).toFixed(1);
  for (const tau of taus) {
    row[`tau${tau}_inst`] = +(instErrs[tau] / cnt).toFixed(1);
    row[`tau${tau}_m15`] = +(mean15Errs[tau] / cnt).toFixed(1);
  }
  decayTable.push(row);
}
console.table(decayTable);

// Persist strict Date-Grouped CV & Decay Grid Search results into refined_params.json
const refPath = path.join(procDir, 'refined_params.json');
const refined = fs.existsSync(refPath) ? JSON.parse(fs.readFileSync(refPath, 'utf8')) : {};
refined.strictDateCv = segs.map(sg => ({
  seg: sg.name,
  n: sg.sub.length,
  clockMae: mae(sg.sub, r => r.yClock),
  relTimeMae: mae(sg.sub, r => r.yRel),
  twoStageLogitMae: mae(sg.sub, r => r.yHybLogit),
  relTimeRmse: rmse(sg.sub, r => r.yRel),
  twoStageLogitRmse: rmse(sg.sub, r => r.yHybLogit)
}));
refined.decayGridSearch = decayTable.map(d => ({
  horizon: d.horizon,
  noDecayMae: d.NoDecay_MAE,
  tau60M15Mae: d.tau60_m15,
  tau90M15Mae: d.tau90_m15,
  tau120M15Mae: d.tau120_m15
}));
fs.writeFileSync(refPath, JSON.stringify(refined, null, 2), 'utf8');
console.log('Saved strictDateCv & decayGridSearch into refined_params.json');
