const https = require('https');
const fs = require('fs');
const path = require('path');

function request(url, options = {}, body = null) {
  return new Promise((resolve, reject) => {
    const req = https.request(url, {
      method: options.method || 'GET',
      headers: Object.assign({ 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' }, options.headers || {})
    }, res => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        return request(new URL(res.headers.location, url).href, { headers: options.headers }, null).then(resolve, reject);
      }
      const chunks = [];
      res.on('data', c => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, buf: Buffer.concat(chunks) }));
    });
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
}

async function downloadFileData(pk, detailPk, fileDetailSn, outName) {
  const form = new URLSearchParams({
    publicDataDetailPk: detailPk,
    publicDataPk: pk,
    atchFileId: '',
    fileDetailSn: fileDetailSn,
    publicDataTyCode: 'PR0051'
  }).toString();

  const metaRes = await request('https://www.data.go.kr/tcs/dss/selectFileDataDownload.do', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
      'X-Requested-With': 'XMLHttpRequest',
      'Referer': `https://www.data.go.kr/data/${pk}/fileData.do`
    }
  }, form);

  const json = JSON.parse(metaRes.buf.toString('utf8'));
  if (!json.status) {
    console.log(`[${pk}] meta failed:`, json);
    return;
  }
  const dataNm = json.dataSetFileDetailInfo.publicDataTyDetailCode === 'DATY05'
    ? json.dataSetFileDetailInfo.publicDataSj
    : json.dataSetFileDetailInfo.dataNm;

  // Check limit
  const limitForm = new URLSearchParams({ atchFileId: json.atchFileId, fileDetailSn: json.fileDetailSn }).toString();
  const limitRes = await request('https://www.data.go.kr/cmm/cmm/check-limit.json', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
      'X-Requested-With': 'XMLHttpRequest'
    }
  }, limitForm);
  const limitJson = JSON.parse(limitRes.buf.toString('utf8'));
  if (limitJson.needCaptcha) {
    console.log(`[${pk}] BLOCKED: CAPTCHA required`);
    return;
  }

  const dlUrl = `https://www.data.go.kr/cmm/cmm/fileDownload.do?atchFileId=${encodeURIComponent(json.atchFileId)}&fileDetailSn=${encodeURIComponent(json.fileDetailSn)}&dataNm=${encodeURI(dataNm)}`;
  const fileRes = await request(dlUrl, { headers: { 'Referer': `https://www.data.go.kr/data/${pk}/fileData.do` } });
  const outDir = path.join(__dirname, '..', 'data', 'raw');
  fs.mkdirSync(outDir, { recursive: true });
  const outPath = path.join(outDir, outName);
  fs.writeFileSync(outPath, fileRes.buf);
  console.log(`[${pk}] Saved ${outName}: ${fileRes.buf.length} bytes (status ${fileRes.status})`);
}

(async () => {
  await downloadFileData('15164156', 'uddi:34862174-8dc7-4230-9d35-ea44801c18f1', '1', 'parking_congestion.csv');
  await downloadFileData('15131671', 'uddi:927e88c8-da17-4883-a1d9-e3be66c858fc', '1', 'monthly_parking.csv');
  await downloadFileData('15138735', 'uddi:d0e4bf79-59b5-4dc4-b5b8-ecf05e94e98c', '1', 'entry_exit_202407.csv');

  // Check OpenAPI endpoint info inside 15164822/openapi.do (around tab-layer-api-01 bottom / script)
  const apiHtml = (await request('https://www.data.go.kr/data/15164822/openapi.do')).buf.toString('utf8');
  const epMatches = [...apiHtml.matchAll(/https?:\/\/apis\.data\.go\.kr[^"'<\s\\]+|baseUrl[^;,\n]+|엔드포인트[^<\n]+|요청주소[^<\n]+/gi)].map(m => m[0]);
  console.log('\n[15164822] endpoint hints:', [...new Set(epMatches)].slice(0, 15));
  const detailScripts = [...apiHtml.matchAll(/<script[^>]*src="([^"]+)"/gi)].map(m => m[1]).filter(s => /api|detail|dss/i.test(s));
  console.log('[15164822] detail scripts:', detailScripts);
})();
