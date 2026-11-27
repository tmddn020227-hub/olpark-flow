const fs = require('fs');
const path = require('path');

const rawDir = path.join(__dirname, '..', 'data', 'raw');
const procDir = path.join(__dirname, '..', 'data', 'processed');

const lines = fs.readFileSync(path.join(rawDir, 'entry_exit_2025.csv'), 'utf8').trim().split(/\r?\n/).slice(1);
const kcisa = JSON.parse(fs.readFileSync(path.join(rawDir, 'linked_2025_kcisa.json'), 'utf8'));
const holSet = new Set(JSON.parse(fs.readFileSync(path.join(rawDir, 'kr_holidays_2024_2026.json'), 'utf8')).map(h => h.date));

// Build 2025 daily max audience from KCISA (separate 0/tiny <500 vs mid 500-4999 vs mega 5000+)
const concDays = new Map();
for (const x of kcisa) {
  const m = (x.TITLE || '').match(/공연관람객수:(\d+)/);
  const aud = m ? Number(m[1]) : 0;
  const d = (x.ISSUED_DATE || '').slice(0, 10);
  if (d) concDays.set(d, Math.max(concDays.get(d) || 0, aud));
}

const recs = [];
const byMonth = {};
const byGate = {};
const pageMonths = {};

for (const ln of lines) {
  const [p, inG, inT, outG, outT] = ln.split(',');
  if (!inT || !outT) continue;
  const t1 = Date.parse(inT.replace(' ', 'T') + '+09:00');
  const t2 = Date.parse(outT.replace(' ', 'T') + '+09:00');
  const dur = (t2 - t1) / 60000;
  if (isNaN(dur) || dur < 0 || dur > 1440) continue;
  const dt = inT.slice(0, 10);
  const hr = Number(inT.slice(11, 13));
  const min15 = Math.floor((hr * 60 + Number(inT.slice(14, 16))) / 15) * 15;
  const dow = new Date(dt + 'T00:00:00+09:00').getDay();
  const isWeekend = (dow === 0 || dow === 6) ? 1 : 0;
  const isHoliday = holSet.has(dt) ? 1 : 0;
  const aud = concDays.get(dt) || 0;
  const gate = (inG || '').replace(/입구.*/, '').replace(/CMB.*/, '');
  const mo = dt.slice(0, 7);
  byMonth[mo] = (byMonth[mo] || 0) + 1;
  byGate[gate] = (byGate[gate] || 0) + 1;
  pageMonths[p] = mo;
  recs.push({ p, dt, mo, hr, min15, dow, isWeekend, isHoliday, aud, gate, dur });
}

console.log(`Total valid 2025 records (<24h): ${recs.length}`);
console.log('Months:', Object.entries(byMonth).sort());
console.log('Gates:', Object.entries(byGate).sort((a, b) => b[1] - a[1]));

// Segment records cleanly:
// 1. wk_picnic: weekday & !hol & aud < 500
// 2. wkd_picnic: (weekend or hol) & aud < 500
// 3. mid_concert: aud >= 500 && aud < 5000
// 4. mega_concert: aud >= 5000
const segs = { wk_picnic: [], wkd_picnic: [], mid_concert: [], mega_concert: [] };
for (const r of recs) {
  if (r.aud >= 5000) segs.mega_concert.push(r);
  else if (r.aud >= 500) segs.mid_concert.push(r);
  else if (r.isWeekend || r.isHoliday) segs.wkd_picnic.push(r);
  else segs.wk_picnic.push(r);
}

for (const [name, arr] of Object.entries(segs)) {
  if (!arr.length) { console.log(name, 'N=0'); continue; }
  const le10 = arr.filter(r => r.dur <= 10).length;
  const le15 = arr.filter(r => r.dur <= 15).length;
  const meanDur = arr.reduce((s, r) => s + r.dur, 0) / arr.length;
  const durs = arr.map(r => r.dur).sort((a, b) => a - b);
  const medDur = durs[Math.floor(durs.length / 2)];
  const gShare = {};
  for (const r of arr) gShare[r.gate] = (gShare[r.gate] || 0) + 1;
  const topG = Object.entries(gShare).sort((a, b) => b[1] - a[1]).slice(0, 5)
    .map(([g, c]) => `${g}:${((c / arr.length) * 100).toFixed(1)}%`).join(', ');
  console.log(`\n[${name}] N=${arr.length} (${new Set(arr.map(r => r.dt)).size} days) | <=10m=${((le10 / arr.length) * 100).toFixed(1)}% | <=15m=${((le15 / arr.length) * 100).toFixed(1)}% | meanStay=${meanDur.toFixed(1)}m | medStay=${medDur.toFixed(0)}m`);
  console.log(`  Gate split: ${topG}`);
}

// Check Hourly Inflow & Stay Occupancy Weight (08..22) for 2025 wk_picnic vs wkd_picnic vs mega_concert
// Notice: Even from a sample, relative hourly occupancy curve = sum over entries active at hour h (excluding <=15m short turns or all)!
const activeShape = { wk_picnic: new Array(24).fill(0), wkd_picnic: new Array(24).fill(0), mega_concert: new Array(24).fill(0) };
const coreGatesOnly = new Set(['북2문', '동2문', '남2문']);
for (const name of ['wk_picnic', 'wkd_picnic', 'mega_concert']) {
  for (const r of segs[name]) {
    if (!coreGatesOnly.has(r.gate)) continue; // match the 2,200 capacity monitored gates!
    const entH = r.hr;
    const extH = Math.min(23, Math.floor((r.hr * 60 + r.dur) / 60));
    for (let h = entH; h <= extH; h++) activeShape[name][h]++;
  }
}
// Normalize each curve by mean across 08..22 to inspect diurnal shape!
for (const name of ['wk_picnic', 'wkd_picnic', 'mega_concert']) {
  const sl = activeShape[name].slice(8, 23);
  const sum = sl.reduce((a, b) => a + b, 0);
  if (!sum) continue;
  const pcts = sl.map(v => +((v / sum) * 100).toFixed(1));
  console.log(`\n2025 Diurnal Share 08h..22h [${name}] (core East2/South2/North2 gates):`, pcts.join(', '));
}
