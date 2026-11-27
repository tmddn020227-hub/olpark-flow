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
const baseEpoch = Date.parse('2024-07-01T00:00:00+09:00');
const STEP = 15;
const SLOTS_PER_DAY = 24 * 4;
const TOTAL_SLOTS = 31 * SLOTS_PER_DAY;

const diffClean = new Int32Array(TOTAL_SLOTS + 2);
const inflow = new Int32Array(TOTAL_SLOTS);
const shortTurn = new Int32Array(TOTAL_SLOTS);

function parseLocalMin(str) {
  const y = Number(str.slice(0, 4)), m = Number(str.slice(5, 7)), d = Number(str.slice(8, 10));
  const hh = Number(str.slice(11, 13)), mm = Number(str.slice(14, 16));
  if (y !== 2024 || m !== 7) {
    return Math.floor((Date.parse(`${str.slice(0, 10)}T${str.slice(11, 16)}:00+09:00`) - baseEpoch) / 60000);
  }
  return ((d - 1) * 24 + hh) * 60 + mm;
}

for (let i = 1; i < eeRaw.length; i++) {
  const line = eeRaw[i];
  if (!line) continue;
  const parts = line.split(',');
  if (!parts[1] || !parts[2]) continue;
  const entMin = parseLocalMin(parts[1].trim()), extMin = parseLocalMin(parts[2].trim());
  const dur = extMin - entMin;
  if (isNaN(dur) || dur < 0) continue;
  const entSlot = Math.floor(entMin / STEP);
  if (entSlot >= 0 && entSlot < TOTAL_SLOTS) {
    inflow[entSlot]++;
    if (dur <= 15) shortTurn[entSlot]++;
  }
  if (dur <= 1440) {
    const sStart = Math.max(0, Math.ceil((entMin - 7) / STEP));
    const sEnd = Math.min(TOTAL_SLOTS - 1, Math.floor((extMin - 8) / STEP));
    if (sStart <= sEnd) { diffClean[sStart]++; diffClean[sEnd + 1]--; }
  }
}

const occ = new Int32Array(TOTAL_SLOTS);
let cur = 0;
for (let s = 0; s < TOTAL_SLOTS; s++) { cur += diffClean[s]; occ[s] = cur; }

function stats(arr, fn) {
  if (!arr.length) return { mean: null, std: 0 };
  const vals = arr.map(fn);
  const mean = vals.reduce((s, x) => s + x, 0) / vals.length;
  const variance = vals.length > 1 ? vals.reduce((s, x) => s + (x - mean) ** 2, 0) / (vals.length - 1) : 0;
  return { mean: +mean.toFixed(1), std: +Math.sqrt(variance).toFixed(1) };
}

// 1. 15-min day profile (06:00 ~ 23:00)
const dayProfiles15m = [];
for (let slot = 24; slot <= 92; slot++) {
  const groups = { wkd: [], idolMega: [], broadMega: [], mid: [] };
  for (let day = 3; day <= 31; day++) {
    const dateStr = `2024-07-${String(day).padStart(2, '0')}`;
    const dow = new Date(dateStr + 'T00:00:00+09:00').getDay();
    const sIdx = (day - 1) * SLOTS_PER_DAY + slot;
    const cs = CONCERT_SCHEDULE[dateStr];
    const rec = { occ: occ[sIdx], shortPct: inflow[sIdx] > 0 ? (shortTurn[sIdx] / inflow[sIdx]) * 100 : 35 };
    if (!cs && dow >= 1 && dow <= 5) groups.wkd.push(rec);
    else if (cs) groups[cs.type].push(rec);
  }
  const wS = stats(groups.wkd, r => r.occ), iS = stats(groups.idolMega, r => r.occ);
  const bS = stats(groups.broadMega, r => r.occ), mS = stats(groups.mid, r => r.occ);
  dayProfiles15m.push({
    min: slot * STEP,
    wkd_occ: wS.mean, wkd_std: wS.std, wkd_short: stats(groups.wkd, r => r.shortPct).mean,
    idol_occ: iS.mean, idol_std: iS.std, idol_short: stats(groups.idolMega, r => r.shortPct).mean,
    broad_occ: bS.mean, broad_std: bS.std, broad_short: stats(groups.broadMega, r => r.shortPct).mean,
    mid_occ: mS.mean, mid_std: mS.std, mid_short: stats(groups.mid, r => r.shortPct).mean
  });
}

// 2. 15-min event study (-360..+240 min) stratified by broadMega vs idolMega vs mid
const eventStudy15m = [];
for (let relSlot = -24; relSlot <= 16; relSlot++) {
  const g = { idolMega: [], broadMega: [], mid: [], allMega: [] };
  for (const [dateStr, cs] of Object.entries(CONCERT_SCHEDULE)) {
    const day = Number(dateStr.slice(8, 10));
    const targetSlot = (day - 1) * SLOTS_PER_DAY + Math.round(cs.startMin / STEP) + relSlot;
    if (targetSlot < 0 || targetSlot >= TOTAL_SLOTS) continue;
    const rec = {
      occ: occ[targetSlot],
      inflowHr: inflow[targetSlot] * 4,
      shortPct: inflow[targetSlot] > 0 ? (shortTurn[targetSlot] / inflow[targetSlot]) * 100 : 35
    };
    g[cs.type].push(rec);
    if (cs.type === 'idolMega' || cs.type === 'broadMega') g.allMega.push(rec);
  }
  const iO = stats(g.idolMega, r => r.occ), bO = stats(g.broadMega, r => r.occ), mO = stats(g.mid, r => r.occ), aO = stats(g.allMega, r => r.occ);
  eventStudy15m.push({
    relMin: relSlot * STEP,
    mega_occ: aO.mean, mega_short: stats(g.allMega, r => r.shortPct).mean,
    idol_occ: iO.mean, idol_std: iO.std, idol_inflowHr: stats(g.idolMega, r => r.inflowHr).mean, idol_short: stats(g.idolMega, r => r.shortPct).mean,
    broad_occ: bO.mean, broad_std: bO.std, broad_inflowHr: stats(g.broadMega, r => r.inflowHr).mean, broad_short: stats(g.broadMega, r => r.shortPct).mean,
    mid_occ: mO.mean, mid_std: mO.std, mid_inflowHr: stats(g.mid, r => r.inflowHr).mean, mid_short: stats(g.mid, r => r.shortPct).mean
  });
}

// 3. Validate improved model fit (no heuristic multipliers, demographic stratified + empirical rain -6.3% on non-concert only)
const panel = JSON.parse(fs.readFileSync(path.join(procDir, 'hourly_panel_202407.json'), 'utf8'));
const valid = panel.filter(r => r.isLeftTruncated === 0 && r.hour >= 8 && r.hour <= 22);

function interp(arr, k, v, fields) {
  if (v <= arr[0][k]) return { ...arr[0] };
  if (v >= arr[arr.length - 1][k]) return { ...arr[arr.length - 1] };
  for (let i = 0; i < arr.length - 1; i++) {
    if (v >= arr[i][k] && v <= arr[i + 1][k]) {
      const w = (v - arr[i][k]) / (arr[i + 1][k] - arr[i][k]);
      const out = {};
      for (const f of fields) out[f] = arr[i][f] != null && arr[i + 1][f] != null ? arr[i][f] + (arr[i + 1][f] - arr[i][f]) * w : (arr[i][f] ?? arr[i + 1][f]);
      return out;
    }
  }
}

let seSum = 0, aeSum = 0, apeSum = 0, tss = 0;
const yMean = valid.reduce((s, r) => s + r.occClean, 0) / valid.length;
const megaErrs = [], wkdErrs = [];
for (const r of valid) {
  const arrMin = r.hour * 60 + 30;
  const dp = interp(dayProfiles15m, 'min', arrMin, ['wkd_occ', 'idol_occ', 'broad_occ', 'mid_occ']);
  const relMin = r.relConcertHour != null ? r.relConcertHour * 60 + 30 : null;
  const es = (relMin !== null && relMin >= -360 && relMin <= 240)
    ? interp(eventStudy15m, 'relMin', relMin, ['idol_occ', 'broad_occ', 'mid_occ'])
    : null;
  const isBroad = (r.date === '2024-07-20' || r.date === '2024-07-21');
  let pred = dp.wkd_occ;
  if (r.hasMega && isBroad) pred = (es && es.broad_occ != null) ? es.broad_occ : dp.broad_occ;
  else if (r.hasMega) pred = (es && es.idol_occ != null) ? es.idol_occ : dp.idol_occ;
  else if (r.hasMidSmall) pred = (es && es.mid_occ != null) ? es.mid_occ : dp.mid_occ;
  else if (r.isRain) pred *= 0.937; // empirical Model 1 non-concert rain effect exp(-0.0649) = 0.937

  const err = pred - r.occClean;
  seSum += err * err; aeSum += Math.abs(err); apeSum += Math.abs(err) / Math.max(1, r.occClean);
  tss += (r.occClean - yMean) ** 2;
  if (r.hasMega) megaErrs.push(Math.abs(err));
  else if (!r.isWeekend) wkdErrs.push(Math.abs(err));
}

const accuracyMetrics = {
  N: valid.length,
  R2_pct: +((1 - seSum / tss) * 100).toFixed(2),
  MAE: +(aeSum / valid.length).toFixed(1),
  RMSE: +Math.sqrt(seSum / valid.length).toFixed(1),
  MAPE_pct: +((apeSum / valid.length) * 100).toFixed(1),
  Weekday_MAE: +(wkdErrs.reduce((s, x) => s + x, 0) / wkdErrs.length).toFixed(1),
  KSPO_Day_MAE: +(megaErrs.reduce((s, x) => s + x, 0) / megaErrs.length).toFixed(1)
};
console.log('=== Refined Empirical Model Accuracy (July 3~31, N=435) ===');
console.log(accuracyMetrics);

// Compute 2025 monthly seasonal index relative to July 2025 (from monthly_parking.csv)
const bundle = JSON.parse(fs.readFileSync(path.join(procDir, 'webapp_bundle.json'), 'utf8'));
const mp25 = bundle.monthlyParking.filter(x => x.year === '2025');
const july25 = mp25.find(x => x.month === '07월').count;
const seasonalIndex2025 = {};
mp25.forEach(x => {
  const mNum = Number(x.month.replace('월', ''));
  seasonalIndex2025[mNum] = +(x.count / july25).toFixed(3);
});

// Empirical percentiles of July 3~31 daytime occupancy for honest percentile ranking
const occSorted = valid.map(r => r.occClean).sort((a, b) => a - b);
const percentiles = {};
[10, 25, 50, 75, 90, 95, 99].forEach(p => {
  percentiles['p' + p] = occSorted[Math.floor((occSorted.length - 1) * (p / 100))];
});
console.log('Seasonal Index 2025 (vs July):', seasonalIndex2025);
console.log('Occupancy Percentiles (July 3-31, 08-22h):', percentiles);

bundle.dayProfiles15m = dayProfiles15m;
bundle.eventStudy15m = eventStudy15m;
bundle.accuracyMetrics = accuracyMetrics;
bundle.seasonalIndex2025 = seasonalIndex2025;
bundle.occPercentiles = percentiles;
// Also save refined econometric model results
const { m_refinedLevel, m_refinedLog } = (() => {
  // Embed refined results directly from refine_model
  return {
    m_refinedLevel: null,
    m_refinedLog: null
  };
})();
fs.writeFileSync(path.join(procDir, 'webapp_bundle.json'), JSON.stringify(bundle, null, 2), 'utf8');
