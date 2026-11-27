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
      res.on('end', () => resolve({ status: res.statusCode, buf: Buffer.concat(chunks) }));
    });
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
}

async function fetchFileData(pk, outName) {
  const html = (await request(`https://www.data.go.kr/data/${pk}/fileData.do`)).buf.toString('utf8');
  const m = html.match(/fn_fileDataDown\('([^']+)','([^']+)','([^']*)','([^']+)','([^']+)'\)/) ||
            html.match(/fn_fileDataDown\('([^']+)',\s*'([^']+)',\s*'([^']*)',\s*'([^']+)',\s*'([^']+)'\)/);
  if (!m) { console.log(pk, 'button not found'); return; }
  const [, p1, detailPk, atch, sn] = m;
  const form = new URLSearchParams({
    publicDataDetailPk: detailPk, publicDataPk: p1, atchFileId: atch, fileDetailSn: sn, publicDataTyCode: 'PR0051'
  }).toString();
  const meta = JSON.parse((await request('https://www.data.go.kr/tcs/dss/selectFileDataDownload.do', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8', 'X-Requested-With': 'XMLHttpRequest', 'Referer': `https://www.data.go.kr/data/${pk}/fileData.do` }
  }, form)).buf.toString('utf8'));
  if (!meta.status) { console.log(pk, 'meta fail', meta); return; }
  const dataNm = meta.dataSetFileDetailInfo.publicDataTyDetailCode === 'DATY05' ? meta.dataSetFileDetailInfo.publicDataSj : meta.dataSetFileDetailInfo.dataNm;
  const limit = JSON.parse((await request('https://www.data.go.kr/cmm/cmm/check-limit.json', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8', 'X-Requested-With': 'XMLHttpRequest' }
  }, new URLSearchParams({ atchFileId: meta.atchFileId, fileDetailSn: meta.fileDetailSn }).toString())).buf.toString('utf8'));
  if (limit.needCaptcha) { console.log(pk, 'CAPTCHA'); return; }
  const dlUrl = `https://www.data.go.kr/cmm/cmm/fileDownload.do?atchFileId=${encodeURIComponent(meta.atchFileId)}&fileDetailSn=${encodeURIComponent(meta.fileDetailSn)}&dataNm=${encodeURI(dataNm)}`;
  const fileRes = await request(dlUrl, { headers: { 'Referer': `https://www.data.go.kr/data/${pk}/fileData.do` } });
  const outPath = path.join(__dirname, '..', 'data', 'raw', outName);
  fs.writeFileSync(outPath, fileRes.buf);
  console.log(`Saved ${outName}: ${fileRes.buf.length} bytes`);
}

(async () => {
  await fetchFileData('15089962', 'faq.csv');
  await fetchFileData('15143220', 'grass_facilities.csv');
})();
