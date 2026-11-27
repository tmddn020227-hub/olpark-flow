const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { syncCloudBackup, fetchLiveEvents, runSelfCalibration } = require('./self_calibrator');

const root = path.join(__dirname, '..');
const logPath = path.join(root, 'data', 'raw', 'live_parking_log.jsonl');
const cityLogPath = path.join(root, 'data', 'raw', 'live_citydata_log.jsonl');
const cloudLogPath = path.join(root, 'data', 'raw', 'cloud_live_log.jsonl');
const weatherCachePath = path.join(root, 'data', 'processed', 'weather_cache.json');
const keyFile = path.join(root, 'data', 'raw', '.seoul_key');
const SEOUL_KEY = (process.env.SEOUL_API_KEY || (fs.existsSync(keyFile) ? fs.readFileSync(keyFile, 'utf8') : '')).trim();
const PORT = Number(process.env.PORT) || 4173;
const HOST = process.env.HOST || (process.env.PORT ? '0.0.0.0' : '127.0.0.1');

const mime = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.csv': 'text/csv; charset=utf-8'
};

const state = {
  parkingSum: null,
  parkingUpdatedAt: null,
  lastChangedTs: null,
  outliersFiltered: 0,
  history: [],
  gateRoads: null,
  roadOverall: null,
  crowd: null,
  jamsilLot: null,
  cityUpdatedAt: null,
  lastCityTs: null,
  reports: [],
  selfLearning: null,
  liveEvents: null,
  weather: null,
  weatherUpdatedAt: null,
  lastWeatherTs: null
};

function fetchJson(url) {
  return new Promise(resolve => {
    const lib = url.startsWith('https') ? https : http;
    const req = lib.get(url, { headers: { 'User-Agent': 'OlParkFlow/1.0' }, timeout: 15000 }, res => {
      const c = [];
      res.on('data', d => c.push(d));
      res.on('end', () => {
        try { resolve(JSON.parse(Buffer.concat(c).toString('utf8'))); }
        catch { resolve(null); }
      });
    });
    req.on('timeout', () => { req.destroy(); resolve(null); });
    req.on('error', () => resolve(null));
  });
}

async function pollParking(attempt = 0) {
  if (process.env.OLPARK_OFFLINE === '1') return;
  const data = await fetchJson('https://www.ksponco.or.kr/online/main/parkingorsApi.do?apiKey=PARKING21803504&_=' + Date.now());
  if (Array.isArray(data) && data[0] && typeof data[0].parking_sum !== 'undefined') {
    const sum = Number(data[0].parking_sum);
    const ts = Date.now();
    // Noise & Spike Preprocessing: reject <0, >4000 (overnight ~1.1k + cap ~2.2k), or >200-car jump inside <=3 min
    if (!Number.isFinite(sum) || sum < 0 || sum > 4000) {
      state.outliersFiltered++;
      return;
    }
    const prev = state.history[state.history.length - 1];
    if (prev && (ts - prev.ts) <= 180000 && Math.abs(sum - prev.sum) > 200) {
      state.outliersFiltered++;
      return;
    }
    if (state.parkingSum !== sum) state.lastChangedTs = ts;
    state.parkingSum = sum;
    state.parkingUpdatedAt = new Date(ts + 9 * 3600 * 1000).toISOString().slice(11, 16);
    state.history.push({ ts, sum });
    const cutoff = ts - 24 * 3600 * 1000;
    while (state.history.length > 0 && state.history[0].ts < cutoff) state.history.shift();
    try {
      fs.mkdirSync(path.dirname(logPath), { recursive: true });
      fs.appendFileSync(logPath, JSON.stringify({ ts, kst: new Date(ts + 9 * 3600 * 1000).toISOString().slice(0, 19), sum }) + '\n', 'utf8');
    } catch {}
  } else if (attempt === 0) {
    setTimeout(() => pollParking(1), 8000);
  }
}

function avgSpd(list) {
  if (!list.length) return null;
  const spd = +(list.reduce((s, r) => s + Number(r.SPD || 0), 0) / list.length).toFixed(1);
  const idx = spd <= 15 ? '정체' : spd <= 25 ? '서행' : '원활';
  return { spd, idx, n: list.length };
}

async function pollCitydata(attempt = 0) {
  if (!SEOUL_KEY || process.env.OLPARK_OFFLINE === '1') return;
  const [ol, js] = await Promise.all([
    fetchJson(`http://openapi.seoul.go.kr:8088/${SEOUL_KEY}/json/citydata/1/5/${encodeURIComponent('올림픽공원')}`),
    fetchJson(`http://openapi.seoul.go.kr:8088/${SEOUL_KEY}/json/citydata/1/5/${encodeURIComponent('잠실 관광특구')}`)
  ]);
  const cOl = ol?.CITYDATA;
  if (cOl) {
    const lp = cOl.LIVE_PPLTN_STTS?.[0];
    if (lp) {
      const age1020 = +((Number(lp.PPLTN_RATE_10 || 0) + Number(lp.PPLTN_RATE_20 || 0)).toFixed(1));
      const age4060 = +((Number(lp.PPLTN_RATE_40 || 0) + Number(lp.PPLTN_RATE_50 || 0) + Number(lp.PPLTN_RATE_60 || 0)).toFixed(1));
      state.crowd = {
        lvl: lp.AREA_CONGEST_LVL,
        msg: lp.AREA_CONGEST_MSG,
        min: Number(lp.AREA_PPLTN_MIN || 0),
        max: Number(lp.AREA_PPLTN_MAX || 0),
        age1020,
        age4060,
        time: lp.PPLTN_TIME,
        fcst: (lp.FCST_PPLTN || []).slice(0, 8).map(f => ({
          time: (f.FCST_TIME || '').slice(11, 16),
          lvl: f.FCST_CONGEST_LVL,
          min: Number(f.FCST_PPLTN_MIN || 0),
          max: Number(f.FCST_PPLTN_MAX || 0)
        }))
      };
    }
    const rAvg = cOl.ROAD_TRAFFIC_STTS?.AVG_ROAD_DATA;
    if (rAvg) {
      state.roadOverall = {
        idx: rAvg.ROAD_TRAFFIC_IDX,
        spd: Number(rAvg.ROAD_TRAFFIC_SPD || 0),
        msg: rAvg.ROAD_MSG,
        time: rAvg.ROAD_TRAFFIC_TIME
      };
    }
    const rLinks = cOl.ROAD_TRAFFIC_STTS?.ROAD_TRAFFIC_STTS || [];
    state.gateRoads = {
      north2: avgSpd(rLinks.filter(r => (r.END_ND_NM || '').includes('북2문'))),
      east2: avgSpd(rLinks.filter(r => (r.END_ND_NM || '').includes('동문교차로'))),
      south2: avgSpd(rLinks.filter(r => (r.END_ND_NM || '').includes('남2문'))),
      west: avgSpd(rLinks.filter(r => (r.END_ND_NM || '').includes('남4문') || (r.ROAD_NM === '올림픽로' && (r.END_ND_NM || '').includes('올림픽공원앞교차로'))))
    };
    state.cityUpdatedAt = new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(11, 16);
    state.lastCityTs = Date.now();
  }
  const cJs = js?.CITYDATA;
  if (cJs && Array.isArray(cJs.PRK_STTS)) {
    const jamsil = cJs.PRK_STTS.find(p => (p.PRK_NM || '').includes('잠실역') && p.CUR_PRK_YN === 'Y');
    if (jamsil) {
      const cap = Number(jamsil.CPCTY || 357);
      const cur = Number(jamsil.CUR_PRK_CNT || 0);
      state.jamsilLot = {
        name: jamsil.PRK_NM,
        addr: jamsil.ROAD_ADDR || jamsil.ADDRESS,
        cap, cur, avail: Math.max(0, cap - cur), time: jamsil.CUR_PRK_TIME
      };
    }
  }
  if (cOl || cJs) {
    try {
      const ts = Date.now();
      state.lastCityTs = ts;
      if (!state.cityUpdatedAt) state.cityUpdatedAt = new Date(ts + 9 * 3600 * 1000).toISOString().slice(11, 16);
      fs.mkdirSync(path.dirname(cityLogPath), { recursive: true });
      fs.appendFileSync(cityLogPath, JSON.stringify({
        ts,
        kst: new Date(ts + 9 * 3600 * 1000).toISOString().slice(0, 19),
        parkingSum: state.parkingSum,
        roadOverall: state.roadOverall ? { spd: state.roadOverall.spd, idx: state.roadOverall.idx } : null,
        gateRoads: state.gateRoads,
        crowd: state.crowd ? { min: state.crowd.min, max: state.crowd.max, lvl: state.crowd.lvl, age1020: state.crowd.age1020, age4060: state.crowd.age4060 } : null,
        jamsilAvail: state.jamsilLot ? state.jamsilLot.avail : null
      }) + '\n', 'utf8');
    } catch {}
  } else if (attempt === 0) {
    setTimeout(() => pollCitydata(1), 8000);
  }
}

async function pollWeather(attempt = 0) {
  if (process.env.OLPARK_OFFLINE === '1') return;
  const url = 'https://api.open-meteo.com/v1/forecast?latitude=37.5207&longitude=127.1227&current=temperature_2m,precipitation,weather_code,wind_speed_10m&hourly=temperature_2m,precipitation_probability,precipitation,weather_code&timezone=Asia%2FSeoul&forecast_days=14';
  const data = await fetchJson(url);
  if (data && data.current && data.hourly) {
    const ts = Date.now();
    state.weather = { current: data.current, hourly: data.hourly };
    state.weatherUpdatedAt = new Date(ts + 9 * 3600 * 1000).toISOString().slice(11, 16);
    state.lastWeatherTs = ts;
    try {
      fs.mkdirSync(path.dirname(weatherCachePath), { recursive: true });
      fs.writeFileSync(weatherCachePath, JSON.stringify({ ts, updatedAt: state.weatherUpdatedAt, ...state.weather }), 'utf8');
    } catch {}
  } else if (attempt === 0) {
    setTimeout(() => pollWeather(1), 8000);
  }
}

try {
  if (fs.existsSync(logPath)) {
    const lines = fs.readFileSync(logPath, 'utf8').trim().split(/\r?\n/).slice(-1440);
    const cutoff = Date.now() - 24 * 3600 * 1000;
    for (const l of lines) {
      if (!l) continue;
      const obj = JSON.parse(l);
      if (obj.ts >= cutoff) state.history.push({ ts: obj.ts, sum: obj.sum });
    }
    if (lines.length > 0) {
      const lastP = JSON.parse(lines[lines.length - 1]);
      if (lastP && lastP.sum != null) {
        state.parkingSum = Number(lastP.sum);
        state.parkingUpdatedAt = (lastP.kst || '').slice(11, 16) || null;
        state.lastChangedTs = Number(lastP.ts) || Date.now();
      }
    }
  }
  if (fs.existsSync(cityLogPath)) {
    const cLines = fs.readFileSync(cityLogPath, 'utf8').trim().split(/\r?\n/).filter(Boolean);
    if (cLines.length > 0) {
      const lastC = JSON.parse(cLines[cLines.length - 1]);
      if (lastC) {
        if (lastC.roadOverall) state.roadOverall = lastC.roadOverall;
        if (lastC.gateRoads) state.gateRoads = lastC.gateRoads;
        if (lastC.crowd) state.crowd = lastC.crowd;
        if (lastC.jamsilAvail != null) state.jamsilLot = { name: '잠실역 공영주차장(시)', addr: '송파구 올림픽로 300', cap: 357, cur: Math.max(0, 357 - Number(lastC.jamsilAvail)), avail: Number(lastC.jamsilAvail), time: lastC.kst || '' };
        state.cityUpdatedAt = (lastC.kst || '').slice(11, 16) || null;
        state.lastCityTs = Number(lastC.ts || 0) || null;
      }
    }
  }
  if (fs.existsSync(weatherCachePath)) {
    const wc = JSON.parse(fs.readFileSync(weatherCachePath, 'utf8'));
    if (wc && wc.current && wc.hourly) {
      state.weather = { current: wc.current, hourly: wc.hourly };
      state.weatherUpdatedAt = wc.updatedAt || null;
      state.lastWeatherTs = Number(wc.ts || 0) || null;
    }
  }
} catch {}

pollParking();
pollCitydata();
pollWeather();
setInterval(pollParking, 60 * 1000);
setInterval(pollCitydata, 3 * 60 * 1000);
setInterval(pollWeather, 15 * 60 * 1000);

function hydrateCityFromCloudSnapshot() {
  try {
    if (!fs.existsSync(cloudLogPath)) return;
    const lines = fs.readFileSync(cloudLogPath, 'utf8').trim().split(/\r?\n/).filter(Boolean);
    let needPark = true;
    let needCity = true;
    let needWeather = true;
    const kstToday = new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);
    for (let i = lines.length - 1; i >= 0 && (needPark || needCity || needWeather); i--) {
      const c = JSON.parse(lines[i]);
      if (!c) continue;
      if (needPark && c.parkingSum != null && Number.isFinite(Number(c.parkingSum)) && Number(c.parkingSum) >= 0 && Number(c.parkingSum) <= 4000) {
        const lastHistTs = state.history.length ? state.history[state.history.length - 1].ts : 0;
        if (Number(c.ts || 0) > lastHistTs) {
          state.parkingSum = Number(c.parkingSum);
          state.parkingUpdatedAt = (c.kst || '').slice(11, 16) || state.parkingUpdatedAt;
          state.lastChangedTs = Number(c.ts || 0) || state.lastChangedTs;
        }
        needPark = false;
      }
      if (needCity && (c.roadAvg || c.jamsilAvail != null || c.crowd)) {
        if (!state.lastCityTs || Number(c.ts || 0) > state.lastCityTs) {
          if (c.roadAvg) state.roadOverall = c.roadAvg;
          if (c.gateRoads) state.gateRoads = c.gateRoads;
          if (c.crowd) state.crowd = c.crowd;
          if (c.jamsilAvail != null) state.jamsilLot = { name: '잠실역 공영주차장(시)', addr: '송파구 올림픽로 300', cap: 357, cur: Math.max(0, 357 - Number(c.jamsilAvail)), avail: Number(c.jamsilAvail), time: c.kst || '' };
          state.cityUpdatedAt = (c.kst || '').slice(11, 16) || state.cityUpdatedAt;
          state.lastCityTs = Number(c.ts || 0);
        }
        needCity = false;
      }
      if (needWeather && c.temp != null) {
        const kstTime = (c.kst || '').slice(11, 16);
        const isNewer = state.lastWeatherTs
          ? Number(c.ts || 0) > state.lastWeatherTs
          : (!state.weatherUpdatedAt || ((c.kst || '').slice(0, 10) === kstToday && kstTime > state.weatherUpdatedAt));
        if (isNewer) {
          if (!state.weather) state.weather = { current: {}, hourly: null };
          if (!state.weather.current) state.weather.current = {};
          state.weather.current.temperature_2m = c.temp;
          if (c.precip != null) state.weather.current.precipitation = c.precip;
          state.weatherUpdatedAt = kstTime || state.weatherUpdatedAt;
          state.lastWeatherTs = Number(c.ts || 0);
        }
        needWeather = false;
      }
    }
  } catch {}
}

async function refreshSelfLearningCycle(syncCloud = false, syncEvents = false) {
  try {
    if (syncCloud) {
      await syncCloudBackup();
      hydrateCityFromCloudSnapshot();
    }
    if (syncEvents) {
      const ev = await fetchLiveEvents();
      if (ev && ev.length) state.liveEvents = ev;
    }
    state.selfLearning = runSelfCalibration();
  } catch {}
}

// Initial hydration + self-calibration from local logs immediately, then async remote sync (30m cloud / 6h events / 10m recalibrate)
hydrateCityFromCloudSnapshot();
state.selfLearning = runSelfCalibration();
refreshSelfLearningCycle(true, true);
setInterval(() => refreshSelfLearningCycle(false, false), 10 * 60 * 1000);
setInterval(() => refreshSelfLearningCycle(true, false), 30 * 60 * 1000);
setInterval(() => refreshSelfLearningCycle(true, true), 6 * 3600 * 1000);

function getTrend(windowMin) {
  if (state.history.length < 2) return null;
  const now = state.history[state.history.length - 1];
  const targetTs = now.ts - windowMin * 60 * 1000;
  let past = state.history[0];
  for (const pt of state.history) {
    if (pt.ts <= targetTs) past = pt;
    else break;
  }
  const dtMin = (now.ts - past.ts) / 60000;
  if (dtMin < 5) return null;
  const ratePerHr = Math.round(((now.sum - past.sum) / dtMin) * 60);
  return { deltaCars: now.sum - past.sum, spanMin: Math.round(dtMin), ratePerHr };
}

function getAvgWindow(windowMin) {
  if (!state.history.length) return { avg: state.parkingSum, count: 0 };
  const cutoff = Date.now() - windowMin * 60 * 1000;
  const recent = state.history.filter(pt => pt.ts >= cutoff);
  if (!recent.length) return { avg: state.parkingSum, count: 0 };
  const avg = Math.round(recent.reduce((s, p) => s + p.sum, 0) / recent.length);
  return { avg, count: recent.length };
}

function sendCompressed(req, res, statusCode, headers, payloadBuf) {
  const enc = String(req.headers['accept-encoding'] || '');
  if (enc.includes('gzip') && payloadBuf.length >= 1024) {
    zlib.gzip(payloadBuf, (err, gz) => {
      if (err) {
        res.writeHead(statusCode, Object.assign({}, headers, { 'Content-Length': payloadBuf.length }));
        return res.end(payloadBuf);
      }
      res.writeHead(statusCode, Object.assign({}, headers, { 'Content-Encoding': 'gzip', 'Vary': 'Accept-Encoding', 'Content-Length': gz.length }));
      return res.end(gz);
    });
  } else {
    res.writeHead(statusCode, Object.assign({}, headers, { 'Content-Length': payloadBuf.length }));
    return res.end(payloadBuf);
  }
}

const server = http.createServer((req, res) => {
  const urlPath = (req.url || '/').split('?')[0];
  if (urlPath === '/favicon.ico') { res.writeHead(204); return res.end(); }

  if (urlPath === '/api/health' && req.method === 'GET') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    return res.end(JSON.stringify({
      ok: true,
      uptimeSec: Math.round(process.uptime()),
      parkingSum: state.parkingSum,
      parkingUpdatedAt: state.parkingUpdatedAt,
      cityUpdatedAt: state.cityUpdatedAt,
      weatherUpdatedAt: state.weatherUpdatedAt,
      totalPoints: state.selfLearning?.total24hPoints || 0,
      lastCalibratedAt: state.selfLearning?.lastCalibratedAt || null
    }));
  }

  if (urlPath === '/api/live-bundle' && req.method === 'GET') {
    const activeCutoff = Date.now() - 45 * 60 * 1000;
    state.reports = state.reports.filter(r => r.ts >= activeCutoff);
    const staleMin = state.lastChangedTs ? Math.round((Date.now() - state.lastChangedTs) / 60000) : 0;
    const w15 = getAvgWindow(15);
    const payload = Buffer.from(JSON.stringify({
      parkingSum: state.parkingSum,
      avgParking15m: w15.avg,
      avgSampleCount15m: w15.count,
      parkingUpdatedAt: state.parkingUpdatedAt,
      staleMin,
      outliersFiltered: state.outliersFiltered,
      trend15m: getTrend(15),
      trend30m: getTrend(30),
      trend60m: getTrend(60),
      historyCount: state.history.length,
      gateRoads: state.gateRoads,
      roadOverall: state.roadOverall,
      crowd: state.crowd,
      jamsilLot: state.jamsilLot,
      cityUpdatedAt: state.cityUpdatedAt,
      reports: state.reports.slice(-10),
      selfLearning: state.selfLearning,
      liveEvents: state.liveEvents,
      weather: state.weather,
      weatherUpdatedAt: state.weatherUpdatedAt
    }), 'utf8');
    return sendCompressed(req, res, 200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }, payload);
  }

  if (urlPath === '/api/self-learning' && req.method === 'GET') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    return res.end(JSON.stringify(state.selfLearning || {}));
  }

  if (urlPath === '/api/recalibrate' && req.method === 'POST') {
    refreshSelfLearningCycle(true, true).then(() => {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ ok: true, selfLearning: state.selfLearning }));
    });
    return;
  }

  if (urlPath === '/api/report' && req.method === 'POST') {
    let body = '';
    req.on('data', c => { body += c; if (body.length > 2048) req.destroy(); });
    req.on('end', () => {
      try {
        const j = JSON.parse(body || '{}');
        if (!j.zone || !['full', 'busy', 'ok'].includes(j.status)) { res.writeHead(400); return res.end('Bad report'); }
        const ts = Date.now();
        state.reports.push({ ts, kst: new Date(ts + 9 * 3600 * 1000).toISOString().slice(11, 16), zone: String(j.zone).slice(0, 8), status: j.status });
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ ok: true, count: state.reports.length }));
      } catch { res.writeHead(400); res.end('Invalid JSON'); }
    });
    return;
  }

  const rel = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
  if (rel !== 'index.html') {
    res.writeHead(404);
    return res.end('Not found');
  }
  const full = path.resolve(root, rel);
  if (!fs.existsSync(full)) {
    res.writeHead(404);
    return res.end('Not found');
  }
  const ext = path.extname(full);
  fs.readFile(full, (err, buf) => {
    if (err) { res.writeHead(500); return res.end('Read error'); }
    sendCompressed(req, res, 200, { 'Content-Type': mime[ext] || 'application/octet-stream' }, buf);
  });
});

server.listen(PORT, HOST, () => {
  console.log(`OlPark Flow self-learning server running at http://${HOST}:${PORT}/`);
});
