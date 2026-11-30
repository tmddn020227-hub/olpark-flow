const fs = require('fs');
const path = require('path');
const http = require('http');
const https = require('https');

const root = path.join(__dirname, '..');
const liveParkingPath = path.join(root, 'data', 'raw', 'live_parking_log.jsonl');
const cloudParkingPath = path.join(root, 'data', 'raw', 'cloud_live_log.jsonl');
const bundlePath = path.join(root, 'data', 'processed', 'webapp_bundle.json');
const refinedPath = path.join(root, 'data', 'processed', 'refined_params.json');
const liveEventsPath = path.join(root, 'data', 'processed', 'live_events.json');
const adaptiveOutPath = path.join(root, 'data', 'processed', 'adaptive_model.json');

const CLOUD_MIRROR_URLS = process.env.OLPARK_CLOUD_MIRROR
  ? [process.env.OLPARK_CLOUD_MIRROR]
  : [
      'https://raw.githubusercontent.com/tmddn020227-hub/olpark-flow/main/data/raw/cloud_live_log.jsonl',
      'https://raw.githubusercontent.com/tmddn020227-hub/olpark-flow-collector/main/data/raw/cloud_live_log.jsonl'
    ];

function loadJsonSafe(p) {
  try { return JSON.parse(fs.readFileSync(p, 'utf8')); }
  catch { return null; }
}

function fetchRaw(url, options = {}, body = null) {
  return new Promise(resolve => {
    const lib = url.startsWith('https') ? https : http;
    const req = lib.request(url, {
      method: options.method || 'GET',
      headers: Object.assign({ 'User-Agent': 'OlParkFlowSelfLearn/1.0' }, options.headers || {}),
      timeout: 12000
    }, res => {
      const c = [];
      res.on('data', d => c.push(d));
      res.on('end', () => resolve({ status: res.statusCode, data: Buffer.concat(c).toString('utf8') }));
    });
    req.on('timeout', () => { req.destroy(); resolve({ status: 0, data: '' }); });
    req.on('error', () => resolve({ status: 0, data: '' }));
    if (body) req.write(body);
    req.end();
  });
}

// Optional non-blocking sync of cloud backup logs so overnight/cloud periods merge cleanly into local raw dataset
async function syncCloudBackup() {
  if (process.env.OLPARK_OFFLINE === '1') return { synced: false, reason: 'offline_mode' };
  const merged = new Map();
  if (fs.existsSync(cloudParkingPath)) {
    fs.readFileSync(cloudParkingPath, 'utf8').trim().split(/\r?\n/).forEach(l => {
      if (!l) return;
      try { const j = JSON.parse(l); if (j.kst) merged.set(j.kst.slice(0, 16), j); } catch {}
    });
  }
  let okCount = 0;
  for (const url of CLOUD_MIRROR_URLS) {
    const res = await fetchRaw(url + '?_=' + Date.now());
    if (res.status !== 200 || !res.data.trim()) continue;
    okCount++;
    res.data.trim().split(/\r?\n/).forEach(l => {
      if (!l) return;
      try {
        const j = JSON.parse(l);
        if (!j.kst) return;
        const k = j.kst.slice(0, 16);
        const prev = merged.get(k);
        if (!prev || (!prev.gateRoads && j.gateRoads) || Number(j.ts || 0) >= Number(prev.ts || 0)) {
          merged.set(k, j);
        }
      } catch {}
    });
  }
  if (okCount === 0) return { synced: false, status: 0 };
  try {
    const sorted = [...merged.values()].sort((a, b) => (a.kst || '').localeCompare(b.kst || ''));
    fs.mkdirSync(path.dirname(cloudParkingPath), { recursive: true });
    fs.writeFileSync(cloudParkingPath, sorted.map(x => JSON.stringify(x)).join('\n') + '\n', 'utf8');
    return { synced: true, count: sorted.length };
  } catch (e) {
    return { synced: false, reason: e.message };
  }
}

// Autonomous KSPO official concert calendar fetch (current month + next 2 months)
async function fetchLiveEvents() {
  if (process.env.OLPARK_OFFLINE === '1') return null;
  const nowKst = new Date(Date.now() + 9 * 3600 * 1000);
  const y0 = nowKst.getUTCFullYear();
  const m0 = nowKst.getUTCMonth(); // 0-indexed
  const yms = [];
  for (let offset = 0; offset < 3; offset++) {
    const d = new Date(Date.UTC(y0, m0 + offset, 1));
    yms.push(`${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, '0')}`);
  }
  const evMap = new Map();
  for (const ym of yms) {
    const res = await fetchRaw('https://www.ksponco.or.kr/olympicpark/eventInfo/eventInfoListAjax.es', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json;charset=UTF-8',
        'X-Requested-With': 'XMLHttpRequest',
        'Referer': 'https://www.ksponco.or.kr/olympicpark/eventInfo/eventInfoList?mid=a20301010100'
      }
    }, JSON.stringify({ nowYM: ym, plcCd: '' }));
    if (res.status !== 200) continue;
    try {
      const json = JSON.parse(res.data);
      const list = [...(json[0] || []), ...(json[1] || [])];
      for (const item of list) {
        if (item && item.evtSeq && !evMap.has(item.evtSeq)) evMap.set(item.evtSeq, item);
      }
    } catch {}
  }
  if (evMap.size === 0) return null;
  const today = nowKst.toISOString().slice(0, 10);
  const events = [...evMap.values()]
    .filter(e => e.endDt >= today && /체조|KSPO|핸드볼|올림픽홀|아트홀|88잔디|소마/i.test(e.plc || ''))
    .sort((a, b) => (a.beginDt || '').localeCompare(b.beginDt || ''));
  try {
    fs.mkdirSync(path.dirname(liveEventsPath), { recursive: true });
    fs.writeFileSync(liveEventsPath, JSON.stringify({ updatedAt: new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 19), events }, null, 2), 'utf8');
  } catch {}
  return events;
}

function classifyArtistGenre(ev) {
  const title = (ev.title || '');
  const plc = (ev.plc || '');
  if (plc.includes('KSPO')) {
    if (/조용필|이승철|다비치|박진영|성시경|임영웅|나훈아|심수봉|이문세|김동률|박효신|SG/.test(title)) return 'broadMega';
    return 'idolMega';
  }
  return 'midsmall';
}

function interp15m(arr, keyVal, targetVal, fields) {
  if (!arr || !arr.length) return null;
  if (targetVal <= arr[0][keyVal]) return { ...arr[0] };
  if (targetVal >= arr[arr.length - 1][keyVal]) return { ...arr[arr.length - 1] };
  for (let i = 0; i < arr.length - 1; i++) {
    const a = arr[i], b = arr[i + 1];
    if (targetVal >= a[keyVal] && targetVal <= b[keyVal]) {
      const t = (b[keyVal] === a[keyVal]) ? 0 : (targetVal - a[keyVal]) / (b[keyVal] - a[keyVal]);
      const out = {};
      for (const f of fields) out[f] = (a[f] != null && b[f] != null) ? (a[f] + (b[f] - a[f]) * t) : (a[f] ?? b[f]);
      return out;
    }
  }
  return { ...arr[0] };
}

function computeBaselineOcc(bundle, refined, regime, isWeekend, monthNum, arrMin, showHour, extraOverlapCount) {
  const dp = interp15m(bundle.dayProfiles15m, 'min', arrMin, ['wkd_occ', 'idol_occ', 'broad_occ', 'mid_occ']);
  const relMin = showHour != null ? (arrMin - showHour * 60) : null;
  const es = (relMin !== null && relMin >= -360 && relMin <= 240)
    ? interp15m(bundle.eventStudy15m, 'relMin', relMin, ['idol_occ', 'broad_occ', 'mid_occ'])
    : null;
  const baseWkd = dp ? dp.wkd_occ : 550;
  const mRelJuly = (refined.monthVsJuly && refined.monthVsJuly[monthNum]) ? refined.monthVsJuly[monthNum] : 1.0;
  let occ = baseWkd;

  if (regime === 'broadMega') {
    const rawConcert = (es && es.broad_occ != null) ? es.broad_occ : (dp ? dp.broad_occ : 1100);
    occ = baseWkd * (1 + (mRelJuly - 1) * 0.35) + Math.max(0, rawConcert - baseWkd);
  } else if (regime === 'idolMega') {
    const rawConcert = (es && es.idol_occ != null) ? es.idol_occ : (dp ? dp.idol_occ : 750);
    occ = baseWkd * (1 + (mRelJuly - 1) * 0.35) + Math.max(0, rawConcert - baseWkd);
  } else if (regime === 'midsmall') {
    const rawConcert = (es && es.mid_occ != null) ? es.mid_occ : (dp ? dp.mid_occ : 600);
    occ = baseWkd * (1 + (mRelJuly - 1) * 0.45) + Math.max(0, rawConcert - baseWkd);
  } else {
    let wkdShape = 1.0;
    if (isWeekend && refined.wkdShapeRatio2025) {
      const hrF = Math.min(22, Math.max(8, arrMin / 60));
      const h0 = Math.floor(hrF), h1 = Math.min(22, h0 + 1), fw = hrF - h0;
      const r0 = refined.wkdShapeRatio2025[h0] ?? 1.0, r1 = refined.wkdShapeRatio2025[h1] ?? r0;
      wkdShape = r0 * (1 - fw) + r1 * fw;
    }
    occ = baseWkd * (isWeekend ? 1.28 * wkdShape : 1.0) * (1 + (mRelJuly - 1) * 0.50);
  }

  if (extraOverlapCount > 0 && regime !== 'none') {
    const prox = relMin !== null ? Math.max(0.2, 1 - Math.abs(relMin) / 300) : ((arrMin >= 720 && arrMin <= 1200) ? 0.8 : 0.3);
    occ += Math.min(240, extraOverlapCount * 95) * prox;
  }
  return Math.min(2180, Math.max(40, occ));
}

function readMergedLogs() {
  const byMin = new Map();
  for (const fp of [cloudParkingPath, liveParkingPath]) {
    if (!fs.existsSync(fp)) continue;
    const lines = fs.readFileSync(fp, 'utf8').trim().split(/\r?\n/);
    for (const l of lines) {
      if (!l) continue;
      try {
        const j = JSON.parse(l);
        const sum = j.sum ?? j.parkingSum;
        if (sum == null || !Number.isFinite(Number(sum))) continue;
        const val = Number(sum);
        if (val < 0 || val > 4000) continue;
        const kst = j.kst || new Date(Number(j.ts) + 9 * 3600 * 1000).toISOString().slice(0, 19);
        const minKey = kst.slice(0, 16); // YYYY-MM-DDTHH:MM
        byMin.set(minKey, { ts: Number(j.ts), kst, rawSum: val });
      } catch {}
    }
  }
  return [...byMin.values()].sort((a, b) => a.kst.localeCompare(b.kst));
}

function getDateRegime(dateStr, dow, events) {
  const sameDay = events.filter(e => e.beginDt <= dateStr && e.endDt >= dateStr);
  if (sameDay.length === 0) return { regime: 'none', showHour: null, extraOverlap: 0 };
  const rank = { midsmall: 1, idolMega: 2, broadMega: 3 };
  let top = 'midsmall', showHour = 18;
  for (const e of sameDay) {
    const t = classifyArtistGenre(e);
    if (rank[t] > rank[top]) {
      top = t;
      const hm = (e.tm || '').match(/(\d{1,2})\s*(?:시|:\d{2}|PM)/i);
      if (hm) {
        let h = Number(hm[1]);
        if (/오후|PM/i.test(e.tm) && h < 12) h += 12;
        showHour = (dow === 0 && h >= 18) ? h - 1 : Math.min(20, Math.max(11, h));
      }
    }
  }
  return { regime: top, showHour, extraOverlap: Math.max(0, sameDay.length - 1) };
}

// Recomputes Empirical Bayes Shrinkage residuals + Walk-Forward validation from accumulated raw logs
function runSelfCalibration(shrinkK = 6) {
  const bundle = loadJsonSafe(bundlePath);
  const refined = loadJsonSafe(refinedPath) || {};
  if (!bundle) return null;
  const liveEv = loadJsonSafe(liveEventsPath);
  const evMap = new Map();
  [...(bundle.upcomingEvents || []), ...(liveEv?.events || [])].forEach(e => {
    if (e && e.title) evMap.set(`${e.beginDt}_${e.plc}_${e.title}`, e);
  });
  const events = [...evMap.values()];

  const logs = readMergedLogs();

  // Detect persistent overnight/unexited counter baseline (00:00~04:59 KST when park gates are closed)
  const nightVals = logs
    .filter(pt => { const h = Number(pt.kst.slice(11, 13)); return h >= 0 && h <= 4; })
    .map(pt => pt.rawSum)
    .sort((a, b) => a - b);
  const overnightBaseline = nightVals.length >= 3 ? Math.round(nightVals[Math.floor(nightVals.length / 2)]) : 0;

  const cellMap = new Map(); // date_regime_wkd_slot15 -> aggregated day-slot cell
  const datesSet = new Set();

  for (const pt of logs) {
    const netDailyOcc = Math.min(2200, Math.max(0, pt.rawSum - overnightBaseline));
    const dateStr = pt.kst.slice(0, 10);
    datesSet.add(dateStr);
    const hh = Number(pt.kst.slice(11, 13));
    const mm = Number(pt.kst.slice(14, 16));
    const totalMin = hh * 60 + mm;
    if (totalMin < 473 || totalMin > 1357) continue; // Outside 08:00..22:30 profile range
    const slot15 = Math.min(1350, Math.max(480, Math.round(totalMin / 15) * 15));
    const dow = new Date(dateStr + 'T12:00:00+09:00').getUTCDay();
    const isWeekend = (dow === 0 || dow === 6) ? 1 : 0;
    const monthNum = Number(dateStr.slice(5, 7));
    const { regime, showHour, extraOverlap } = getDateRegime(dateStr, dow, events);
    const basePred = computeBaselineOcc(bundle, refined, regime, isWeekend, monthNum, slot15, showHour, extraOverlap);
    const key = `${dateStr}|${regime}|${isWeekend}|${slot15}`;
    if (!cellMap.has(key)) {
      cellMap.set(key, { dateStr, regime, isWeekend, slot15, basePred, sumVals: 0, count: 0 });
    }
    const cell = cellMap.get(key);
    cell.sumVals += netDailyOcc;
    cell.count += 1;
  }

  const cells = [...cellMap.values()].map(c => {
    const obsAvg = c.sumVals / c.count;
    return { ...c, obsAvg, residual: obsAvg - c.basePred };
  }).sort((a, b) => a.dateStr.localeCompare(b.dateStr) || a.slot15 - b.slot15);

  // Build Empirical Bayes shrinkage offsets per (regime, isWeekend, slot15)
  const bucketMap = new Map();
  for (const c of cells) {
    const bKey = `${c.regime}_${c.isWeekend}_${c.slot15}`;
    if (!bucketMap.has(bKey)) bucketMap.set(bKey, { regime: c.regime, isWeekend: c.isWeekend, slot15: c.slot15, residuals: [], obsList: [], baseList: [] });
    const b = bucketMap.get(bKey);
    b.residuals.push(c.residual);
    b.obsList.push(c.obsAvg);
    b.baseList.push(c.basePred);
  }

  const rawOffsets = {};
  for (const [bKey, b] of bucketMap.entries()) {
    const nDays = b.residuals.length;
    const meanRes = b.residuals.reduce((s, v) => s + v, 0) / nDays;
    const shrunken = (nDays / (nDays + shrinkK)) * meanRes;
    rawOffsets[bKey] = { offset: shrunken, nDays, meanRes, baseAvg: Math.round(b.baseList[0]), obsAvg: Math.round(b.obsList.reduce((s, v) => s + v, 0) / nDays) };
  }

  // Smooth neighboring 15-min slots [0.25, 0.50, 0.25] within matching (regime, isWeekend)
  const slotOffsets = {};
  for (const [bKey, info] of Object.entries(rawOffsets)) {
    const [reg, wkdStr, slotStr] = bKey.split('_');
    const slot = Number(slotStr);
    const prev = rawOffsets[`${reg}_${wkdStr}_${slot - 15}`];
    const next = rawOffsets[`${reg}_${wkdStr}_${slot + 15}`];
    let wSum = 0.50 * info.offset, wDen = 0.50;
    if (prev) { wSum += 0.25 * prev.offset; wDen += 0.25; }
    if (next) { wSum += 0.25 * next.offset; wDen += 0.25; }
    const smoothed = Math.max(-550, Math.min(650, Math.round(wSum / wDen)));
    slotOffsets[bKey] = {
      offset: smoothed,
      nDays: info.nDays,
      baseAvg: info.baseAvg,
      obsAvg: info.obsAvg
    };
  }

  // Evaluate honest residual MAE (raw unaligned vs overnight-aligned baseline vs self-calibrated) + Walk-Forward
  let inErrRawBase = 0, inErrBase = 0, inErrCal = 0;
  for (const c of cells) {
    const bKey = `${c.regime}_${c.isWeekend}_${c.slot15}`;
    const off = slotOffsets[bKey]?.offset || 0;
    inErrRawBase += Math.abs((c.obsAvg + overnightBaseline) - c.basePred);
    inErrBase += Math.abs(c.obsAvg - c.basePred);
    inErrCal += Math.abs(c.obsAvg - Math.min(2180, Math.max(40, c.basePred + off)));
  }

  const pastBuckets = new Map();
  let wfCount = 0, wfErrBase = 0, wfErrCal = 0;
  let prevDate = null, dayBuffer = [];
  const flushDay = buf => {
    for (const c of buf) {
      const bKey = `${c.regime}_${c.isWeekend}_${c.slot15}`;
      if (!pastBuckets.has(bKey)) pastBuckets.set(bKey, []);
      pastBuckets.get(bKey).push(c.residual);
    }
  };
  for (const c of cells) {
    if (prevDate !== null && c.dateStr !== prevDate) {
      flushDay(dayBuffer);
      dayBuffer = [];
    }
    const bKey = `${c.regime}_${c.isWeekend}_${c.slot15}`;
    const hist = pastBuckets.get(bKey);
    if (hist && hist.length >= 1) {
      const nPast = hist.length;
      const pastMean = hist.reduce((s, v) => s + v, 0) / nPast;
      const predOff = Math.max(-550, Math.min(650, (nPast / (nPast + shrinkK)) * pastMean));
      wfCount++;
      wfErrBase += Math.abs(c.obsAvg - c.basePred);
      wfErrCal += Math.abs(c.obsAvg - Math.min(2180, Math.max(40, c.basePred + predOff)));
    }
    dayBuffer.push(c);
    prevDate = c.dateStr;
  }

  const out = {
    lastCalibratedAt: new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 19),
    shrinkK,
    overnightBaseline,
    nightSampleCount: nightVals.length,
    total24hPoints: logs.length,
    activeDaySlotCells: cells.length,
    distinctDates: datesSet.size,
    dateList: [...datesSet].sort(),
    firstKst: logs[0]?.kst || null,
    lastKst: logs[logs.length - 1]?.kst || null,
    learnedBucketCount: Object.keys(slotOffsets).length,
    inSampleRawUnalignedMae: cells.length ? +(inErrRawBase / cells.length).toFixed(1) : null,
    inSampleBaseMae: cells.length ? +(inErrBase / cells.length).toFixed(1) : null,
    inSampleCalibratedMae: cells.length ? +(inErrCal / cells.length).toFixed(1) : null,
    walkForwardCells: wfCount,
    walkForwardBaseMae: wfCount ? +(wfErrBase / wfCount).toFixed(1) : null,
    walkForwardCalibratedMae: wfCount ? +(wfErrCal / wfCount).toFixed(1) : null,
    slotOffsets
  };

  try {
    fs.mkdirSync(path.dirname(adaptiveOutPath), { recursive: true });
    fs.writeFileSync(adaptiveOutPath, JSON.stringify(out, null, 2), 'utf8');
  } catch {}
  return out;
}

module.exports = { syncCloudBackup, fetchLiveEvents, runSelfCalibration };

if (require.main === module) {
  (async () => {
    const sync = await syncCloudBackup();
    const ev = await fetchLiveEvents();
    const res = runSelfCalibration();
    console.log('Cloud sync:', sync, '| Live events:', ev ? ev.length : 0);
    console.log('Self-calibration summary:', JSON.stringify({ ...res, slotOffsets: `[${Object.keys(res?.slotOffsets || {}).length} buckets]` }, null, 2));
  })();
}
