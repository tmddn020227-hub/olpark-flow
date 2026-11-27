const fs = require('fs');
const path = require('path');
const https = require('https');
const http = require('http');

const rawDir = path.join(__dirname, '..', 'data', 'raw');
const procDir = path.join(__dirname, '..', 'data', 'processed');

function fetchJson(url) {
  return new Promise((res, rej) => {
    const lib = url.startsWith('https') ? https : http;
    lib.get(url, { headers: { 'User-Agent': 'Mozilla/5.0' } }, r => {
      const d = [];
      r.on('data', c => d.push(c));
      r.on('end', () => {
        try { res(JSON.parse(Buffer.concat(d).toString('utf8'))); }
        catch (e) { res(null); }
      });
    }).on('error', rej);
  });
}

function invertMatrix(A) {
  const n = A.length;
  const M = A.map((row, i) => [...row, ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0))]);
  for (let i = 0; i < n; i++) {
    let mr = i; for (let k = i + 1; k < n; k++) if (Math.abs(M[k][i]) > Math.abs(M[mr][i])) mr = k;
    [M[i], M[mr]] = [M[mr], M[i]];
    const piv = M[i][i];
    if (Math.abs(piv) < 1e-12) throw new Error('Singular matrix at col ' + i);
    for (let j = 0; j < 2 * n; j++) M[i][j] /= piv;
    for (let k = 0; k < n; k++) { if (k === i) continue; const f = M[k][i]; for (let j = 0; j < 2 * n; j++) M[k][j] -= f * M[i][j]; }
  }
  return M.map(r => r.slice(n));
}

function normalP(z) {
  const x = Math.abs(z) / Math.SQRT2, t = 1 / (1 + 0.3275911 * x);
  return 1 - (1 - (((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t) * Math.exp(-x * x));
}

function runOLS(rows, yFn, specs) {
  const n = rows.length, k = specs.length + 1;
  const X = rows.map(r => [1, ...specs.map(f => f.fn(r))]), y = rows.map(yFn);
  const XtX = Array.from({ length: k }, () => new Array(k).fill(0)), Xty = new Array(k).fill(0);
  for (let i = 0; i < n; i++) for (let a = 0; a < k; a++) { Xty[a] += X[i][a] * y[i]; for (let b = 0; b < k; b++) XtX[a][b] += X[i][a] * X[i][b]; }
  const inv = invertMatrix(XtX), beta = inv.map(row => row.reduce((s, v, j) => s + v * Xty[j], 0));
  const resid = new Array(n), h = new Array(n), ym = y.reduce((s, v) => s + v, 0) / n;
  let rss = 0, tss = 0;
  for (let i = 0; i < n; i++) {
    let p = 0; for (let a = 0; a < k; a++) p += X[i][a] * beta[a];
    resid[i] = y[i] - p; rss += resid[i] ** 2; tss += (y[i] - ym) ** 2;
    let hi = 0; for (let a = 0; a < k; a++) { let tmp = 0; for (let b = 0; b < k; b++) tmp += inv[a][b] * X[i][b]; hi += X[i][a] * tmp; }
    h[i] = hi;
  }
  const r2 = 1 - rss / tss, adjR2 = 1 - (1 - r2) * (n - 1) / (n - k);
  const fStat = ((tss - rss) / (k - 1)) / (rss / (n - k));
  const meat = Array.from({ length: k }, () => new Array(k).fill(0));
  for (let i = 0; i < n; i++) {
    const w = (resid[i] ** 2) / (Math.max(0.05, 1 - h[i]) ** 2);
    for (let a = 0; a < k; a++) for (let b = 0; b < k; b++) meat[a][b] += w * X[i][a] * X[i][b];
  }
  const tmpM = Array.from({ length: k }, (_, a) => Array.from({ length: k }, (_, b) => { let s = 0; for (let m = 0; m < k; m++) s += inv[a][m] * meat[m][b]; return s; }));
  const cov = Array.from({ length: k }, (_, a) => Array.from({ length: k }, (_, b) => { let s = 0; for (let m = 0; m < k; m++) s += tmpM[a][m] * inv[m][b]; return s; }));
  const names = ['Intercept', ...specs.map(f => f.name)];
  return {
    n, r2: +r2.toFixed(4), adjR2: +adjR2.toFixed(4), fStat: +fStat.toFixed(2),
    coefs: names.map((name, j) => {
      const se = Math.sqrt(Math.max(0, cov[j][j])), t = se > 0 ? beta[j] / se : 0, p = normalP(t);
      return { name, beta: +beta[j].toFixed(4), seHC3: +se.toFixed(4), t: +t.toFixed(3), p: +p.toFixed(5), sig: p < 0.001 ? '***' : p < 0.01 ? '**' : p < 0.05 ? '*' : '' };
    })
  };
}

(async () => {
  // 1. Fetch & save KR Public Holidays 2024-2026
  const holPath = path.join(rawDir, 'kr_holidays_2024_2026.json');
  const holAll = [];
  for (const yr of [2024, 2025, 2026]) {
    const arr = await fetchJson(`https://date.nager.at/api/v3/PublicHolidays/${yr}/KR`);
    if (Array.isArray(arr)) holAll.push(...arr.map(x => ({ date: x.date, name: x.localName })));
  }
  fs.writeFileSync(holPath, JSON.stringify(holAll, null, 2), 'utf8');
  const holSet = new Set(holAll.map(h => h.date));
  console.log('Saved KR holidays:', holAll.length);

  // 2. Build 3-year Olympic Park monthly index from monthly_parking.csv
  const td = new TextDecoder('euc-kr');
  const mpLines = td.decode(fs.readFileSync(path.join(rawDir, 'monthly_parking.csv'))).trim().split(/\r?\n/).slice(1);
  const byMonth = {};
  for (const ln of mpLines) {
    const parts = ln.split(',').map(s => s.replace(/^"|"$/g, '').trim());
    const [yr, moStr, loc, cntStr] = parts;
    if (!loc || !loc.includes('올림픽공원')) continue;
    const m = Number(moStr.replace(/[^0-9]/g, ''));
    if (!m || m < 1 || m > 12) continue;
    byMonth[m] = byMonth[m] || [];
    byMonth[m].push(Number(cntStr));
  }
  const monthMeans = {};
  let sumM = 0;
  for (let m = 1; m <= 12; m++) {
    monthMeans[m] = byMonth[m].reduce((s, v) => s + v, 0) / byMonth[m].length;
    sumM += monthMeans[m];
  }
  const overallMean = sumM / 12;
  const monthIdx = {};
  for (let m = 1; m <= 12; m++) monthIdx[m] = +(monthMeans[m] / overallMean).toFixed(4);
  console.log('3-yr Monthly Index (mean=1.0):', monthIdx);

  // 3. Load 2025-2026 weather & KCISA & congestion panel
  const pcPanel = JSON.parse(fs.readFileSync(path.join(procDir, 'congestion_panel.json'), 'utf8'));
  const w25 = JSON.parse(fs.readFileSync(path.join(rawDir, 'weather_2025_2026.json'), 'utf8')).hourly;
  const w25Map = new Map();
  w25.time.forEach((t, i) => w25Map.set(t, {
    hum: w25.relative_humidity_2m[i],
    wind: w25.wind_speed_10m[i],
    rain: w25.rain[i]
  }));

  const kcisa = JSON.parse(fs.readFileSync(path.join(rawDir, 'linked_2025_kcisa.json'), 'utf8'));
  const kDateMaxAud = new Map();
  for (const item of kcisa) {
    const dt = item.ISSUED_DATE;
    if (!dt) continue;
    const m = (item.TITLE || '').match(/공연관람객수:(\d+)/);
    const aud = m ? Number(m[1]) : 0;
    kDateMaxAud.set(dt.slice(0, 10), Math.max(kDateMaxAud.get(dt.slice(0, 10)) || 0, aud));
  }

  // Enrich congestion panel
  const pcRich = pcPanel.map(r => {
    const m = Number(r.regDate.slice(5, 7));
    const hrKey = `${r.regDate}T${String(r.hour).padStart(2, '0')}:00`;
    const wm = w25Map.get(hrKey) || { hum: 60, wind: 2, rain: 0 };
    const isHol = holSet.has(r.regDate) ? 1 : 0;
    const dayAud = kDateMaxAud.get(r.regDate) || 0;
    return {
      ...r,
      month: m,
      monthIdx: monthIdx[m],
      relJulyIdx: +(monthIdx[m] / monthIdx[7]).toFixed(4),
      isHoliday: isHol,
      isWkdOrHol: (r.isWeekend || isHol) ? 1 : 0,
      isHolOnly: (isHol && !r.isWeekend) ? 1 : 0,
      multiEvent: r.eventCount >= 2 ? 1 : 0,
      extraEvents: Math.max(0, (r.eventCount || 0) - 1),
      hum: wm.hum ?? 60,
      wind: wm.wind ?? 2,
      aud_1000: dayAud / 1000,
      is2026: r.regDate.startsWith('2026-') ? 1 : 0,
      isMorning: r.hour < 13 ? 1 : 0,
      isAfternoon: (r.hour >= 13 && r.hour <= 18) ? 1 : 0,
      isEvening: r.hour > 18 ? 1 : 0
    };
  });

  const holCountInPc = pcRich.filter(r => r.isHoliday).length;
  const multiCountInPc = pcRich.filter(r => r.multiEvent).length;
  console.log(`\npcRich N=${pcRich.length}, holidayRows=${holCountInPc}, multiEventRows=${multiCountInPc}, 2026Rows=${pcRich.filter(r => r.is2026).length}`);

  // Check Seoul Subway ridership for 2026 dates in pcRich (>= 2026-03)
  const dates26 = [...new Set(pcRich.filter(r => r.regDate >= '2026-03-01').map(r => r.regDate))].sort();
  console.log('2026 dates overlapping Seoul Subway sample API:', dates26);
  const subMap = new Map();
  for (const d of dates26) {
    const ymd = d.replace(/-/g, '');
    let totalOff = 0, ok = false;
    for (const [line, stn] of [['5호선', '올림픽공원'], ['9호선', '올림픽공원'], ['9호선', '한성백제']]) {
      const j = await fetchJson(`http://openapi.seoul.go.kr:8088/sample/json/CardSubwayStatsNew/1/2/${ymd}/${encodeURIComponent(line)}/${encodeURIComponent(stn)}`);
      const row = j?.CardSubwayStatsNew?.row?.[0];
      if (row) { totalOff += Number(row.GTOFF_TNOPE || 0); ok = true; }
    }
    if (ok) subMap.set(d, totalOff);
  }
  console.log('Fetched 2026 subway dates:', [...subMap.entries()]);

  // Test A: Full 699 panel ordinal status (0/1/2) & isFull regressions
  const zoneSpecs = ['P1A', 'P1B', 'P2', 'P4', 'P5', 'P6', 'P7', 'P8', 'P9', 'P10'].map(z => ({ name: 'zone_' + z, fn: r => r.zone === z ? 1 : 0 }));
  const mFullAll = runOLS(pcRich, r => (r.statusNum === 2 ? 1 : 0), [
    { name: 'isWeekend', fn: r => r.isWeekend },
    { name: 'isHolOnly', fn: r => r.isHolOnly },
    { name: 'isAfternoon', fn: r => r.isAfternoon },
    { name: 'isMorning', fn: r => r.isMorning },
    { name: 'hasKspo', fn: r => r.hasKspo },
    { name: 'hasAnyConcert', fn: r => r.hasAnyConcert },
    { name: 'extraEvents', fn: r => r.extraEvents },
    { name: 'monthIdx', fn: r => r.monthIdx },
    { name: 'isRain', fn: r => r.isRain },
    { name: 'temp_c', fn: r => r.temp },
    { name: 'hum', fn: r => r.hum },
    { name: 'wind', fn: r => r.wind },
    { name: 'is2026', fn: r => r.is2026 },
    ...zoneSpecs
  ]);
  console.log(`\n=== Model A: 2025-2026 Congestion isFull (N=${mFullAll.n}, R2=${mFullAll.r2}, AdjR2=${mFullAll.adjR2}, F=${mFullAll.fStat}) ===`);
  console.table(mFullAll.coefs);

  const mStatAll = runOLS(pcRich, r => r.statusNum, [
    { name: 'isWeekend', fn: r => r.isWeekend },
    { name: 'isHolOnly', fn: r => r.isHolOnly },
    { name: 'isAfternoon', fn: r => r.isAfternoon },
    { name: 'isMorning', fn: r => r.isMorning },
    { name: 'hasKspo', fn: r => r.hasKspo },
    { name: 'hasAnyConcert', fn: r => r.hasAnyConcert },
    { name: 'extraEvents', fn: r => r.extraEvents },
    { name: 'monthIdx', fn: r => r.monthIdx },
    { name: 'isRain', fn: r => r.isRain },
    { name: 'temp_c', fn: r => r.temp },
    { name: 'hum', fn: r => r.hum },
    { name: 'wind', fn: r => r.wind },
    { name: 'is2026', fn: r => r.is2026 },
    ...zoneSpecs
  ]);
  console.log(`\n=== Model B: 2025-2026 Congestion Ordinal 0/1/2 (N=${mStatAll.n}, R2=${mStatAll.r2}, AdjR2=${mStatAll.adjR2}, F=${mStatAll.fStat}) ===`);
  console.table(mStatAll.coefs);

  // Test C: Non-KSPO days in 2025-2026 (where aud_1000 === 0 in 2025, or non-concert weekends vs weekdays)
  const pcNoAud = pcRich.filter(r => r.aud_1000 === 0 && r.hasKspo === 0);
  console.log('\npcNoAud (no KCISA concert & no KSPO) N=', pcNoAud.length, 'wkd=', pcNoAud.filter(r => r.isWeekend).length);
  if (pcNoAud.length >= 30) {
    const cSpecs = [
      { name: 'isWeekend', fn: r => r.isWeekend },
      { name: 'isAfternoon', fn: r => r.isAfternoon },
      { name: 'monthIdx', fn: r => r.monthIdx },
      { name: 'isRain', fn: r => r.isRain },
      { name: 'hum', fn: r => r.hum },
      { name: 'P1A_or_P1B', fn: r => (r.zone === 'P1A' || r.zone === 'P1B') ? 1 : 0 }
    ].filter(sp => new Set(pcNoAud.map(sp.fn)).size > 1);
    const mNonCon = runOLS(pcNoAud, r => r.statusNum, cSpecs);
    console.log(`=== Model C: 2025-2026 Non-KSPO/No-KCISA-Aud Days (N=${mNonCon.n}, R2=${mNonCon.r2}, AdjR2=${mNonCon.adjR2}, F=${mNonCon.fStat}) ===`);
    console.table(mNonCon.coefs);
  }

  // Test D: 2024.07 hourly panel extra tests (humidity, wind, temp, Friday, time bins)
  const hp = JSON.parse(fs.readFileSync(path.join(procDir, 'hourly_panel_202407.json'), 'utf8'))
    .filter(r => r.isLeftTruncated === 0 && r.hour >= 8 && r.hour <= 22);
  console.log('\n2024.07 sample keys:', Object.keys(hp[0]));
  const m24 = runOLS(hp, r => Math.log(Math.max(1, r.occClean)), [
    { name: 'hasMega', fn: r => r.hasMega },
    { name: 'hasMidSmall', fn: r => r.hasMidSmall },
    { name: 'isRain', fn: r => r.isRain },
    { name: 'temp', fn: r => r.temp ?? 25 },
    { name: 'humidity', fn: r => r.humidity ?? 75 },
    { name: 'wind', fn: r => r.wind ?? 2 },
    { name: 'isFriday', fn: r => r.dow === 5 ? 1 : 0 },
    { name: 'isEvening_17_20', fn: r => (r.hour >= 17 && r.hour <= 20) ? 1 : 0 },
    { name: 'isAfternoon_13_16', fn: r => (r.hour >= 13 && r.hour <= 16) ? 1 : 0 }
  ]);
  console.log(`\n=== Model D: 2024.07 ln(Occ) Extra Features (N=${m24.n}, R2=${m24.r2}, AdjR2=${m24.adjR2}, F=${m24.fStat}) ===`);
  console.table(m24.coefs);

  // Test F: Empirical Zone x TimeBin & Zone x Weekend cross-tab + 5-fold CV Brier Score
  const zonesMain = ['P5', 'P6', 'P2', 'P4', 'P7', 'P1A', 'P1B'];
  const zoneStats = {};
  for (const z of zonesMain) {
    const sub = pcRich.filter(r => r.zone === z);
    const mSub = sub.filter(r => r.hour < 13), aSub = sub.filter(r => r.hour >= 13 && r.hour <= 18), eSub = sub.filter(r => r.hour > 18);
    const wkdSub = sub.filter(r => r.isWeekend === 1), wkSub = sub.filter(r => r.isWeekend === 0);
    const avg = arr => arr.length ? +(arr.reduce((s, r) => s + r.statusNum, 0) / (2 * arr.length)).toFixed(3) : null;
    zoneStats[z] = {
      n: sub.length,
      allIdx: avg(sub),
      mornIdx: avg(mSub),
      aftIdx: avg(aSub),
      eveIdx: avg(eSub),
      wkIdx: avg(wkSub),
      wkdIdx: avg(wkdSub)
    };
  }
  console.log('\n=== Empirical Zone Congestion Severity Index (0=원활, 0.5=혼잡, 1.0=만차) ===');
  console.table(zoneStats);

  // Test E: 2026 subset with Seoul Subway ridership
  const pc26sub = pcRich.filter(r => subMap.has(r.regDate)).map(r => ({ ...r, subOff1000: subMap.get(r.regDate) / 1000 }));
  if (pc26sub.length >= 15) {
    const m26 = runOLS(pc26sub, r => r.statusNum, [
      { name: 'subOff1000', fn: r => r.subOff1000 },
      { name: 'isWeekend', fn: r => r.isWeekend },
      { name: 'isAfternoon', fn: r => r.isAfternoon }
    ]);
    console.log(`\n=== Model E: 2026 Seoul Subway Ridership Test (N=${m26.n}, R2=${m26.r2}, F=${m26.fStat}) ===`);
    console.table(m26.coefs);
  }
})();
