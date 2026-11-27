const http = require('http');
const fs = require('fs');
const path = require('path');

const keyPath = path.join(__dirname, '..', 'data', 'raw', '.seoul_key');
const KEY = process.env.SEOUL_API_KEY || (fs.existsSync(keyPath) ? fs.readFileSync(keyPath, 'utf8').trim() : '');

function get(url) {
  return new Promise((res, rej) => {
    http.get(url, r => {
      const c = []; r.on('data', d => c.push(d));
      r.on('end', () => {
        try { res(JSON.parse(Buffer.concat(c).toString('utf8'))); }
        catch (e) { res({ raw: Buffer.concat(c).toString('utf8').slice(0, 300) }); }
      });
    }).on('error', rej);
  });
}

(async () => {
  // 1. Check CardSubwayStatsNew across 2024-07, 2025-07, 2025-11, 2026-06, 2026-11
  for (const dt of ['20240720', '20250720', '20251115', '20260606', '20261120']) {
    const j = await get(`http://openapi.seoul.go.kr:8088/${KEY}/json/CardSubwayStatsNew/1/5/${dt}/${encodeURIComponent('5호선')}/${encodeURIComponent('올림픽공원')}`);
    const r = j.CardSubwayStatsNew?.row?.[0];
    console.log(`CardSubwayStatsNew ${dt}:`, j.CardSubwayStatsNew?.RESULT?.CODE || j.RESULT?.CODE, r ? `${r.SBWY_STNS_NM} on=${r.GTON_TNOPE} off=${r.GTOFF_TNOPE}` : j.RESULT?.MESSAGE);
  }

  // 2. Check CardSubwayTime across 202407, 202507, 202511, 202610
  for (const ym of ['202407', '202507', '202511', '202610']) {
    const j = await get(`http://openapi.seoul.go.kr:8088/${KEY}/json/CardSubwayTime/1/5/${ym}/${encodeURIComponent('5호선')}/${encodeURIComponent('올림픽공원(한국체대)')}`);
    const r = j.CardSubwayTime?.row?.[0];
    console.log(`CardSubwayTime ${ym}:`, j.CardSubwayTime?.RESULT?.CODE || j.RESULT?.CODE, r ? `keys=${Object.keys(r).length} 15h_off=${r.HR_15_GET_OFF_TNOPE || r.FIFTEEN_ALIGHT_NUM}` : j.RESULT?.MESSAGE);
    if (r) console.log('  sample row keys:', Object.keys(r).slice(0, 14));
  }

  // 3. Check GetParkInfo for 송파 (or all rows sample)
  const pk = await get(`http://openapi.seoul.go.kr:8088/${KEY}/json/GetParkInfo/1/200/${encodeURIComponent('송파')}`);
  console.log('\nGetParkInfo 송파:', pk.GetParkInfo?.list_total_count, pk.GetParkInfo?.RESULT || pk.RESULT);
  if (pk.GetParkInfo?.row) {
    console.log('Sample 송파 lots:', pk.GetParkInfo.row.slice(0, 10).map(x => `${x.PKLT_NM || x.PARKING_NAME} (${x.ADDR}) cap=${x.TPKCT || x.CAPACITY} cur=${x.NOW_PRK_VHCL_CNT || x.CUR_PARKING} code=${x.PKLT_CD || x.PARKING_CODE}`));
  } else {
    // try without filter
    const pk2 = await get(`http://openapi.seoul.go.kr:8088/${KEY}/json/GetParkInfo/1/10/`);
    console.log('GetParkInfo all sample:', JSON.stringify(pk2).slice(0, 500));
  }
})();
