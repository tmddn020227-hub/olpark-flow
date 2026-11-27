const http = require('http');
const fs = require('fs');
const path = require('path');

const rawDir = path.join(__dirname, '..', 'data', 'raw');
const KEY = process.env.SEOUL_API_KEY || (fs.existsSync(path.join(rawDir, '.seoul_key')) ? fs.readFileSync(path.join(rawDir, '.seoul_key'), 'utf8').trim() : '');

function get(url) {
  return new Promise((res, rej) => {
    http.get(url, r => {
      const c = []; r.on('data', d => c.push(d));
      r.on('end', () => {
        try { res(JSON.parse(Buffer.concat(c).toString('utf8'))); }
        catch (e) { res({ err: e.message }); }
      });
    }).on('error', rej);
  });
}

(async () => {
  // 1. Inspect full GetParkInfo schema & live-enabled lots in Songpa & Gangdong
  const liveLots = [];
  for (const gu of ['송파', '강동']) {
    const pk = await get(`http://openapi.seoul.go.kr:8088/${KEY}/json/GetParkInfo/1/200/${encodeURIComponent(gu)}`);
    const rows = pk.GetParkInfo?.row || [];
    if (rows[0]) console.log(`\n=== GetParkInfo (${gu}) count=${rows.length}, first full item ===\n`, rows[0]);
    const unique = new Map();
    for (const r of rows) {
      const nm = r.PKLT_NM || r.PARKING_NAME;
      const cd = r.PKLT_CD || r.PARKING_CODE;
      const cap = Number(r.TPKCT || r.CAPACITY || 0);
      const now = r.NOW_PRK_VHCL_CNT ?? r.CUR_PARKING;
      const yn = r.PRK_STTS_YN || r.QUE_STATUS;
      if (!unique.has(cd) && cap >= 20) unique.set(cd, { gu, nm, addr: r.ADDR, cap, now, yn, upd: r.NOW_PRK_VHCL_UPDT_TM || r.CUR_PARKING_TIME, lat: r.LAT, lng: r.LOT });
    }
    liveLots.push(...unique.values());
  }
  console.log('\nUnique Songpa/Gangdong >=20 cap lots (first 18):');
  console.table(liveLots.slice(0, 18).map(({ lat, lng, ...rest }) => rest));

  // 2. Fetch CardSubwayTime across 202301..202610 (46 months) for OlPark + Similar Venues (Jamsil/Seoul Forest)
  const months = [];
  for (let y = 2023; y <= 2026; y++) {
    const maxM = y === 2026 ? 10 : 12;
    for (let m = 1; m <= maxM; m++) months.push(`${y}${String(m).padStart(2, '0')}`);
  }
  const targetStations = ['올림픽공원(한국체대)', '한성백제', '몽촌토성(평화의문)', '종합운동장', '서울숲', '양재시민의숲(매헌)'];
  const stnData = {}; // stn -> ym -> { on, off, afternoonOff(13..18), eveningOn(19..22) }

  for (const ym of months) {
    // Query top 1000 rows once per month instead of per-station! (Seoul has ~618 rows total/month)
    const j = await get(`http://openapi.seoul.go.kr:8088/${KEY}/json/CardSubwayTime/1/1000/${ym}/`);
    const rows = j.CardSubwayTime?.row || [];
    for (const r of rows) {
      const stn = (r.STTN || '').trim();
      if (!targetStations.some(ts => stn === ts || stn.startsWith(ts.split('(')[0]))) continue;
      const keyName = stn.startsWith('올림픽공원') ? '올림픽공원'
        : stn.startsWith('몽촌토성') ? '몽촌토성'
        : stn.startsWith('종합운동장') ? '종합운동장'
        : stn.startsWith('서울숲') ? '서울숲'
        : stn.startsWith('양재시민의숲') ? '양재시민의숲' : stn;
      let onSum = 0, offSum = 0, aftOff = 0, eveOn = 0;
      for (let h = 4; h <= 23; h++) {
        const on = Number(r[`HR_${h}_GET_ON_NOPE`] || 0);
        const off = Number(r[`HR_${h}_GET_OFF_NOPE`] || 0);
        onSum += on; offSum += off;
        if (h >= 13 && h <= 18) aftOff += off;
        if (h >= 19 && h <= 22) eveOn += on;
      }
      stnData[keyName] = stnData[keyName] || {};
      const prev = stnData[keyName][ym] || { on: 0, off: 0, aftOff: 0, eveOn: 0 };
      stnData[keyName][ym] = {
        on: prev.on + onSum,
        off: prev.off + offSum,
        aftOff: prev.aftOff + aftOff,
        eveOn: prev.eveOn + eveOn
      };
    }
  }
  fs.writeFileSync(path.join(rawDir, 'seoul_subway_monthly_2023_2026.json'), JSON.stringify(stnData, null, 2), 'utf8');
  console.log('\nSaved seoul_subway_monthly_2023_2026.json. Stations:', Object.keys(stnData));

  // 3. Correlate monthly_parking.csv (2023~2025, 36m) with OlPark subway & similar stations!
  const td = new TextDecoder('euc-kr');
  const mp = td.decode(fs.readFileSync(path.join(rawDir, 'monthly_parking.csv'))).trim().split(/\r?\n/).slice(1)
    .map(l => l.split(',').map(s => s.trim()))
    .filter(([, , loc]) => loc && loc.includes('올림픽'))
    .map(([yr, mo, , cnt]) => ({ ym: `${yr}${mo.replace(/[^0-9]/g, '').padStart(2, '0')}`, cars: Number(cnt) }));

  function corr(xs, ys) {
    const mx = xs.reduce((a, b) => a + b, 0) / xs.length, my = ys.reduce((a, b) => a + b, 0) / ys.length;
    return xs.reduce((s, x, i) => s + (x - mx) * (ys[i] - my), 0) / Math.sqrt(xs.reduce((s, x) => s + (x - mx) ** 2, 0) * ys.reduce((s, y) => s + (y - my) ** 2, 0));
  }

  console.log('\n=== Monthly Correlation vs OlPark Parking Cars (2023.01~2025.12, N=36) ===');
  for (const stn of Object.keys(stnData)) {
    const paired = mp.filter(m => stnData[stn][m.ym]);
    if (paired.length < 12) continue;
    const rOff = corr(paired.map(m => stnData[stn][m.ym].off), paired.map(m => m.cars));
    const rAft = corr(paired.map(m => stnData[stn][m.ym].aftOff), paired.map(m => m.cars));
    console.log(`  ${stn} (N=${paired.length}): total_off r=${rOff.toFixed(4)} | afternoon_off r=${rAft.toFixed(4)}`);
  }

  // 4. Compare 2026 (Jan~Oct) vs 2025 (Jan~Oct) YoY trend across OlPark, Seoul Forest, Jamsil!
  console.log('\n=== 2026 (Jan-Oct) vs 2025 (Jan-Oct) YoY Ridership Growth ===');
  for (const stn of Object.keys(stnData)) {
    let s25 = 0, s26 = 0;
    for (let m = 1; m <= 10; m++) {
      const mm = String(m).padStart(2, '0');
      if (stnData[stn][`2025${mm}`] && stnData[stn][`2026${mm}`]) {
        s25 += stnData[stn][`2025${mm}`].off;
        s26 += stnData[stn][`2026${mm}`].off;
      }
    }
    if (s25 > 0) console.log(`  ${stn}: 2025(1~10월)=${s25.toLocaleString()} -> 2026(1~10월)=${s26.toLocaleString()} (${(((s26 - s25) / s25) * 100).toFixed(2)}%)`);
  }
})();
