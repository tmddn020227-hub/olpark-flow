const http = require('http');
const fs = require('fs');
const path = require('path');

const rawDir = path.join(__dirname, '..', 'data', 'raw');
const KEY = process.env.SEOUL_API_KEY || (fs.existsSync(path.join(rawDir, '.seoul_key')) ? fs.readFileSync(path.join(rawDir, '.seoul_key'), 'utf8').trim() : '');

function get(url) {
  return new Promise(res => {
    http.get(url, { timeout: 10000 }, r => {
      const c = []; r.on('data', d => c.push(d));
      r.on('end', () => {
        try { res(JSON.parse(Buffer.concat(c).toString('utf8'))); }
        catch (e) { res(null); }
      });
    }).on('error', () => res(null)).on('timeout', function () { this.destroy(); res(null); });
  });
}

(async () => {
  // 1. Audit CardSubwayTime 202507 vs 202607 line breakdown for 올림픽공원
  for (const ym of ['202507', '202607', '202510', '202610']) {
    const j = await get(`http://openapi.seoul.go.kr:8088/${KEY}/json/CardSubwayTime/1/1000/${ym}/`);
    const rows = (j?.CardSubwayTime?.row || []).filter(r => (r.STTN || '').includes('올림픽공원') || (r.STTN || '').includes('서울숲'));
    console.log(`\nAudit ${ym}:`);
    rows.forEach(r => {
      let off = 0; for (let h = 4; h <= 23; h++) off += Number(r[`HR_${h}_GET_OFF_NOPE`] || 0);
      console.log(`  [${r.SBWY_ROUT_LN_NM}] ${r.STTN}: off=${off.toLocaleString()}`);
    });
  }

  // 2. Audit GetParkInfo Songpa fields for any live counts
  const pk = await get(`http://openapi.seoul.go.kr:8088/${KEY}/json/GetParkInfo/1/200/${encodeURIComponent('송파')}`);
  const pkRows = pk?.GetParkInfo?.row || [];
  const sampleKeys = new Set(); pkRows.forEach(r => Object.keys(r).forEach(k => sampleKeys.add(k)));
  console.log('\nGetParkInfo all field keys:', [...sampleKeys]);
  const withCur = pkRows.filter(r => Object.keys(r).some(k => /NOW|CUR|PRK_CNT|AVAIL/i.test(k) && !/YN|TM/i.test(k) && r[k] !== '' && r[k] != null));
  console.log('Lots with numeric live field:', withCur.length);

  // 3. Fetch Daily CardSubwayStatsNew for 2026-03-01 .. 2026-11-22 (all stations in 1 call/day!)
  // Batch concurrency = 6 for ~265 days (~10 sec)
  const targetMap = stn => stn.startsWith('올림픽공원') ? '올림픽공원'
    : stn === '한성백제' ? '한성백제'
    : stn.startsWith('몽촌토성') ? '몽촌토성'
    : stn === '서울숲' ? '서울숲'
    : stn.startsWith('종합운동장') ? '종합운동장'
    : stn.startsWith('뚝섬') ? '뚝섬' : null;

  const dates = [];
  for (let ts = Date.parse('2026-03-01T00:00:00Z'); ts <= Date.parse('2026-11-22T00:00:00Z'); ts += 86400000) {
    dates.push(new Date(ts).toISOString().slice(0, 10));
  }
  const daily = {};
  const CONC = 6;
  for (let i = 0; i < dates.length; i += CONC) {
    const chunk = dates.slice(i, i + CONC);
    await Promise.all(chunk.map(async dt => {
      const ymd = dt.replace(/-/g, '');
      const j = await get(`http://openapi.seoul.go.kr:8088/${KEY}/json/CardSubwayStatsNew/1/1000/${ymd}/`);
      const rows = j?.CardSubwayStatsNew?.row;
      if (!Array.isArray(rows)) return;
      const dayObj = {};
      for (const r of rows) {
        const key = targetMap((r.SBWY_STNS_NM || '').trim());
        if (!key) continue;
        dayObj[key] = (dayObj[key] || 0) + Number(r.GTOFF_TNOPE || 0);
      }
      if (Object.keys(dayObj).length) daily[dt] = dayObj;
    }));
  }
  fs.writeFileSync(path.join(rawDir, 'seoul_subway_daily_2026.json'), JSON.stringify(daily, null, 2), 'utf8');
  console.log(`\nSaved seoul_subway_daily_2026.json: ${Object.keys(daily).length} days`);
})();
