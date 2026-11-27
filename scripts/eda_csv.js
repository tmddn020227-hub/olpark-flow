const fs = require('fs');
const dir = 'C:/Users/tmddn/.gemini/antigravity/scratch/olpark-parking-analytics/data/raw/';

const pc = fs.readFileSync(dir + 'parking_congestion.csv', 'utf8').trim().split(/\r?\n/);
console.log('parking_congestion rows:', pc.length - 1);
const zones = {};
const levels = {};
const dates = new Set();
for (let i = 1; i < pc.length; i++) {
  const cols = pc[i].replace(/"/g, '').split(',');
  zones[cols[2]] = (zones[cols[2]] || 0) + 1;
  levels[cols[3]] = (levels[cols[3]] || 0) + 1;
  dates.add(cols[4]);
}
const sDates = [...dates].sort();
console.log('zones:', zones, 'levels:', levels, 'unique dates:', sDates.length, 'min/max:', sDates[0], sDates[sDates.length - 1]);

const ee = fs.readFileSync(dir + 'entry_exit_202407.csv', 'utf8').trim().split(/\r?\n/);
console.log('\nentry_exit_202407 rows:', ee.length - 1);
let missingExit = 0, negativeDur = 0, over24h = 0;
const durations = [];
for (let i = 1; i < ee.length; i++) {
  const [d, ent, ext] = ee[i].split(',');
  if (!ext || !ext.trim()) { missingExit++; continue; }
  const t1 = Date.parse(ent.replace(' ', 'T'));
  const t2 = Date.parse(ext.replace(' ', 'T'));
  const mins = (t2 - t1) / 60000;
  if (isNaN(mins) || mins < 0) negativeDur++;
  else {
    if (mins > 1440) over24h++;
    durations.push(mins);
  }
}
durations.sort((a, b) => a - b);
console.log({
  missingExit, negativeDur, over24h, valid: durations.length,
  p10: durations[Math.floor(durations.length * 0.1)],
  p50: durations[Math.floor(durations.length * 0.5)],
  p90: durations[Math.floor(durations.length * 0.9)],
  p99: durations[Math.floor(durations.length * 0.99)],
  max: durations[durations.length - 1]
});

const mp = fs.readFileSync(dir + 'monthly_parking.csv', 'utf8').trim().split(/\r?\n/);
console.log('\nmonthly_parking rows:', mp.length - 1);
console.log(mp.slice(0, 15).join('\n'));
