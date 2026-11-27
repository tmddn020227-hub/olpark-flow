const fs = require('fs');
const path = require('path');

const rawDir = path.join(__dirname, '..', 'data', 'raw');
const procDir = path.join(__dirname, '..', 'data', 'processed');
fs.mkdirSync(procDir, { recursive: true });

// --- 1. Exact July 2024 performance schedule map (derived from events_2024_2026.json) ---
function getJuly2024EventsForDay(dateStr) {
  const d = new Date(dateStr + 'T00:00:00+09:00');
  const dow = d.getDay(); // 0=Sun, 1=Mon, ..., 6=Sat
  const events = [];

  // Muse Live Pinkfong (2024-05-01 ~ 2024-08-25)
  if (dow === 4 || dow === 5) events.push({ venue: '뮤즈라이브', type: 'family', title: '핑크퐁', times: [11, 15], cap: 240 });
  if (dow === 6) events.push({ venue: '뮤즈라이브', type: 'family', title: '핑크퐁', times: [11, 14, 16.5], cap: 240 });
  if (dow === 0) events.push({ venue: '뮤즈라이브', type: 'family', title: '핑크퐁', times: [11, 14], cap: 240 });

  // Woori Art Hall Jungle Book (2024-07-16 ~ 2024-08-25, no Mon)
  if (dateStr >= '2024-07-16' && dow !== 1) {
    if (dateStr <= '2024-07-18') events.push({ venue: '우리금융아트홀', type: 'family', title: '정글북', times: [11], cap: 1184 });
    else if (dow === 0 || dow === 6) events.push({ venue: '우리금융아트홀', type: 'family', title: '정글북', times: [11, 14, 17], cap: 1184 });
    else events.push({ venue: '우리금융아트홀', type: 'family', title: '정글북', times: [11, 14], cap: 1184 });
  }

  // Concerts
  if (dateStr === '2024-07-06') {
    events.push({ venue: '핸드볼경기장', type: 'concert_mid', title: '차은우 팬콘', times: [18], cap: 5003 });
    events.push({ venue: '올림픽홀', type: 'concert_small', title: '10CM 팬콘', times: [19], cap: 3000 });
  }
  if (dateStr === '2024-07-07') {
    events.push({ venue: '올림픽홀', type: 'concert_small', title: '10CM 팬콘', times: [18], cap: 3000 });
  }
  if (dateStr === '2024-07-12') {
    events.push({ venue: 'KSPO DOME', type: 'concert_mega', title: 'THE BOYZ', times: [19], cap: 15000 });
  }
  if (dateStr === '2024-07-13') {
    events.push({ venue: 'KSPO DOME', type: 'concert_mega', title: 'THE BOYZ', times: [17], cap: 15000 });
    events.push({ venue: '올림픽홀', type: 'concert_small', title: 'DPR', times: [18], cap: 3000 });
  }
  if (dateStr === '2024-07-14') {
    events.push({ venue: 'KSPO DOME', type: 'concert_mega', title: 'THE BOYZ', times: [16], cap: 15000 });
    events.push({ venue: '올림픽홀', type: 'concert_small', title: 'DPR', times: [16], cap: 3000 });
  }
  if (dateStr === '2024-07-20') {
    events.push({ venue: 'KSPO DOME', type: 'concert_mega', title: 'SG워너비', times: [18], cap: 15000 });
    events.push({ venue: '올림픽홀', type: 'concert_small', title: '휘인', times: [18], cap: 3000 });
  }
  if (dateStr === '2024-07-21') {
    events.push({ venue: 'KSPO DOME', type: 'concert_mega', title: 'SG워너비', times: [17], cap: 15000 });
    events.push({ venue: '올림픽홀', type: 'concert_small', title: '휘인', times: [16], cap: 3000 });
  }
  if (dateStr === '2024-07-27') {
    events.push({ venue: 'KSPO DOME', type: 'concert_mega', title: '백현', times: [18], cap: 15000 });
  }
  if (dateStr === '2024-07-28') {
    events.push({ venue: 'KSPO DOME', type: 'concert_mega', title: '백현', times: [16], cap: 15000 });
  }
  return events;
}

// --- 2. Parse entry_exit_202407.csv ---
const eeRaw = fs.readFileSync(path.join(rawDir, 'entry_exit_202407.csv'), 'utf8').trim().split(/\r?\n/);
const baseEpoch = Date.parse('2024-07-01T00:00:00+09:00');
const TOTAL_HOURS = 31 * 24; // 744 hours

const inflow = new Int32Array(TOTAL_HOURS);
const outflow = new Int32Array(TOTAL_HOURS);
const shortTurnCount = new Int32Array(TOTAL_HOURS); // <= 15 min
const staySumInflow = new Float64Array(TOTAL_HOURS);
const stayCntInflow = new Int32Array(TOTAL_HOURS);

// Difference array for exact O(N) hourly occupancy at minute t+30 (mid-hour) and top-of-hour
const diffRaw = new Int32Array(TOTAL_HOURS + 2);
const diffClean = new Int32Array(TOTAL_HOURS + 2);

let totalRows = 0;
let validRows = 0;
let longStayOver24h = 0;
let shortTurnTotal = 0;
let zeroOrSameMin = 0;

function parseLocalMin(str) {
  // "2024-07-01 19:45" -> minutes since 2024-07-01 00:00
  const y = Number(str.slice(0, 4));
  const m = Number(str.slice(5, 7));
  const d = Number(str.slice(8, 10));
  const hh = Number(str.slice(11, 13));
  const mm = Number(str.slice(14, 16));
  if (y !== 2024 || m !== 7) {
    // Handle August exits for late July entries
    const ts = Date.parse(`${str.slice(0, 10)}T${str.slice(11, 16)}:00+09:00`);
    return Math.floor((ts - baseEpoch) / 60000);
  }
  return ((d - 1) * 24 + hh) * 60 + mm;
}

for (let i = 1; i < eeRaw.length; i++) {
  const line = eeRaw[i];
  if (!line) continue;
  totalRows++;
  const parts = line.split(',');
  const entStr = parts[1];
  const extStr = parts[2];
  if (!entStr || !extStr) continue;
  const entMin = parseLocalMin(entStr.trim());
  const extMin = parseLocalMin(extStr.trim());
  const dur = extMin - entMin;
  if (isNaN(dur) || dur < 0) continue;
  validRows++;

  const entHr = Math.floor(entMin / 60);
  const extHr = Math.floor(extMin / 60);
  const isLong = dur > 1440; // > 24 hours
  if (isLong) longStayOver24h++;
  if (dur <= 15) shortTurnTotal++;
  if (dur <= 5) zeroOrSameMin++;

  if (entHr >= 0 && entHr < TOTAL_HOURS) {
    inflow[entHr]++;
    if (dur <= 15) shortTurnCount[entHr]++;
    if (!isLong) {
      staySumInflow[entHr] += dur;
      stayCntInflow[entHr]++;
    }
  }
  if (extHr >= 0 && extHr < TOTAL_HOURS) {
    outflow[extHr]++;
  }

  // Occupancy during hour h: vehicle entered before end of hour h (entMin < (h+1)*60) and exited after start of hour h (extMin >= h*60)
  // Better: mid-hour snapshot at h*60 + 30
  const startH = Math.max(0, Math.floor((entMin + 30) / 60)); // first mid-hour covered? Wait: entMin <= h*60+30 < extMin
  // exact: entMin <= t < extMin where t = h*60 + 30
  // => h >= ceil((entMin - 30) / 60) and h <= floor((extMin - 31) / 60)
  const hStart = Math.max(0, Math.ceil((entMin - 30) / 60));
  const hEnd = Math.min(TOTAL_HOURS - 1, Math.floor((extMin - 31) / 60));
  if (hStart <= hEnd) {
    diffRaw[hStart]++;
    diffRaw[hEnd + 1]--;
    if (!isLong) {
      diffClean[hStart]++;
      diffClean[hEnd + 1]--;
    }
  }
}

const occRaw = new Int32Array(TOTAL_HOURS);
const occClean = new Int32Array(TOTAL_HOURS);
let curR = 0, curC = 0;
for (let h = 0; h < TOTAL_HOURS; h++) {
  curR += diffRaw[h];
  curC += diffClean[h];
  occRaw[h] = curR;
  occClean[h] = curC;
}

console.log('Entry-Exit summary:', { totalRows, validRows, longStayOver24h, shortTurnTotal, zeroOrSameMin });

// --- 3. Load weather_202407.json ---
const weatherJson = JSON.parse(fs.readFileSync(path.join(rawDir, 'weather_202407.json'), 'utf8'));
const wMap = new Map();
weatherJson.hourly.time.forEach((t, idx) => {
  wMap.set(t, {
    temp: weatherJson.hourly.temperature_2m[idx],
    humidity: weatherJson.hourly.relative_humidity_2m[idx],
    precip: weatherJson.hourly.precipitation[idx],
    rain: weatherJson.hourly.rain[idx],
    wind: weatherJson.hourly.wind_speed_10m[idx]
  });
});

// --- 4. Build 744-hour econometric panel ---
const panel = [];
for (let h = 0; h < TOTAL_HOURS; h++) {
  const dayIdx = Math.floor(h / 24) + 1;
  const hour = h % 24;
  const dateStr = `2024-07-${String(dayIdx).padStart(2, '0')}`;
  const isoHour = `${dateStr}T${String(hour).padStart(2, '0')}:00`;
  const dObj = new Date(dateStr + 'T00:00:00+09:00');
  const dow = dObj.getDay();
  const isWeekend = (dow === 0 || dow === 6) ? 1 : 0;

  const dayEvents = getJuly2024EventsForDay(dateStr);
  const concerts = dayEvents.filter(e => e.type !== 'family');
  const families = dayEvents.filter(e => e.type === 'family');

  const hasMega = concerts.some(e => e.type === 'concert_mega') ? 1 : 0;
  const hasMidSmall = concerts.some(e => e.type === 'concert_mid' || e.type === 'concert_small') ? 1 : 0;
  const hasConcert = concerts.length > 0 ? 1 : 0;
  const hasFamily = families.length > 0 ? 1 : 0;
  const concertCap = concerts.reduce((s, e) => s + e.cap, 0);
  const familyCap = families.reduce((s, e) => s + e.cap, 0);

  // Hours relative to main evening concert start (if multiple concerts, use earliest mega or earliest concert)
  let relConcertHour = null;
  if (concerts.length > 0) {
    const main = concerts.find(e => e.type === 'concert_mega') || concerts[0];
    relConcertHour = hour - main.times[0]; // negative = before concert
  }

  // Family show active/pre window
  let minFamilyDelta = null;
  if (families.length > 0) {
    for (const f of families) {
      for (const t of f.times) {
        const diff = hour - t;
        if (minFamilyDelta === null || Math.abs(diff) < Math.abs(minFamilyDelta)) minFamilyDelta = diff;
      }
    }
  }

  const w = wMap.get(isoHour) || { temp: null, humidity: null, precip: 0, rain: 0, wind: 0 };
  const isRain = w.precip > 0.1 ? 1 : 0;
  const isHeavyRain = w.precip >= 2.0 ? 1 : 0;

  panel.push({
    h,
    date: dateStr,
    hour,
    dow,
    isWeekend,
    dayNum: dayIdx,
    isLeftTruncated: dayIdx <= 2 ? 1 : 0,
    inflow: inflow[h],
    outflow: outflow[h],
    netFlow: inflow[h] - outflow[h],
    occRaw: occRaw[h],
    occClean: occClean[h],
    longStayDiff: occRaw[h] - occClean[h],
    shortTurnCount: shortTurnCount[h],
    shortTurnRate: inflow[h] > 0 ? +(shortTurnCount[h] / inflow[h]).toFixed(4) : 0,
    avgStayMin: stayCntInflow[h] > 0 ? +(staySumInflow[h] / stayCntInflow[h]).toFixed(1) : null,
    hasConcert,
    hasMega,
    hasMidSmall,
    hasFamily,
    concertCap,
    familyCap,
    concertNames: concerts.map(c => `${c.venue}:${c.title}`).join(' + '),
    relConcertHour,
    minFamilyDelta,
    temp: w.temp,
    humidity: w.humidity,
    precip: w.precip,
    isRain,
    isHeavyRain,
    wind: w.wind
  });
}

fs.writeFileSync(path.join(procDir, 'hourly_panel_202407.json'), JSON.stringify(panel, null, 2), 'utf8');
console.log('Saved hourly_panel_202407.json:', panel.length, 'rows');

// Print quick peak comparison: concert days vs non-concert weekend vs weekday
const validPanel = panel.filter(r => r.isLeftTruncated === 0 && r.hour >= 9 && r.hour <= 22);
const avg = (arr, fn) => arr.length ? (arr.reduce((s, x) => s + fn(x), 0) / arr.length).toFixed(1) : 0;
const maxVal = (arr, fn) => arr.length ? Math.max(...arr.map(fn)) : 0;

const wkday = validPanel.filter(r => !r.isWeekend && !r.hasConcert);
const wkendNoConcert = validPanel.filter(r => r.isWeekend && !r.hasConcert);
const wkendConcert = validPanel.filter(r => r.hasConcert);
const megaConcert = validPanel.filter(r => r.hasMega);

console.log('\n--- Quick Occupancy Comparison (July 3~31, 09:00~22:00) ---');
console.log('Weekday (no concert): n=', wkday.length, 'avgOcc=', avg(wkday, r => r.occClean), 'maxOcc=', maxVal(wkday, r => r.occClean), 'avgShortTurn=', avg(wkday, r => r.shortTurnRate * 100) + '%');
console.log('Weekend (no concert): n=', wkendNoConcert.length, 'avgOcc=', avg(wkendNoConcert, r => r.occClean), 'maxOcc=', maxVal(wkendNoConcert, r => r.occClean), 'avgShortTurn=', avg(wkendNoConcert, r => r.shortTurnRate * 100) + '%');
console.log('Concert days (all):   n=', wkendConcert.length, 'avgOcc=', avg(wkendConcert, r => r.occClean), 'maxOcc=', maxVal(wkendConcert, r => r.occClean), 'avgShortTurn=', avg(wkendConcert, r => r.shortTurnRate * 100) + '%');
console.log('KSPO DOME days:       n=', megaConcert.length, 'avgOcc=', avg(megaConcert, r => r.occClean), 'maxOcc=', maxVal(megaConcert, r => r.occClean), 'avgShortTurn=', avg(megaConcert, r => r.shortTurnRate * 100) + '%');

// --- 5. Build parking_congestion.csv + 2025-2026 events + weather panel ---
const eventsAll = JSON.parse(fs.readFileSync(path.join(rawDir, 'events_2024_2026.json'), 'utf8'));
const w2Raw = JSON.parse(fs.readFileSync(path.join(rawDir, 'weather_2025_2026.json'), 'utf8'));
const w2Map = new Map();
w2Raw.hourly.time.forEach((t, idx) => {
  w2Map.set(t, {
    temp: w2Raw.hourly.temperature_2m[idx],
    precip: w2Raw.hourly.precipitation[idx],
    humidity: w2Raw.hourly.relative_humidity_2m[idx]
  });
});

const tdEuc = new TextDecoder('euc-kr');
const pcBuf = fs.readFileSync(path.join(rawDir, 'parking_congestion.csv'));
const pcText = pcBuf.slice(0, 200).toString('utf8').includes('일련번호') ? pcBuf.toString('utf8') : tdEuc.decode(pcBuf);
const pcLines = pcText.trim().split(/\r?\n/);
const pcPanel = [];
for (let i = 1; i < pcLines.length; i++) {
  const cols = pcLines[i].replace(/"/g, '').split(',');
  const [seq, lotId, zone, status, regDate, regTime] = cols;
  const hr = regTime.slice(0, 2);
  const w = w2Map.get(`${regDate}T${hr}:00`) || {};
  const evOnDate = eventsAll.filter(e => e.beginDt <= regDate && e.endDt >= regDate);
  const hasKspo = evOnDate.some(e => (e.plc || '').includes('KSPO')) ? 1 : 0;
  const hasAnyConcert = evOnDate.some(e => !/아기상어|정글북|티니핑|뽀로로/.test(e.title || '')) ? 1 : 0;
  const dObj = new Date(regDate + 'T00:00:00+09:00');
  const dow = dObj.getDay();
  pcPanel.push({
    seq: Number(seq), lotId: Number(lotId), zone, status,
    statusNum: status === '만차' ? 2 : (status === '혼잡' ? 1 : 0),
    regDate, regTime, hour: Number(hr), dow, isWeekend: (dow === 0 || dow === 6) ? 1 : 0,
    eventCount: evOnDate.length, hasKspo, hasAnyConcert,
    temp: w.temp ?? null, precip: w.precip ?? 0, isRain: (w.precip || 0) > 0.1 ? 1 : 0
  });
}
fs.writeFileSync(path.join(procDir, 'congestion_panel.json'), JSON.stringify(pcPanel, null, 2), 'utf8');
console.log('Saved congestion_panel.json:', pcPanel.length, 'rows');
