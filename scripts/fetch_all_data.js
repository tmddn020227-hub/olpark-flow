const https = require('https');
const fs = require('fs');
const path = require('path');

function request(url, options = {}, body = null) {
  return new Promise((resolve, reject) => {
    const req = https.request(url, {
      method: options.method || 'GET',
      headers: Object.assign({ 'User-Agent': 'Mozilla/5.0' }, options.headers || {})
    }, res => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        return request(new URL(res.headers.location, url).href, { headers: options.headers }, null).then(resolve, reject);
      }
      const chunks = [];
      res.on('data', c => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, data: Buffer.concat(chunks).toString('utf8') }));
    });
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
}

(async () => {
  const outDir = path.join(__dirname, '..', 'data', 'raw');
  fs.mkdirSync(outDir, { recursive: true });

  // 1. Fetch events from 2024-01 to 2026-12 via ksponco eventInfoListAjax.es
  const months = [];
  for (const y of [2024, 2025, 2026]) {
    for (let m = 1; m <= 12; m++) {
      months.push(`${y}${String(m).padStart(2, '0')}`);
    }
  }

  const allEventsMap = new Map();
  for (const ym of months) {
    const res = await request('https://www.ksponco.or.kr/olympicpark/eventInfo/eventInfoListAjax.es', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json;charset=UTF-8',
        'X-Requested-With': 'XMLHttpRequest',
        'Referer': 'https://www.ksponco.or.kr/olympicpark/eventInfo/eventInfoList?mid=a20301010100'
      }
    }, JSON.stringify({ nowYM: ym, plcCd: '' }));
    try {
      const json = JSON.parse(res.data);
      const list = [...(json[0] || []), ...(json[1] || [])];
      for (const item of list) {
        if (!allEventsMap.has(item.evtSeq)) {
          allEventsMap.set(item.evtSeq, item);
        }
      }
    } catch (e) {
      console.error('Failed month', ym, e.message);
    }
  }

  const events = [...allEventsMap.values()];
  fs.writeFileSync(path.join(outDir, 'events_2024_2026.json'), JSON.stringify(events, null, 2), 'utf8');
  console.log('Saved events_2024_2026.json:', events.length, 'unique events');
  const july2024 = events.filter(e => (e.beginDt <= '2024-07-31') && (e.endDt >= '2024-07-01'));
  console.log('July 2024 events:', july2024.length);
  july2024.forEach(e => console.log(`  [${e.plc}] ${e.title} (${e.beginDt}~${e.endDt}) | ${e.tm}`));

  // 2. Fetch weather from Open-Meteo Archive for Songpa Olympic Park (37.5207, 127.1227)
  const w1 = await request('https://archive-api.open-meteo.com/v1/archive?latitude=37.5207&longitude=127.1227&start_date=2024-07-01&end_date=2024-07-31&hourly=temperature_2m,relative_humidity_2m,precipitation,rain,wind_speed_10m&timezone=Asia%2FSeoul');
  fs.writeFileSync(path.join(outDir, 'weather_202407.json'), w1.data, 'utf8');
  console.log('Saved weather_202407.json:', w1.status, w1.data.length);

  const w2 = await request('https://archive-api.open-meteo.com/v1/archive?latitude=37.5207&longitude=127.1227&start_date=2025-02-01&end_date=2026-08-31&hourly=temperature_2m,relative_humidity_2m,precipitation,rain,wind_speed_10m&timezone=Asia%2FSeoul');
  fs.writeFileSync(path.join(outDir, 'weather_2025_2026.json'), w2.data, 'utf8');
  console.log('Saved weather_2025_2026.json:', w2.status, w2.data.length);
})();
