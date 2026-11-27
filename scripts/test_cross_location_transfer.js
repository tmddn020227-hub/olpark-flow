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

function invertMatrix(A) {
  const n = A.length;
  const M = A.map((row, i) => [...row, ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0))]);
  for (let i = 0; i < n; i++) {
    let mr = i; for (let k = i + 1; k < n; k++) if (Math.abs(M[k][i]) > Math.abs(M[mr][i])) mr = k;
    [M[i], M[mr]] = [M[mr], M[i]];
    const piv = M[i][i]; for (let j = 0; j < 2 * n; j++) M[i][j] /= piv;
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
  const meat = Array.from({ length: k }, () => new Array(k).fill(0));
  for (let i = 0; i < n; i++) {
    const w = (resid[i] ** 2) / (Math.max(0.05, 1 - h[i]) ** 2);
    for (let a = 0; a < k; a++) for (let b = 0; b < k; b++) meat[a][b] += w * X[i][a] * X[i][b];
  }
  const tmpM = Array.from({ length: k }, (_, a) => Array.from({ length: k }, (_, b) => { let s = 0; for (let m = 0; m < k; m++) s += inv[a][m] * meat[m][b]; return s; }));
  const cov = Array.from({ length: k }, (_, a) => Array.from({ length: k }, (_, b) => { let s = 0; for (let m = 0; m < k; m++) s += tmpM[a][m] * inv[m][b]; return s; }));
  const names = ['Intercept', ...specs.map(f => f.name)];
  return {
    n, r2: +r2.toFixed(4), adjR2: +adjR2.toFixed(4), beta, specs,
    coefs: names.map((name, j) => {
      const se = Math.sqrt(Math.max(0, cov[j][j])), t = se > 0 ? beta[j] / se : 0, p = normalP(t);
      return { name, beta: +beta[j].toFixed(4), t: +t.toFixed(3), p: +p.toFixed(5), sig: p < 0.001 ? '***' : p < 0.01 ? '**' : p < 0.05 ? '*' : '' };
    })
  };
}
function corr(xs, ys) {
  const mx = xs.reduce((a, b) => a + b, 0) / xs.length, my = ys.reduce((a, b) => a + b, 0) / ys.length;
  return xs.reduce((s, x, i) => s + (x - mx) * (ys[i] - my), 0) / Math.sqrt(xs.reduce((s, x) => s + (x - mx) ** 2, 0) * ys.reduce((s, y) => s + (y - my) ** 2, 0));
}

(async () => {
  // 1. Re-fetch CardSubwayTime with STRICT deduplication by (ym, SBWY_ROUT_LN_NM, STTN)
  const months = [];
  for (let y = 2023; y <= 2026; y++) {
    const maxM = y === 2026 ? 10 : 12;
    for (let m = 1; m <= maxM; m++) months.push(`${y}${String(m).padStart(2, '0')}`);
  }
  const stnDedup = {};
  for (const ym of months) {
    const j = await get(`http://openapi.seoul.go.kr:8088/${KEY}/json/CardSubwayTime/1/1000/${ym}/`);
    const rows = j?.CardSubwayTime?.row || [];
    const seen = new Set();
    for (const r of rows) {
      const stn = (r.STTN || '').trim(), ln = (r.SBWY_ROUT_LN_NM || '').trim();
      const dedupKey = `${ym}|${ln}|${stn}`;
      if (seen.has(dedupKey)) continue;
      seen.add(dedupKey);
      const keyName = stn.startsWith('올림픽공원') ? '올림픽공원'
        : stn === '한성백제' ? '한성백제'
        : stn.startsWith('몽촌토성') ? '몽촌토성'
        : stn.startsWith('종합운동장') ? '종합운동장'
        : stn === '서울숲' ? '서울숲' : null;
      if (!keyName) continue;
      let offSum = 0;
      for (let h = 4; h <= 23; h++) offSum += Number(r[`HR_${h}_GET_OFF_NOPE`] || 0);
      stnDedup[keyName] = stnDedup[keyName] || {};
      stnDedup[keyName][ym] = (stnDedup[keyName][ym] || 0) + offSum;
    }
  }
  fs.writeFileSync(path.join(rawDir, 'seoul_subway_monthly_dedup.json'), JSON.stringify(stnDedup, null, 2), 'utf8');

  console.log('=== 1. Deduplicated 2026 (1-10m) vs 2025 (1-10m) YoY Growth ===');
  for (const stn of Object.keys(stnDedup)) {
    let s25 = 0, s26 = 0;
    for (let m = 1; m <= 10; m++) {
      const mm = String(m).padStart(2, '0');
      s25 += stnDedup[stn][`2025${mm}`] || 0;
      s26 += stnDedup[stn][`2026${mm}`] || 0;
    }
    console.log(`  ${stn}: 2025=${s25.toLocaleString()} -> 2026=${s26.toLocaleString()} (${(((s26 - s25) / s25) * 100).toFixed(2)}%)`);
  }

  // 2. Leave-One-Year-Out Cross Validation on 36-Month OlPark Parking Cars!
  const td = new TextDecoder('euc-kr');
  const mpLines = td.decode(fs.readFileSync(path.join(rawDir, 'monthly_parking.csv'))).trim().split(/\r?\n/).slice(1).map(l => l.split(',').map(s => s.trim()));
  const panel36 = [];
  const mpOl = {}, mpMi = {};
  for (const [yr, mo, loc, cnt] of mpLines) {
    const ym = `${yr}${mo.replace(/[^0-9]/g, '').padStart(2, '0')}`;
    if (loc.includes('올림픽')) mpOl[ym] = Number(cnt);
    else if (loc.includes('미사')) mpMi[ym] = Number(cnt);
  }
  for (const ym of Object.keys(mpOl).sort()) {
    panel36.push({
      ym, yr: Number(ym.slice(0, 4)), mo: Number(ym.slice(4, 6)),
      olCars: mpOl[ym],
      misari: mpMi[ym],
      subOl: stnDedup['올림픽공원'][ym],
      subSeoulForest: stnDedup['서울숲'][ym],
      subJamsil: stnDedup['종합운동장'][ym]
    });
  }
  console.log('\n=== 2. 36-Month Deduplicated Correlation with OlPark Parking ===');
  for (const f of ['misari', 'subOl', 'subSeoulForest', 'subJamsil']) {
    console.log(`  ${f}: r=${corr(panel36.map(x => x[f]), panel36.map(x => x.olCars)).toFixed(4)}`);
  }

  // LOYO-CV: Predict OlPark Monthly Cars using (a) Month Mean alone vs (b) Month Mean + Misari + SeoulForest + Jamsil
  let aeBase = 0, aeCross = 0, aeOlSub = 0;
  for (const testYr of [2023, 2024, 2025]) {
    const tr = panel36.filter(r => r.yr !== testYr), te = panel36.filter(r => r.yr === testYr);
    const moMeans = {};
    for (let m = 1; m <= 12; m++) {
      const sub = tr.filter(r => r.mo === m);
      moMeans[m] = sub.reduce((s, r) => s + r.olCars, 0) / sub.length;
    }
    const mCross = runOLS(tr, r => r.olCars, [
      { name: 'moMeanEst', fn: r => moMeans[r.mo] },
      { name: 'misari', fn: r => r.misari },
      { name: 'subSeoulForest', fn: r => r.subSeoulForest }
    ]);
    const mOlSub = runOLS(tr, r => r.olCars, [
      { name: 'moMeanEst', fn: r => moMeans[r.mo] },
      { name: 'subOl', fn: r => r.subOl }
    ]);
    for (const r of te) {
      aeBase += Math.abs(moMeans[r.mo] - r.olCars);
      const pCross = mCross.beta[0] + mCross.beta[1] * moMeans[r.mo] + mCross.beta[2] * r.misari + mCross.beta[3] * r.subSeoulForest;
      const pOlSub = mOlSub.beta[0] + mOlSub.beta[1] * moMeans[r.mo] + mOlSub.beta[2] * r.subOl;
      aeCross += Math.abs(pCross - r.olCars);
      aeOlSub += Math.abs(pOlSub - r.olCars);
    }
  }
  console.log('\n=== 3. Leave-One-Year-Out CV MAE on Monthly OlPark Cars (N=36) ===');
  console.log({
    MonthMeanOnly_MAE: Math.round(aeBase / 36),
    Plus_Misari_SeoulForest_MAE: Math.round(aeCross / 36),
    Plus_OlParkSubway_MAE: Math.round(aeOlSub / 36)
  });

  // 3. Test 2026 Daily Cross-Location & Public Holiday Elasticity (N=267 days!)
  const daily26 = JSON.parse(fs.readFileSync(path.join(rawDir, 'seoul_subway_daily_2026.json'), 'utf8'));
  const events = JSON.parse(fs.readFileSync(path.join(rawDir, 'events_2024_2026.json'), 'utf8'));
  const holSet = new Set(JSON.parse(fs.readFileSync(path.join(rawDir, 'kr_holidays_2024_2026.json'), 'utf8')).map(h => h.date));
  const w25 = JSON.parse(fs.readFileSync(path.join(rawDir, 'weather_2025_2026.json'), 'utf8')).hourly;
  const rainDates = new Set();
  w25.time.forEach((t, i) => {
    const hr = Number(t.slice(11, 13));
    if (hr >= 10 && hr <= 18 && (w25.rain[i] || 0) >= 0.5) rainDates.add(t.slice(0, 10));
  });

  const rows26 = [];
  for (const [dt, obj] of Object.entries(daily26)) {
    if (!obj['올림픽공원'] || !obj['서울숲']) continue;
    const dow = new Date(dt + 'T00:00:00+09:00').getDay();
    const isWeekend = (dow === 0 || dow === 6) ? 1 : 0;
    const isHolOnly = (holSet.has(dt) && !isWeekend) ? 1 : 0;
    const dayEvs = events.filter(e => e.beginDt <= dt && e.endDt >= dt);
    const hasKspo = dayEvs.some(e => (e.plc || '').includes('KSPO')) ? 1 : 0;
    const hasSmall = dayEvs.some(e => /(핸드볼|올림픽홀|아레나|아트홀)/.test(e.plc || '')) ? 1 : 0;
    rows26.push({
      dt, isWeekend, isHolOnly, hasKspo, hasSmall,
      isRain: rainDates.has(dt) ? 1 : 0,
      olOff: obj['올림픽공원'],
      sfOff: obj['서울숲'],
      jmOff: obj['종합운동장'] || 0
    });
  }

  const nonKspo26 = rows26.filter(r => !r.hasKspo && !r.hasSmall);
  console.log(`\n=== 4. 2026 Daily Non-Concert Analysis (total=${rows26.length}d, nonConcert=${nonKspo26.length}d, holOnly=${rows26.filter(r => r.isHolOnly).length}d) ===`);
  if (nonKspo26.length >= 20) {
    console.log('Non-concert Daily Correlation (OlPark Subway vs Seoul Forest): r=' +
      corr(nonKspo26.map(r => r.olOff), nonKspo26.map(r => r.sfOff)).toFixed(4));
  }
  const mOl26 = runOLS(rows26, r => Math.log(r.olOff), [
    { name: 'isWeekend', fn: r => r.isWeekend },
    { name: 'isHolOnly', fn: r => r.isHolOnly },
    { name: 'hasKspo', fn: r => r.hasKspo },
    { name: 'hasSmall', fn: r => r.hasSmall },
    { name: 'isRain', fn: r => r.isRain }
  ]);
  console.log('2026 Daily ln(OlPark Subway) OLS+HC3:');
  console.table(mOl26.coefs);

  const mSf26 = runOLS(rows26, r => Math.log(r.sfOff), [
    { name: 'isWeekend', fn: r => r.isWeekend },
    { name: 'isHolOnly', fn: r => r.isHolOnly },
    { name: 'isRain', fn: r => r.isRain }
  ]);
  console.log('2026 Daily ln(Seoul Forest - Similar Park) OLS+HC3:');
  console.table(mSf26.coefs);
})();
