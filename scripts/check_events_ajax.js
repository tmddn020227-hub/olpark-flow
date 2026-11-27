const https = require('https');
const fs = require('fs');
const path = require('path');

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
  const evHtml = (await fetch('https://www.ksponco.or.kr/olympicpark/eventInfo/eventInfoList?mid=a20301010100')).data;
  const idx = evHtml.indexOf('item.plc');
  console.log('=== eventInfoList full AJAX script ===\n', evHtml.slice(Math.max(0, idx - 2500), idx + 100));

  // Check if past events are already in HTML or loaded via AJAX
  const pastCount = (evHtml.match(/eventInfoView/g) || []).length;
  console.log('eventInfoView occurrences in initial HTML:', pastCount);
})();
