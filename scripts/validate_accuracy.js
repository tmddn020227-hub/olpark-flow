const fs = require('fs');
const path = require('path');

const procDir = path.join(__dirname, '..', 'data', 'processed');
const panel = JSON.parse(fs.readFileSync(path.join(procDir, 'hourly_panel_202407.json'), 'utf8'));
const bundle = JSON.parse(fs.readFileSync(path.join(procDir, 'webapp_bundle.json'), 'utf8'));

// 1. Validate how well the webapp's continuous prediction curve fits actual July 3~31 hourly occupancy (08:00~22:00, N=435)
const valid = panel.filter(r => r.isLeftTruncated === 0 && r.hour >= 8 && r.hour <= 22);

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

function predictWebapp(r) {
  const arrMin = r.hour * 60 + 30;
  const venue = r.hasMega ? 'mega' : r.hasMidSmall ? 'midsmall' : r.hasFamily ? 'family' : 'none';
  const tempDiff = Math.max(-10, Math.min(10, (r.temp ?? 20) - 20));
  const tempFactor = 1 + tempDiff * 0.003;
  const dp = interp15m(bundle.dayProfiles15m, 'min', arrMin, ['wkd_occ', 'mega_occ', 'mid_occ']);
  const relMin = r.relConcertHour != null ? r.relConcertHour * 60 + 30 : null;
  const es = (relMin !== null && relMin >= -360 && relMin <= 240)
    ? interp15m(bundle.eventStudy15m, 'relMin', relMin, ['mega_occ', 'mid_occ'])
    : null;

  let occ = dp.wkd_occ * tempFactor;
  if (venue === 'mega') {
    occ = (es && es.mega_occ != null ? es.mega_occ : dp.mega_occ) * tempFactor;
    if (!r.isWeekend) occ *= 0.94;
    if (r.isRain) occ *= 1.245;
  } else if (venue === 'midsmall') {
    occ = (es && es.mid_occ != null ? es.mid_occ : dp.mid_occ) * tempFactor;
    if (r.isRain) occ *= 0.98;
  } else if (venue === 'family') {
    occ = occ * (r.isWeekend ? 1.15 : 1.0) * (r.hour >= 10 && r.hour <= 16 ? 1.12 : 1.0);
    if (r.isRain) occ *= 0.935;
  } else {
    if (r.isWeekend) occ *= 1.12;
    if (r.isRain) occ *= 0.935;
  }
  return occ;
}

let seSum = 0, aeSum = 0, apeSum = 0, tss = 0;
const actuals = valid.map(r => r.occClean);
const yMean = actuals.reduce((s, v) => s + v, 0) / actuals.length;
const errs = [];
const concertErrs = [];
const wkdErrs = [];

for (const r of valid) {
  const pred = predictWebapp(r);
  const act = r.occClean;
  const err = pred - act;
  seSum += err * err;
  aeSum += Math.abs(err);
  apeSum += Math.abs(err) / Math.max(1, act);
  tss += (act - yMean) ** 2;
  errs.push({ date: r.date, hour: r.hour, act, pred: Math.round(pred), absErr: Math.round(Math.abs(err)), hasMega: r.hasMega, isRain: r.isRain });
  if (r.hasMega) concertErrs.push(Math.abs(err));
  else if (!r.isWeekend) wkdErrs.push(Math.abs(err));
}

const rmse = Math.sqrt(seSum / valid.length);
const mae = aeSum / valid.length;
const mape = (apeSum / valid.length) * 100;
const r2 = 1 - seSum / tss;

// Leave-One-Concert-Day-Out Cross-Validation on the 7 KSPO DOME days!
const megaDays = [...new Set(valid.filter(r => r.hasMega).map(r => r.date))];
let loocvSe = 0, loocvAe = 0, loocvN = 0;
for (const heldOut of megaDays) {
  const train = valid.filter(r => r.hasMega && r.date !== heldOut && r.relConcertHour >= -5 && r.relConcertHour <= 3);
  const test = valid.filter(r => r.date === heldOut && r.relConcertHour >= -5 && r.relConcertHour <= 3);
  for (const r of test) {
    const sameRel = train.filter(t => t.relConcertHour === r.relConcertHour);
    if (!sameRel.length) continue;
    const basePred = sameRel.reduce((s, t) => s + t.occClean, 0) / sameRel.length;
    const pred = r.isRain ? basePred * 1.15 : basePred; // simple rain test
    loocvSe += (pred - r.occClean) ** 2;
    loocvAe += Math.abs(pred - r.occClean);
    loocvN++;
  }
}

console.log('=== Webapp Simulator Fit vs Actual July 3~31 (N=435, 08-22h) ===');
console.log({
  N: valid.length,
  actualMean: +yMean.toFixed(1),
  MAE_vehicles: +mae.toFixed(1),
  RMSE_vehicles: +rmse.toFixed(1),
  MAPE_pct: +mape.toFixed(1) + '%',
  R2: +(r2 * 100).toFixed(2) + '%',
  Weekday_MAE: +(wkdErrs.reduce((s, x) => s + x, 0) / wkdErrs.length).toFixed(1),
  KSPO_Day_MAE: +(concertErrs.reduce((s, x) => s + x, 0) / concertErrs.length).toFixed(1)
});
console.log('\n=== Leave-One-Concert-Day-Out CV (KSPO DOME 7 days, T-5h~T+3h) ===');
console.log({
  N_loocv: loocvN,
  LOOCV_MAE: +(loocvAe / loocvN).toFixed(1),
  LOOCV_RMSE: +Math.sqrt(loocvSe / loocvN).toFixed(1)
});

errs.sort((a, b) => b.absErr - a.absErr);
console.log('\nTop 8 worst error hours:');
console.table(errs.slice(0, 8));
