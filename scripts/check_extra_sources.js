const https = require('https');

function fetch(url) {
  return new Promise((resolve, reject) => {
    https.get(url, { headers: { 'User-Agent': 'Mozilla/5.0' } }, res => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        return fetch(new URL(res.headers.location, url).href).then(resolve, reject);
      }
      const chunks = [];
      res.on('data', c => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, data: Buffer.concat(chunks).toString('utf8') }));
    }).on('error', reject);
  });
}

(async () => {
  // 1. Inspect ksponco eventInfoList JS to see AJAX endpoint for past/current events
  const evHtml = (await fetch('https://www.ksponco.or.kr/olympicpark/eventInfo/eventInfoList?mid=a20301010100')).data;
  const idx = evHtml.indexOf('item.plc');
  console.log('=== eventInfoList JS ===\n', evHtml.slice(Math.max(0, idx - 1200), idx + 600));

  // 2. Check culture.go.kr search for '올림픽공원 차량입출차'
  const cUrl = 'https://www.culture.go.kr/data/openapi/openapiView.do?id=15164822';
  try {
    const r = await fetch(cUrl);
    console.log('\n=== culture.go.kr ===', r.status, r.data.length);
  } catch (e) {
    console.log('culture err:', e.message);
  }

  // 3. Test Open-Meteo archive for Songpa Olympic Park (2024-07-01 ~ 2024-07-31)
  const wUrl = 'https://archive-api.open-meteo.com/v1/archive?latitude=37.5207&longitude=127.1227&start_date=2024-07-01&end_date=2024-07-31&hourly=temperature_2m,relative_humidity_2m,precipitation,rain,wind_speed_10m&timezone=Asia%2FSeoul';
  try {
    const w = await fetch(wUrl);
    console.log('\n=== Open-Meteo 2024-07 ===', w.status, w.data.slice(0, 400));
  } catch (e) {
    console.log('weather err:', e.message);
  }
})();
