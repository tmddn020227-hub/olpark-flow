const fs = require('fs');
const path = require('path');

const rawDir = path.join(__dirname, '..', 'data', 'raw');
const procDir = path.join(__dirname, '..', 'data', 'processed');
const td = new TextDecoder('euc-kr');

// 1. Decode monthly_parking.csv
const mpBuf = fs.readFileSync(path.join(rawDir, 'monthly_parking.csv'));
const mpLines = td.decode(mpBuf).trim().split(/\r?\n/).slice(1).map(l => {
  const [year, month, place, count] = l.split(',');
  return { year, month, place, count: Number(count) };
});
console.log('Monthly parking rows:', mpLines.length);
const olparkMonthly = mpLines.filter(x => x.place.includes('올림픽'));
console.log('Olympic Park monthly:', olparkMonthly);

// 2. Check <= 10 min free exit vs <= 15 min in entry_exit_202407.csv
const eeLines = fs.readFileSync(path.join(rawDir, 'entry_exit_202407.csv'), 'utf8').trim().split(/\r?\n/);
let le10 = 0, le15 = 0, total = 0;
const baseEpoch = Date.parse('2024-07-01T00:00:00+09:00');
for (let i = 1; i < eeLines.length; i++) {
  const parts = eeLines[i].split(',');
  if (!parts[1] || !parts[2]) continue;
  const s1 = parts[1].trim(), s2 = parts[2].trim();
  const t1 = Date.parse(`${s1.slice(0, 10)}T${s1.slice(11, 16)}:00+09:00`);
  const t2 = Date.parse(`${s2.slice(0, 10)}T${s2.slice(11, 16)}:00+09:00`);
  const dur = (t2 - t1) / 60000;
  if (isNaN(dur) || dur < 0) continue;
  total++;
  if (dur <= 10) le10++;
  if (dur <= 15) le15++;
}
console.log('Free turn <=10m:', le10, ((le10 / total) * 100).toFixed(2) + '%', 'le15m:', le15, ((le15 / total) * 100).toFixed(2) + '%');

// 3. Upcoming events in 2026-11 ~ 2026-12
const events = JSON.parse(fs.readFileSync(path.join(rawDir, 'events_2024_2026.json'), 'utf8'));
const upcoming = events.filter(e => e.endDt >= '2026-11-25').sort((a, b) => a.beginDt.localeCompare(b.beginDt));
console.log('Upcoming events (>= 2026-11-25):', upcoming.length);
upcoming.forEach(e => console.log(`  [${e.plc.trim()}] ${e.title} (${e.beginDt}~${e.endDt}) | ${e.tm}`));

// Save summary bundle for web app embedding
const analysis = JSON.parse(fs.readFileSync(path.join(procDir, 'analysis_results.json'), 'utf8'));
analysis.freeTurn10m = { le10, le15, total, pct10: +((le10 / total) * 100).toFixed(2), pct15: +((le15 / total) * 100).toFixed(2) };
analysis.monthlyParking = olparkMonthly;
analysis.upcomingEvents = upcoming.map(e => ({
  plc: (e.plc || '').trim(),
  title: e.title,
  beginDt: e.beginDt,
  endDt: e.endDt,
  tm: e.tm
}));
fs.writeFileSync(path.join(procDir, 'webapp_bundle.json'), JSON.stringify(analysis, null, 2), 'utf8');
console.log('Saved webapp_bundle.json');
