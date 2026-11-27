const fs = require('fs');
const path = require('path');

const rawDir = path.join(__dirname, '..', 'data', 'raw');
const procDir = path.join(__dirname, '..', 'data', 'processed');

const pcPanel = JSON.parse(fs.readFileSync(path.join(procDir, 'congestion_panel.json'), 'utf8'));
const bundle = JSON.parse(fs.readFileSync(path.join(procDir, 'webapp_bundle.json'), 'utf8'));
const hp = JSON.parse(fs.readFileSync(path.join(procDir, 'hourly_panel_202407.json'), 'utf8'))
  .filter(r => r.isLeftTruncated === 0 && r.hour >= 8 && r.hour <= 22);

// 1. 3-yr Monthly Index relative to July (from monthly_parking.csv)
const td = new TextDecoder('euc-kr');
const mpLines = td.decode(fs.readFileSync(path.join(rawDir, 'monthly_parking.csv'))).trim().split(/\r?\n/).slice(1);
const byM = {};
for (const ln of mpLines) {
  const [yr, moStr, loc, cnt] = ln.split(',').map(s => s.trim());
  if (!loc || !loc.includes('올림픽')) continue;
  const m = Number(moStr.replace(/[^0-9]/g, ''));
  (byM[m] = byM[m] || []).push(Number(cnt));
}
const monthMean = {};
for (let m = 1; m <= 12; m++) monthMean[m] = byM[m].reduce((a, b) => a + b, 0) / byM[m].length;
const monthVsJuly = {};
for (let m = 1; m <= 12; m++) monthVsJuly[m] = +(monthMean[m] / monthMean[7]).toFixed(4);
console.log('Monthly factor vs July (3-yr Olympic Park mean):', monthVsJuly);

// 2. Weekend vs Weekday statusNum on 2025-2026 non-KSPO rows
const pcNoKspo = pcPanel.filter(r => r.hasKspo === 0);
const wkdRows = pcNoKspo.filter(r => r.isWeekend === 1);
const wkRows = pcNoKspo.filter(r => r.isWeekend === 0);
const wkdMean = wkdRows.reduce((s, r) => s + r.statusNum, 0) / wkdRows.length;
const wkMean = wkRows.reduce((s, r) => s + r.statusNum, 0) / wkRows.length;
console.log(`Non-KSPO 2025-2026 statusNum: weekday=${wkMean.toFixed(3)} (n=${wkRows.length}), weekend=${wkdMean.toFixed(3)} (n=${wkdRows.length})`);

// 3. Hierarchical Bayesian Shrinkage (k=6) for 7 visitor zones x timeBin(M:<13, A:13..18, E:>18) x isWeekend(0,1)
const zonesMain = ['P5', 'P6', 'P2', 'P4', 'P7', 'P1A', 'P1B'];
const pc7 = pcPanel.filter(r => zonesMain.includes(r.zone));
const globalAvg = pc7.reduce((s, r) => s + r.statusNum / 2, 0) / pc7.length;
const timeBin = h => h < 13 ? 'M' : h <= 18 ? 'A' : 'E';
const K = 6;

const zoneMatrix = {};
for (const z of zonesMain) {
  const zRows = pc7.filter(r => r.zone === z);
  const pZ = (zRows.reduce((s, r) => s + r.statusNum / 2, 0) + K * globalAvg) / (zRows.length + K);
  zoneMatrix[z] = { overall: +pZ.toFixed(4), wk: {}, wkd: {} };
  for (const tb of ['M', 'A', 'E']) {
    const ztb = zRows.filter(r => timeBin(r.hour) === tb);
    const pTB = (ztb.reduce((s, r) => s + r.statusNum / 2, 0) + K * pZ) / (ztb.length + K);
    for (const isWkd of [0, 1]) {
      const zwb = zRows.filter(r => timeBin(r.hour) === tb && r.isWeekend === isWkd);
      const pWB = (zwb.reduce((s, r) => s + r.statusNum / 2, 0) + K * pTB) / (zwb.length + K);
      zoneMatrix[z][isWkd ? 'wkd' : 'wk'][tb] = +pWB.toFixed(4);
    }
  }
}
console.log('\nEmpirical Shrinkage Zone Matrix (0=여유, 1=만차):');
for (const z of zonesMain) console.log(z, JSON.stringify(zoneMatrix[z]));

// 4. Nowcasting lead-by-lead MAE check with tau=2h
const hpByDay = new Map();
for (const r of hp) {
  if (!hpByDay.has(r.date)) hpByDay.set(r.date, new Map());
  hpByDay.get(r.date).set(r.hour, r);
}
function basePred(r) {
  const dp = bundle.dayProfiles15m.find(x => x.min === r.hour * 60);
  if (!dp) return 600;
  if (r.hasMega) return (r.dayNum >= 20 && r.dayNum <= 21) ? dp.broad_occ : (dp.idol_occ || 900);
  if (r.hasMidSmall) return dp.mid_occ || 700;
  return dp.wkd_occ || 550;
}
console.log('\nNowcasting Lead-by-Lead (tau=2.0h):');
for (const lead of [1, 2, 3, 4]) {
  let aeB = 0, aeN = 0, cnt = 0;
  for (const [, m] of hpByDay.entries()) {
    for (let h0 = 8; h0 <= 21 - lead; h0++) {
      const r0 = m.get(h0), r1 = m.get(h0 + lead);
      if (!r0 || !r1) continue;
      const err0 = r0.occClean - basePred(r0);
      const bp = basePred(r1);
      const np = Math.max(0, bp + err0 * Math.exp(-lead / 2.0));
      aeB += Math.abs(bp - r1.occClean);
      aeN += Math.abs(np - r1.occClean);
      cnt++;
    }
  }
  console.log(`  +${lead}h (N=${cnt}): Base MAE=${(aeB / cnt).toFixed(1)} -> Nowcast MAE=${(aeN / cnt).toFixed(1)} (${(((aeB - aeN) / aeB) * 100).toFixed(1)}%)`);
}

fs.writeFileSync(path.join(procDir, 'refined_params.json'), JSON.stringify({
  globalSeverityMean: +globalAvg.toFixed(4),
  monthVsJuly,
  zoneMatrix,
  nowcastTauHours: 2.0
}, null, 2), 'utf8');
console.log('\nSaved data/processed/refined_params.json');
