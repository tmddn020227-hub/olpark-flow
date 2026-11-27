const fs = require('fs');
const path = require('path');
const https = require('https');

const raw = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'raw', 'linked_2025_kcisa.json'), 'utf8'));
console.log('Total 2025 records:', raw.length);
const dates = raw.map(r => (r.ISSUED_DATE || '').slice(0, 10)).filter(Boolean).sort();
console.log('Date range:', dates[0], '~', dates[dates.length - 1], 'unique dates:', new Set(dates).size);

// Check all keys across items
const keys = new Set();
raw.forEach(r => Object.keys(r).forEach(k => keys.add(k)));
console.log('Keys:', [...keys]);
console.log('Non-null DESCRIPTION:', raw.filter(r => r.DESCRIPTION !== null && r.DESCRIPTION !== '').length);

// Check TITLE patterns
const titlePatterns = raw.filter(r => r.TITLE && !r.TITLE.includes('공연관람객수:0'));
console.log('Concert hour rows:', titlePatterns.length);
const sampleTitles = [...new Set(titlePatterns.map(r => r.TITLE))].slice(0, 12);
console.log('Sample concert TITLEs:\n', sampleTitles);

// Check culture.go.kr search for '올림픽공원 입출차'
https.get('https://www.data.go.kr/data/15159093/openapi.do', { headers: { 'User-Agent': 'Mozilla/5.0' } }, res => {
  const c = []; res.on('data', d => c.push(d));
  res.on('end', () => {
    const h = Buffer.concat(c).toString('utf8');
    console.log('\n15159093 links:', [...h.matchAll(/https?:\/\/[^"'<\s)]*(?:culture|kcisa|bigdata)[^"'<\s)]*/gi)].map(m => m[0]));
  });
});
https.get('https://www.culture.go.kr/data/openapi/openapiList.do?searchWrd=' + encodeURIComponent('올림픽공원'), { headers: { 'User-Agent': 'Mozilla/5.0' } }, res => {
  const c = []; res.on('data', d => c.push(d));
  res.on('end', () => {
    const h = Buffer.concat(c).toString('utf8');
    const items = [...h.matchAll(/openapiView\.do\?id=(\d+)[^"']*["'][^>]*>([\s\S]*?)<\/a>/g)].map(m => ({ id: m[1], t: m[2].replace(/<[^>]+>/g, '').trim() }));
    console.log('culture.go.kr search results:', items);
  });
});
