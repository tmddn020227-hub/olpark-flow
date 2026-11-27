const fs = require('fs');
const path = require('path');

const procDir = path.join(__dirname, '..', 'data', 'processed');
const panel = JSON.parse(fs.readFileSync(path.join(procDir, 'hourly_panel_202407.json'), 'utf8'));

const days = ['2024-07-06', '2024-07-07', '2024-07-12', '2024-07-13', '2024-07-14', '2024-07-20', '2024-07-21', '2024-07-27', '2024-07-28'];
const rows = days.map(d => {
  const sub = panel.filter(r => r.date === d && r.hour >= 9 && r.hour <= 22);
  const peakRow = sub.reduce((a, b) => b.occClean > a.occClean ? b : a, sub[0]);
  const totalIn = sub.reduce((s, r) => s + r.inflow, 0);
  const avgOcc = Math.round(sub.reduce((s, r) => s + r.occClean, 0) / sub.length);
  const rainHrs = sub.filter(r => r.isRain).length;
  return {
    date: d,
    concerts: peakRow.concertNames,
    rainHrs,
    totalInflow: totalIn,
    avgOcc,
    peakOcc: peakRow.occClean,
    peakHour: peakRow.hour + 'h'
  };
});
console.table(rows);

// Also check monthly_parking.csv 2025 ratio relative to July 2025!
const bundle = JSON.parse(fs.readFileSync(path.join(procDir, 'webapp_bundle.json'), 'utf8'));
const mp25 = bundle.monthlyParking.filter(x => x.year === '2025');
const july25 = mp25.find(x => x.month === '07월').count;
const julyAvg2325 = bundle.monthlyParking.filter(x => x.month === '07월').reduce((s, x) => s + x.count, 0) / 3;
console.log('\n2025 Monthly Parking vs July 2025 (68,505) and 3yr Avg by Month:');
const byMonth = {};
bundle.monthlyParking.forEach(x => {
  byMonth[x.month] = byMonth[x.month] || [];
  byMonth[x.month].push(x.count);
});
Object.entries(byMonth).forEach(([m, arr]) => {
  const avg = Math.round(arr.reduce((s, v) => s + v, 0) / arr.length);
  console.log(`${m}: 3yrAvg=${avg}, ratioVsJuly=${(avg / julyAvg2325).toFixed(2)}x, 2025=${mp25.find(x => x.month === m)?.count}`);
});
