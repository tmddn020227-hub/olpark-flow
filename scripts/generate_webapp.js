const fs = require('fs');
const path = require('path');

const procDir = path.join(__dirname, '..', 'data', 'processed');
const bundle = JSON.parse(fs.readFileSync(path.join(procDir, 'webapp_bundle.json'), 'utf8'));
const refinedParams = JSON.parse(fs.readFileSync(path.join(procDir, 'refined_params.json'), 'utf8'));

const html = `<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>OlPark Flow | 공연 전후 주차·회차·귀가 분산 AI</title>
<style>
  :root {
    --bg-page: #F5F7FA;       /* 전체 배경: 눈이 편한 연회색 */
    --bg-card: #FFFFFF;       /* 카드 배경: 순백색 */
    --text-main: #191F28;     /* 제목·강조 */
    --text-sub: #4E5968;      /* 일반 설명 */
    --text-muted: #8B95A1;    /* 보조·갱신시각 */
    --radius-card: 20px;      /* 둥글고 친근한 모서리 */
    --shadow-card: 0 2px 12px rgba(0, 0, 0, 0.05);

    /* 상태별 신호등 배지 (연한 배경 + 진한 글자) */
    --danger-bg: #FFF0F0;  --danger-text: #E11D48;
    --warn-bg:   #FFF7ED;  --warn-text:   #EA580C;
    --safe-bg:   #ECFDF5;  --safe-text:   #059669;

    /* CTA 버튼 */
    --btn-naver: #03C75A;     /* 네이버지도 길안내 직결 버튼 */
    --btn-primary: #2563EB;   /* 일반 강조 버튼 */

    /* 호환 토큰 매핑 */
    --bg: var(--bg-page);
    --panel: var(--bg-card);
    --panel-2: #F9FAFB;
    --border: #E5E8EB;
    --text: var(--text-main);
    --muted: var(--text-sub);
    --accent: var(--btn-primary);
    --accent-2: var(--btn-primary);
    --good: var(--safe-text);
    --warn: var(--warn-text);
    --danger: var(--danger-text);
    --font: "Pretendard", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Noto Sans KR", sans-serif;
  }
  * { box-sizing: border-box; }
  html, body { overflow-x: hidden; }
  body {
    margin: 0;
    background: var(--bg-page);
    color: var(--text-main);
    font-family: var(--font);
    line-height: 1.55;
    -webkit-font-smoothing: antialiased;
  }
  .container { max-width: 1200px; margin: 0 auto; padding: 20px 18px 64px; }

  /* Topbar & Mode Switcher */
  header {
    display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 14px;
    padding-bottom: 16px; border-bottom: 1px solid var(--border);
  }
  .brand h1 { margin: 0; font-size: 1.54rem; font-weight: 800; letter-spacing: -0.025em; color: var(--text-main); }
  .brand h1 span { color: var(--btn-primary); }
  .brand p { margin: 4px 0 0; color: var(--text-sub); font-size: 0.84rem; font-weight: 500; }

  .mode-switch {
    display: inline-flex; background: #EAECEF; border: 1px solid var(--border); border-radius: 14px; padding: 4px; gap: 4px;
  }
  .mode-btn {
    border: none; background: transparent; color: var(--text-sub); padding: 9px 16px; border-radius: 10px;
    font-weight: 700; font-size: 0.86rem; cursor: pointer; font-family: inherit; transition: 0.16s; min-height: 38px;
  }
  .mode-btn.active { background: var(--bg-card); color: var(--text-main); box-shadow: var(--shadow-card); }
  .mode-btn:hover:not(.active) { color: var(--text-main); }

  .live-strip {
    display: flex; flex-wrap: wrap; gap: 8px; margin: 14px 0 16px;
  }
  .live-pill {
    display: inline-flex; align-items: center; gap: 7px; padding: 7px 14px; border-radius: 999px;
    background: var(--bg-card); border: 1px solid var(--border); box-shadow: var(--shadow-card);
    font-size: 0.78rem; color: var(--text-sub); font-weight: 600;
    max-width: 100%; white-space: normal; word-break: keep-all; line-height: 1.38;
  }
  .live-pill.weather {
    background: var(--safe-bg); border-color: #A7F3D0; color: var(--safe-text);
  }
  .dot { width: 8px; height: 8px; border-radius: 50%; background: var(--btn-naver); animation: pulse 2s infinite; flex-shrink: 0; }
  @keyframes pulse { 0%,100% { opacity: 1; } 50% { opacity: 0.35; } }

  .mode-pane { display: none; }
  .mode-pane.active { display: block; }

  /* Visitor Quick Selector */
  .quick-bar {
    background: var(--bg-card); border: 1px solid var(--border); border-radius: var(--radius-card);
    padding: 18px 20px; margin-bottom: 16px;
    display: grid; grid-template-columns: 1.45fr 1.15fr 0.9fr; gap: 14px; align-items: end;
    box-shadow: var(--shadow-card);
  }
  .quick-select-pair { display: grid; grid-template-columns: 1.4fr 1fr; gap: 6px; }
  .field label { display: block; font-size: 0.78rem; color: var(--text-sub); margin-bottom: 6px; font-weight: 700; }
  select, input[type="date"], input[type="text"], input[type="range"] {
    width: 100%; background: var(--panel-2); color: var(--text-main); border: 1px solid var(--border);
    border-radius: 11px; padding: 9px 11px; font-size: 0.87rem; font-family: inherit; min-height: 40px; font-weight: 500;
  }
  input[type="range"] { padding: 4px 0; cursor: pointer; min-height: 28px; accent-color: var(--btn-primary); background: transparent; border: none; }

  .chip-row { display: flex; flex-wrap: wrap; gap: 6px; }
  .chip {
    flex: 1; min-width: 64px; text-align: center; padding: 7px 6px; border-radius: 10px;
    background: var(--panel-2); border: 1px solid var(--border); color: var(--text-sub);
    cursor: pointer; font-size: 0.79rem; font-weight: 600; min-height: 36px; display: inline-flex; align-items: center; justify-content: center; transition: 0.14s; user-select: none;
  }
  .chip:hover { border-color: #CBD5E1; color: var(--text-main); }
  .chip.active { background: var(--btn-primary); border-color: var(--btn-primary); color: #FFFFFF; font-weight: 700; box-shadow: 0 2px 6px rgba(37,99,235,0.22); }

  /* Hero Action Card */
  .hero-card {
    border-radius: var(--radius-card); padding: 24px; margin-bottom: 18px;
    background: var(--bg-card); border: 1px solid var(--border); border-top: 5px solid var(--btn-primary);
    box-shadow: var(--shadow-card);
  }
  .hero-card.danger { border-top-color: var(--danger-text); background: linear-gradient(180deg, var(--danger-bg) 0%, var(--bg-card) 112px); }
  .hero-card.warn { border-top-color: var(--warn-text); background: linear-gradient(180deg, var(--warn-bg) 0%, var(--bg-card) 112px); }
  .hero-card.good { border-top-color: var(--safe-text); background: linear-gradient(180deg, var(--safe-bg) 0%, var(--bg-card) 112px); }

  .hero-top { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: flex-start; gap: 16px; }
  .hero-badge {
    display: inline-block; padding: 5px 12px; border-radius: 999px; font-size: 0.77rem; font-weight: 800;
    background: var(--panel-2); color: var(--text-main); border: 1px solid var(--border); margin-bottom: 8px;
  }
  .hero-card.danger .hero-badge { background: var(--danger-bg); color: var(--danger-text); border-color: #FECDD3; }
  .hero-card.warn .hero-badge { background: var(--warn-bg); color: var(--warn-text); border-color: #FED7AA; }
  .hero-card.good .hero-badge { background: var(--safe-bg); color: var(--safe-text); border-color: #A7F3D0; }

  .hero-title { font-size: 1.48rem; font-weight: 800; color: var(--text-main); margin: 0; line-height: 1.3; letter-spacing: -0.02em; }
  .hero-desc { margin: 8px 0 0; color: var(--text-sub); font-size: 0.92rem; line-height: 1.55; max-width: 720px; font-weight: 500; }

  .weather-box {
    background: var(--bg-card); border: 1px solid var(--border); border-radius: 14px;
    padding: 12px 15px; min-width: 224px; font-size: 0.82rem; color: var(--text-sub);
  }
  .weather-box strong { color: var(--text-main); font-size: 0.88rem; }
  .stat-pill { background: var(--panel-2); border: 1px solid var(--border); border-radius: 12px; padding: 10px 12px; display: flex; flex-direction: column; gap: 3px; }
  .stat-pill span { font-size: 0.74rem; color: var(--text-muted); font-weight: 600; }
  .stat-pill strong { font-size: 1.02rem; color: var(--text-main); }

  .feel-grid {
    display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 11px; margin-top: 18px;
  }
  .feel-item {
    background: var(--panel-2); border: 1px solid var(--border); border-radius: 14px; padding: 14px 15px;
    border-top: 3px solid #D1D6DB;
  }
  .feel-item.is-live { border-top-color: var(--safe-text); background: var(--safe-bg); border-color: #A7F3D0; }
  .feel-item .f-lbl { font-size: 0.76rem; color: var(--text-sub); font-weight: 700; display: flex; align-items: center; gap: 5px; }
  .feel-item .f-val { font-size: 1.36rem; font-weight: 800; color: var(--text-main); margin-top: 5px; letter-spacing: -0.02em; }
  .feel-item .f-sub { font-size: 0.76rem; color: var(--text-muted); margin-top: 4px; line-height: 1.4; font-weight: 500; }

  .rec-banner {
    display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 10px;
    padding: 14px 16px; border-radius: 14px;
    background: var(--safe-bg); border: 1px solid #A7F3D0; color: #064E3B;
  }
  .rec-banner.transit {
    background: var(--warn-bg); border-color: #FED7AA; color: #9A3412;
  }
  .avail-wrap { display: inline-flex; flex-direction: column; align-items: flex-end; gap: 4px; min-width: 118px; }
  .avail-bar {
    width: 100%; height: 7px; border-radius: 999px; background: var(--border); overflow: hidden;
  }
  .avail-bar.lg { height: 9px; min-width: 132px; }
  .avail-fill { height: 100%; border-radius: 999px; transition: width 0.25s ease; }
  .btn-mini {
    background: var(--bg-card); color: var(--btn-primary); border: 1px solid #BFDBFE;
    border-radius: 9px; padding: 6px 11px; font-size: 0.77rem; font-weight: 700; cursor: pointer; font-family: inherit;
    text-decoration: none; display: inline-flex; align-items: center; gap: 4px; transition: 0.14s;
  }
  .btn-mini:hover { background: #EFF6FF; }
  .btn-mini.rec, .btn-naver {
    background: var(--btn-naver); color: #FFFFFF; border: 1px solid var(--btn-naver);
    border-radius: 10px; padding: 7px 13px; font-size: 0.8rem; font-weight: 700; cursor: pointer; font-family: inherit;
    text-decoration: none; display: inline-flex; align-items: center; gap: 5px; transition: 0.14s;
  }
  .btn-mini.rec:hover, .btn-naver:hover { background: #02B350; border-color: #02B350; }

  /* Two-column layout */
  .grid-2-eq { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-bottom: 16px; }
  .grid-sidebar { display: grid; grid-template-columns: 350px 1fr; gap: 16px; align-items: start; }
  @media (max-width: 920px) {
    .grid-2-eq, .grid-sidebar { grid-template-columns: 1fr; }
  }

  .card {
    background: var(--bg-card); border: 1px solid var(--border); border-radius: var(--radius-card); padding: 20px 22px;
    box-shadow: var(--shadow-card);
  }
  .card h2 {
    margin: 0 0 14px; font-size: 1.06rem; font-weight: 800; color: var(--text-main); display: flex; align-items: center; gap: 8px;
    padding-bottom: 10px; border-bottom: 1px solid var(--border);
  }
  .card h3 { margin: 16px 0 8px; font-size: 0.91rem; font-weight: 700; color: var(--btn-primary); }
  .table-scroll { width: 100%; overflow-x: auto; -webkit-overflow-scrolling: touch; }

  /* Timeline */
  .timeline { list-style: none; margin: 0; padding: 0; }
  .timeline li {
    position: relative; padding: 0 0 15px 22px; border-left: 2px solid var(--border); margin-left: 8px;
  }
  .timeline li:last-child { border-left-color: transparent; padding-bottom: 0; }
  .timeline li::before {
    content: ""; position: absolute; left: -6px; top: 4px; width: 10px; height: 10px;
    border-radius: 50%; background: var(--btn-primary); border: 2px solid #fff;
  }
  .timeline li.warn::before { background: var(--warn-text); }
  .timeline li.danger::before { background: var(--danger-text); }
  .tl-time { font-size: 0.78rem; font-weight: 800; color: var(--btn-primary); }
  .timeline li.danger .tl-time { color: var(--danger-text); }
  .timeline li.warn .tl-time { color: var(--warn-text); }
  .tl-title { font-size: 0.92rem; font-weight: 700; color: var(--text-main); }
  .tl-desc { font-size: 0.82rem; color: var(--text-sub); margin-top: 2px; }

  /* Plan B cards & Subway cards */
  .alt-list { display: grid; gap: 9px; }
  .alt-item {
    background: var(--panel-2); border: 1px solid var(--border); border-radius: 13px; padding: 12px 14px;
    display: flex; justify-content: space-between; align-items: center; gap: 10px;
  }
  .alt-item strong { display: block; font-size: 0.88rem; color: var(--text-main); }
  .alt-item small { color: var(--text-sub); font-size: 0.78rem; }
  .alt-tag {
    font-size: 0.76rem; font-weight: 700; padding: 5px 10px; border-radius: 9px; white-space: nowrap;
    background: #EFF6FF; color: var(--btn-primary); border: 1px solid #BFDBFE;
  }
  a.alt-tag {
    background: var(--safe-bg); color: var(--safe-text); border-color: #A7F3D0;
  }
  a.alt-tag:hover { background: var(--btn-naver); color: #FFFFFF; border-color: var(--btn-naver); }

  /* Map & Zone clicks */
  .map-box { background: var(--panel-2); border: 1px solid var(--border); border-radius: 14px; padding: 10px; }
  .zone-node { cursor: pointer; }
  .zone-node:hover { opacity: 0.86; }
  svg { display: block; max-width: 100%; height: auto; }

  /* FAQ section */
  .faq-list { display: grid; gap: 8px; max-height: 360px; overflow-y: auto; padding-right: 4px; }
  .faq-item {
    background: var(--panel-2); border: 1px solid var(--border); border-radius: 12px; padding: 11px 13px;
  }
  .faq-q { font-weight: 700; font-size: 0.87rem; color: var(--text-main); cursor: pointer; }
  .faq-a { font-size: 0.81rem; color: var(--text-sub); margin-top: 5px; line-height: 1.5; }

  /* Analytics Tabs inside Mode 2 */
  .sub-tabs { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 14px; }
  .sub-tab-btn {
    background: var(--bg-card); color: var(--text-sub); border: 1px solid var(--border);
    padding: 8px 14px; border-radius: 10px; cursor: pointer; font-weight: 600; font-size: 0.85rem;
  }
  .sub-tab-btn.active { background: #EFF6FF; border-color: var(--btn-primary); color: var(--btn-primary); font-weight: 700; }
  .sub-pane { display: none; }
  .sub-pane.active { display: block; }

  table { width: 100%; border-collapse: collapse; font-size: 0.83rem; margin-top: 8px; }
  th, td { padding: 9px 10px; border-bottom: 1px solid var(--border); text-align: left; }
  th { color: var(--text-sub); font-weight: 700; background: var(--panel-2); border-top: 1px solid var(--border); }
  td.num, th.num { text-align: right; font-variant-numeric: tabular-nums; }
  .badge { display: inline-block; padding: 3px 9px; border-radius: 999px; font-size: 0.72rem; font-weight: 700; }
  .b-good { background: var(--safe-bg); color: var(--safe-text); border: 1px solid #A7F3D0; }
  .b-warn { background: var(--warn-bg); color: var(--warn-text); border: 1px solid #FED7AA; }
  .b-danger { background: var(--danger-bg); color: var(--danger-text); border: 1px solid #FECDD3; }

  .bar-track { height: 9px; background: var(--border); border-radius: 999px; overflow: hidden; }
  .bar-fill { height: 100%; border-radius: 999px; transition: width 0.25s; }
  .btn-action {
    background: var(--btn-primary); color: #FFFFFF; border: none; border-radius: 10px;
    padding: 9px 15px; font-weight: 700; font-size: 0.83rem; cursor: pointer; transition: 0.14s;
  }
  .btn-action:hover { background: #1D4ED8; }
  .note-box {
    background: var(--panel-2); border: 1px dashed #CBD5E1; border-radius: 12px;
    padding: 12px 14px; font-size: 0.81rem; color: var(--text-sub); margin-top: 12px;
  }
  .alert {
    border-radius: 12px; padding: 12px 14px; margin: 10px 0; font-size: 0.84rem; color: var(--text-main);
    background: #EFF6FF; border-left: 4px solid var(--btn-primary);
  }
  .flow-phase-switch {
    display: flex; gap: 8px; margin-bottom: 14px; background: var(--bg-card); padding: 6px;
    border-radius: 14px; border: 1px solid var(--border); box-shadow: var(--shadow-card);
  }
  .phase-btn {
    flex: 1; border: 1px solid transparent; background: transparent; color: var(--text-sub);
    padding: 9px 14px; border-radius: 10px; font-weight: 700; font-size: 0.86rem; cursor: pointer; transition: 0.18s;
  }
  .phase-btn.active {
    background: #EFF6FF; color: var(--btn-primary); border-color: #93C5FD;
  }
  .split-bar {
    display: flex; height: 10px; border-radius: 999px; overflow: hidden; background: #e2e8f0; margin-top: 6px; gap: 2px;
  }
  .split-seg { height: 100%; transition: width 0.25s; }
  .dispatch-grid {
    display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 12px; margin-top: 12px;
  }
  .dispatch-box {
    background: var(--panel-2); border: 1px solid var(--border); border-radius: 11px; padding: 12px;
    display: flex; flex-direction: column; justify-content: space-between; gap: 8px;
  }
  .dispatch-pre {
    background: #ffffff; border: 1px solid #cbd5e1; border-radius: 8px; padding: 9px 10px;
    font-size: 0.79rem; line-height: 1.5; color: #0f172a; white-space: pre-wrap; margin: 0; font-family: inherit;
  }
  footer { margin-top: 28px; padding-top: 14px; border-top: 1px solid #cbd5e1; color: var(--muted); font-size: 0.78rem; }

  /* Responsive Mobile Optimization */
  @media (max-width: 960px) {
    .quick-bar { grid-template-columns: 1fr !important; }
    .feel-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  }
  @media (max-width: 640px) {
    .container { padding: 14px 12px 48px; }
    header { gap: 10px; }
    .brand h1 { font-size: 1.26rem; }
    .mode-switch { width: 100%; display: grid; grid-template-columns: 1fr 1fr; }
    .mode-btn { padding: 9px 8px; font-size: 0.79rem; }
    .live-pill { font-size: 0.73rem; padding: 5px 10px; }
    .quick-select-pair { grid-template-columns: 1fr; }
    .hero-card { padding: 16px; }
    .hero-title { font-size: 1.18rem; }
    .hero-desc { font-size: 0.84rem; }
    .weather-box { width: 100%; min-width: 0; }
    .feel-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
    .feel-item { padding: 11px; }
    .feel-item .f-val { font-size: 1.1rem; }
    .feel-item .f-sub { font-size: 0.71rem; }
    .rec-banner { padding: 11px 12px; }
    .card { padding: 15px; border-radius: 14px; }
    th, td { padding: 7px 6px; font-size: 0.76rem; }
    .avail-wrap { min-width: 96px; }
    .avail-bar.lg { min-width: 96px; }
    .sub-tabs { gap: 6px; }
    .sub-tab-btn { flex: 1 1 auto; text-align: center; padding: 8px 10px; font-size: 0.78rem; }
  }

  /* Print / PDF Export Theme */
  @media print {
    body { background: #fff !important; color: #0f172a !important; }
    .container { max-width: 100%; padding: 0; }
    .mode-switch, .live-strip, .sub-tabs, .flow-phase-switch, #btnRecalibrate, #btnPrintReport, #btnExportCsv, #zoneReportBox, .btn-mini, .btn-copy { display: none !important; }
    .card, .hero-card, .note-box, .alert, .stat-pill {
      box-shadow: none !important; break-inside: avoid;
    }
  }
</style>
</head>
<body>
<div class="container">
  <header>
    <div class="brand">
      <h1><span>OlPark Flow</span> · 공연 전후 주차·회차·귀가 분산 AI</h1>
      <p>입차·회차·귀가 전주기 분산 · 쏠림 방지 가중 라우팅 · API 1,087대 품질감사 · 24h 자가학습</p>
    </div>
    <div class="mode-switch">
      <button class="mode-btn active" data-mode="visitor">🚗 3초 방문 가이드</button>
      <button class="mode-btn" data-mode="analytics">📊 운영 분산 · 자가학습 리포트</button>
    </div>
  </header>

  <div class="live-strip">
    <div class="live-pill" id="livePill" style="cursor:pointer;" title="클릭하면 실시간 주차대수를 다시 불러옵니다"><span class="dot"></span><span id="liveText">실시간 주차 API 조회 중...</span></div>
    <div class="live-pill weather"><span id="weatherLiveText">송파구 기상 예보 연동 중...</span></div>
    <div class="live-pill" id="cityLivePill" style="border-color:#c7d2fe; color:#4338ca;"><span id="cityLiveText">📡 서울 실시간 도로·인구·인근주차 조회 중...</span></div>
  </div>

  <!-- ================= MODE 1: VISITOR DAY-OF-SHOW MANAGER ================= -->
  <section id="mode-visitor" class="mode-pane active">
    <div class="quick-bar">
      <div class="field">
        <label style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:4px;">
          <span>1. 방문 날짜 &amp; 공연 · 목적</span>
          <span id="dayEventBadge" class="badge b-good" style="font-size:0.69rem;">조회중</span>
        </label>
        <div style="display:flex; gap:6px; align-items:center; margin-bottom:6px; flex-wrap:wrap;">
          <div class="chip-row" id="vDateChips" style="flex:1; min-width:210px;"></div>
          <input type="date" id="vDate" title="달력에서 원하는 방문 날짜 직접 선택" style="width:136px; flex-shrink:0; font-size:0.8rem; padding:7px 8px;" />
        </div>
        <select id="presetSelect">
          <option value="none_today">🌿 일반 공원 나들이 / 피크닉 (공연 외 방문)</option>
        </select>
      </div>
      <div class="field">
        <label>2. 도착 시각 (10분 단위 연속): <strong id="vArriveTimeLbl" style="color:var(--accent);">18:00</strong> <span id="vRelLbl" style="color:var(--muted); font-weight:400;"></span></label>
        <input type="range" id="vArriveMin" min="480" max="1350" step="10" value="1080" style="margin-bottom:6px;" />
        <div class="chip-row" id="vTimingChips">
          <div class="chip" data-offset="-180">3시간 전</div>
          <div class="chip" data-offset="-120">2시간 전</div>
          <div class="chip active" data-offset="-60">1시간 전</div>
          <div class="chip" data-offset="-30">30분 전</div>
          <div class="chip" data-offset="0">시작 직전</div>
        </div>
      </div>
      <div class="field">
        <label>3. 날씨 (송파구 예보 자동 연동)</label>
        <div class="chip-row" id="vWeatherMode">
          <div class="chip active" data-val="auto">🛰️ 예보 자동</div>
          <div class="chip" data-val="dry">☀️ 맑음</div>
          <div class="chip" data-val="rain">🌧️ 비</div>
        </div>
      </div>
    </div>

    <div class="flow-phase-switch" id="flowPhaseSwitch">
      <button type="button" class="phase-btn active" data-phase="arrival">🚗 입차 · 주차 분산 <span style="font-size:0.73rem; font-weight:600; opacity:0.85;">(추천 쏠림 차단)</span></button>
      <button type="button" class="phase-btn" data-phase="return">🏃 공연 후 귀가 · 출차 대란 분산 <span id="returnPhaseHint" class="badge b-warn" style="margin-left:4px; display:none;">종료 피크</span></button>
    </div>

    <div id="visitorReturnPane" style="display:none; margin-bottom:16px;"></div>

    <div id="visitorArrivalPane">
    <!-- Hero Verdict -->
    <div class="hero-card" id="heroCard">
      <div class="hero-top">
        <div>
          <span class="hero-badge" id="heroBadge">분석 중</span>
          <h2 class="hero-title" id="heroTitle">공연을 선택하면 당일 처방이 바로 나옵니다</h2>
          <p class="hero-desc" id="heroDesc">-</p>
        </div>
        <div class="weather-box" id="heroWeatherBox">
          <strong>🛰️ 해당 시각 송파구 예보</strong><br/>
          <span id="forecastDetail">불러오는 중...</span><br/>
          <span id="weatherAdvice" style="color:var(--warn);"></span>
        </div>
      </div>

      <div class="feel-grid">
        <div class="feel-item is-live">
          <div class="f-lbl">지금 공원 전체 가능 <span class="badge b-good" style="padding:1px 6px; font-size:0.65rem;">실측</span></div>
          <div class="f-val" id="feelNowAvail">-</div>
          <div class="f-sub" id="feelNowSub">정원 2,200대 기준</div>
        </div>
        <div class="feel-item">
          <div class="f-lbl">도착시간 예상 가능 <span class="badge b-warn" style="padding:1px 6px; font-size:0.65rem;">예측</span></div>
          <div class="f-val" id="feelWait">-</div>
          <div class="f-sub" id="feelWaitSub">-</div>
        </div>
        <div class="feel-item">
          <div class="f-lbl">혼잡 수준 &amp; 회차 위험</div>
          <div class="f-val" id="feelTurn">-</div>
          <div class="f-sub" id="feelTurnSub">-</div>
        </div>
        <div class="feel-item">
          <div class="f-lbl">최적 이동 &amp; 추천 구역</div>
          <div class="f-val" id="feelRoute">-</div>
          <div class="f-sub" id="feelRouteSub">-</div>
        </div>
      </div>
      <div id="bestParkBanner" class="rec-banner" style="margin-top:12px;"></div>
      <div id="heroPlanBInline" style="display:none; margin-top:10px;"></div>
      <div id="gateTrafficBar" style="margin-top:10px; display:flex; flex-wrap:wrap; gap:8px; align-items:center; font-size:0.8rem; background:#f8fafc; border:1px solid #e2e8f0; border-radius:10px; padding:9px 12px; color:#334155;">
        <span style="color:var(--muted);">🚦 진입도로 실시간 소통 조회 중...</span>
      </div>
      <div style="margin-top:12px; background:#f8fafc; border:1px solid #e2e8f0; border-radius:12px; padding:12px 14px;">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px; font-size:0.78rem; color:var(--muted); margin-bottom:4px; font-weight:600;">
          <span>📈 15분 단위 예측 곡선 (음영: ±MAE 신뢰구간)</span>
          <span><span style="color:#0284c7;">━ 예측 대수</span> &nbsp; <span style="color:#dc2626;">┈ 혼잡 경계 기준선(상위 5%, 951대)</span></span>
        </div>
        <div id="continuousCurveWrap"></div>
      </div>
    </div>

    <div class="grid-2-eq">
      <!-- Timeline -->
      <div class="card">
        <h2>⏱️ 내 공연 당일 타임라인 (입장 → 귀가)</h2>
        <ul class="timeline" id="showTimeline"></ul>
      </div>

      <!-- Interactive Map + Zone Switch + Naver Map + Per-Zone Capacity -->
      <div class="card">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:8px;">
          <h2 style="margin:0;">🗺️ 주차구역 배치도 &amp; 네이버지도 연동</h2>
          <a id="btnNaverMap" href="https://map.naver.com/p/search/%EC%98%AC%EB%A6%BC%ED%94%BD%EA%B3%B5%EC%9B%90%20P5%EC%A3%BC%EC%B0%A8%EC%9E%A5" target="_blank" rel="noopener noreferrer" class="btn-naver">📍 선택 구역 네이버지도 열기</a>
        </div>
        <div class="field" style="margin-bottom:8px;">
          <label style="display:flex; justify-content:space-between; flex-wrap:wrap; gap:4px;">
            <span>목표 주차구역 (지도 클릭 시 선택·지도 연동)</span>
            <span id="zoneAddrHint" style="color:var(--accent); font-weight:600;">서울 송파구 올림픽로 424 · 올림픽공원 P5주차장</span>
          </label>
          <select id="vZone">
            <option value="P5">북2문 · P5 (KSPO DOME 앞 · 약 180면)</option>
            <option value="P6">동2문 · P6 (핸드볼경기장 앞 · 약 167면)</option>
            <option value="P2">동2문 · P2 (올림픽홀 지하 · 약 330면)</option>
            <option value="P4">북2/동2 · P4 (수영장·88호수 · 약 150면)</option>
            <option value="P7">남2문 · P7 (우리금융아트홀 앞 · 약 137면)</option>
            <option value="P1A">우회 · P1A (K-아트홀·장미광장 · 약 300면)</option>
            <option value="P1B">우회 · P1B (대규모 분산구역 · 약 300면)</option>
          </select>
        </div>
        <div class="map-box" id="parkMapWrap"></div>
      </div>
    </div>

    <!-- Per-Zone Current vs Arrival Capacity Table -->
    <div class="card" style="margin-bottom:16px;">
      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
        <h2 style="margin:0;">🅿️ 진입 게이트 도로 소통 &amp; 구역별 추정 여유 (최적 주차장 추천)</h2>
        <div id="zoneReportBox" style="display:flex; gap:6px; align-items:center; flex-wrap:wrap; font-size:0.78rem;">
          <span style="color:var(--muted);">선택 구역 현장 제보:</span>
          <button type="button" class="btn-mini" data-rep="ok">🟢 진입 원활</button>
          <button type="button" class="btn-mini" data-rep="busy">🟡 혼잡함</button>
          <button type="button" class="btn-mini" data-rep="full">🔴 만차 통제</button>
          <span id="reportAck" style="color:var(--good);"></span>
        </div>
      </div>
      <div style="overflow-x:auto;">
        <table id="tblZoneAvailability"></table>
      </div>
      <div class="note-box" style="margin-top:10px;">
        ※ <strong>실측 vs 추정 구분:</strong> 공단 API(<code>parkingorsApi.do</code>)는 <strong>공원 전체 통합 대수(2,200대 기준)</strong>만 제공하며, 서울시 <code>CITYDATA(POI127)</code>는 <strong>게이트별 실시간 진입도로 시속·공원 체류인구</strong>를 실측 제공합니다. 구역별 대수는 센서 미개방으로 2025~2026년 혼잡 로그 비율 기반 <strong>참고 추정치(약 ~대)</strong>이므로, 진입 직전에는 <strong>진입도로 시속·공원 전체 잔여·현장 제보</strong>를 함께 참고하세요.
      </div>
    </div>

    <div class="grid-2-eq">
      <!-- Plan B Off-park & Subway Escape -->
      <div class="card" id="planBSection">
        <h2>🅿️ 공원 만차 시 '플랜 B' 인근 주차 &amp; 귀가 우회역</h2>
        <h3>공원 밖 대체 주차장 (실시간 잔여 연동 + 서울시 GetParkInfo 검증)</h3>
        <div class="alt-list">
          <div class="alt-item" id="jamsilLiveItem" style="border-color:rgba(52,211,153,0.45); background:rgba(16,185,129,0.08);">
            <div>
              <strong>잠실역 공영주차장(시) · 357면 <span id="jamsilLiveBadge" class="badge b-good" style="margin-left:4px;">실시간 조회 중</span></strong>
              <small id="jamsilLiveSub">송파구 올림픽로 300 · 서울시 실시간 빈자리 연동 (8호선·버스 5분)</small>
            </div>
            <a href="https://map.naver.com/p/search/%EC%9E%A0%EC%8B%A4%EC%97%AD%20%EA%B3%B5%EC%98%81%EC%A3%BC%EC%B0%A8%EC%9E%A5" target="_blank" rel="noopener noreferrer" class="alt-tag" style="text-decoration:none;">📍 지도 · 5분 440원</a>
          </div>
          <div class="alt-item">
            <div>
              <strong>서울올림픽파크텔 주차장 (방이동 88-8)</strong>
              <small>평화의문 광장 맞은편 도보 5분 · 실내 지하주차 (06~23시)</small>
            </div>
            <a href="https://map.naver.com/p/search/%EC%84%9C%EC%9A%B8%EC%98%AC%EB%A6%BC%ED%94%BD%ED%8C%8C%ED%81%AC%ED%85%94%20%EC%A3%BC%EC%B0%A8%EC%9E%A5" target="_blank" rel="noopener noreferrer" class="alt-tag" style="text-decoration:none;">📍 지도 · 1h 3,600원</a>
          </div>
          <div class="alt-item">
            <div>
              <strong>방이동 공영주차장(구) · 131면 (방이동 52-1)</strong>
              <small>몽촌토성·평화의문 인접 · 24시간 운영 (5분 150원 · 토·공휴일 무료)</small>
            </div>
            <a href="https://map.naver.com/p/search/%EB%B0%A9%EC%9D%B4%EB%8F%99%20%EA%B3%B5%EC%98%81%EC%A3%BC%EC%B0%A8%EC%9E%A5" target="_blank" rel="noopener noreferrer" class="alt-tag" style="text-decoration:none;">📍 지도 · 1h 1,800원</a>
          </div>
          <div class="alt-item">
            <div>
              <strong>송파근린공원 공영(구) · 324면 (송파동 113-2)</strong>
              <small>24시간 대규모 공영주차 · 5분 150원 (토·공휴일 무료 · 지하철 1~2정거장)</small>
            </div>
            <a href="https://map.naver.com/p/search/%EC%86%A1%ED%8C%8C%EA%B7%BC%EB%A6%B0%EA%B3%B5%EC%9B%90%20%EA%B3%B5%EC%98%81%EC%A3%BC%EC%B0%A8%EC%9E%A5" target="_blank" rel="noopener noreferrer" class="alt-tag" style="text-decoration:none;">📍 지도 · 1h 1,800원</a>
          </div>
          <div class="alt-item">
            <div>
              <strong>아시아공원 공영(구) · 113면 (잠실동 84-0)</strong>
              <small>9호선 종합운동장·아시아공원측 · 24시간 (5분 250원 · 9호선 3정거장)</small>
            </div>
            <a href="https://map.naver.com/p/search/%EC%95%84%EC%8B%9C%EC%95%84%EA%B3%B5%EC%9B%90%20%EA%B3%B5%EC%98%81%EC%A3%BC%EC%B0%A8%EC%9E%A5" target="_blank" rel="noopener noreferrer" class="alt-tag" style="text-decoration:none;">📍 지도 · 1h 3,000원</a>
          </div>
        </div>
        <h3>공연 종료 후 지하철 귀가 혼잡 회피 (KSPO DOME 기준)</h3>
        <div class="alt-list">
          <div class="alt-item">
            <div>
              <strong>🚇 올림픽공원역 (5·9호선) 3·4번 출구</strong>
              <small>가장 가깝지만(도보 5~8분) 공연 직후 개찰구 대기열 매우 김</small>
            </div>
            <span class="alt-tag" style="color:var(--danger); background:rgba(248,113,113,0.14);">혼잡 최상</span>
          </div>
          <div class="alt-item">
            <div>
              <strong>🚇 한성백제역 (9호선) 2번 출구</strong>
              <small>평화의광장 방향 도보 15~18분 · 9호선 이용 시 쾌적한 우회</small>
            </div>
            <span class="alt-tag" style="color:var(--good); background:rgba(52,211,153,0.14);">추천 우회</span>
          </div>
          <div class="alt-item">
            <div>
              <strong>🚇 몽촌토성역 (8호선) 1번 출구</strong>
              <small>도보 20~23분 · 잠실/천호 방면 8호선 귀가 시 대기 없음</small>
            </div>
            <span class="alt-tag" style="color:var(--good); background:rgba(52,211,153,0.14);">원활</span>
          </div>
        </div>
      </div>

      <!-- Official FAQ & Grass Facilities -->
      <div class="card">
        <h2>📌 현장 꿀팁 &amp; 공식 FAQ (공공데이터 연동)</h2>
        <div class="note-box" id="grassNotice" style="margin-top:0; margin-bottom:10px;"></div>
        <div style="display:flex; gap:8px; margin-bottom:10px;">
          <input type="text" id="faqSearch" placeholder="궁금한 점 검색 (예: 화장실, 분실물, 이용시간, 자전거, 지하철)" />
        </div>
        <div class="faq-list" id="faqList"></div>
      </div>
    </div>
    </div>
  </section>

  <!-- ================= MODE 2: OPERATOR & ECONOMETRIC REPORT ================= -->
  <section id="mode-analytics" class="mode-pane">
    <div class="sub-tabs" style="justify-content:space-between; align-items:center;">
      <div style="display:flex; flex-wrap:wrap; gap:8px;">
        <button class="sub-tab-btn active" data-sub="op">🏛️ 운영자 게이트 분산 시뮬레이터</button>
        <button class="sub-tab-btn" data-sub="econ">📐 계량 모형 (OLS+HC3) &amp; Event Study</button>
        <button class="sub-tab-btn" data-sub="season">📁 36개월 계절성 · 전체 공연 · CSV 내보내기</button>
      </div>
      <button type="button" id="btnPrintReport" class="btn-mini" onclick="window.print()" style="padding:7px 12px; font-size:0.8rem;">🖨️ 리포트 인쇄 / PDF</button>
    </div>

    <!-- SUB 1: OPERATOR -->
    <div id="sub-op" class="sub-pane active">
      <div class="grid-sidebar">
        <div class="card">
          <h2>🎛️ 대관 · 사전 분산 시나리오</h2>
          <div class="field" style="margin-bottom:12px;">
            <label>당일 대관 조합</label>
            <select id="opRegime">
              <option value="wkd">평일 · 공연 없음 (기준선)</option>
              <option value="friMega">평일(금) · KSPO DOME 단독 대관</option>
              <option value="wkendMid">주말 · 핸드볼/올림픽홀 중·소형 공연</option>
              <option value="wkendMega" selected>주말 · KSPO DOME 대형 콘서트 (복수 공연)</option>
            </select>
          </div>
          <div class="field" style="margin-bottom:12px;">
            <label>기상 조건</label>
            <div class="chip-row" id="opRainToggle">
              <div class="chip active" data-val="0">☀️ 맑음</div>
              <div class="chip" data-val="1">🌧️ 우천 (+24.5% 순증)</div>
            </div>
          </div>
          <div class="field">
            <label>P5·P6·P11 → P1A/P1B 사전 우회 유도율: <strong id="opDivertLbl">25%</strong></label>
            <input type="range" id="opDivert" min="0" max="40" step="5" value="25" />
          </div>
          <div class="alert">
            <strong>운영 핵심 근거 (Model 4 LPM, 전체 699건 중 2025 연계 유효 669건 · 2026년 30건 별도):</strong><br/>
            핵심 구역(P5·P6 42.7%, P11 45.0%) 대비 외곽 분산 구역(<strong>P1A 27.7%, P1B 28.0%</strong>)은 조건부 만차 확률이 약 <strong>17.1~17.2%p(p&lt;0.025)</strong> 유의하게 낮습니다.
          </div>
        </div>

        <div class="card">
          <h2>🗺️ 11개 주차구역별 만차 리스크 &amp; 현장 인력 배치표</h2>
          <div id="opZoneBars"></div>
          <div id="opTradeoffNote" class="note-box" style="margin-top:8px; margin-bottom:10px;"></div>
          <h3>공연 타임라인별 실측 통행량 및 배치 권고</h3>
          <div class="table-scroll">
          <table>
            <thead><tr><th>시점</th><th class="num">실측 입차</th><th class="num">실측 출차</th><th class="num">회차율</th><th>현장 운영 권고</th></tr></thead>
            <tbody>
              <tr><td><strong>T - 3시간</strong></td><td class="num">658.9대/h</td><td class="num">541.0대/h</td><td class="num">38.9%</td><td>북2문(P5) 선제 모니터링, 우천 시 대중교통 안내 발송</td></tr>
              <tr><td><strong>T - 2시간</strong></td><td class="num"><strong>815.7대/h</strong></td><td class="num">619.0대/h</td><td class="num">44.1%</td><td><span class="badge b-warn">골든타임</span> P1A/P1B 우회 유도 및 동2문 분산 개시</td></tr>
              <tr><td><strong>T - 1시간</strong></td><td class="num">787.1대/h</td><td class="num">752.7대/h</td><td class="num"><span class="badge b-danger">52.1%</span></td><td>회차 전용 차로 확보, 북2문 진입 지연 전광판 안내</td></tr>
              <tr><td><strong>T + 3시간</strong></td><td class="num">293.6대/h</td><td class="num"><strong>755.3대/h</strong></td><td class="num"><span class="badge b-danger">58.2~61.3%</span></td><td>종료 후 픽업·출차 폭증 대비 정산·출차 게이트 인력 집중</td></tr>
            </tbody>
          </table>
          </div>
        </div>
      </div>

      <!-- KSPO Field Operator One-Click Dispatch Kit -->
      <div class="card" id="dispatchKitCard" style="margin-top:16px;">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
          <h2 style="margin:0;">📋 공단 실무자용 '원클릭 현장 배포 키트' <span class="badge b-good" style="margin-left:4px;">시뮬레이션 자동 반영</span></h2>
          <span style="font-size:0.78rem; color:var(--muted);">위 시나리오·우천·우회율 및 쏠림 방지 분산 비율에 맞춰 현장 송출 문구를 즉시 생성합니다.</span>
        </div>
        <div class="dispatch-grid" id="dispatchKitBody"></div>
      </div>

      <!-- Autonomous Self-Learning & Cloud/Local Telemetry Panel -->
      <div class="card" id="selfLearnCard" style="margin-top:16px;">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
          <h2 style="margin:0;">🧠 서버 자체 자가학습(Self-Calibration) 엔진 가동 현황</h2>
          <div style="display:flex; gap:8px; align-items:center;">
            <span id="slStatusBadge" class="badge b-good">1분 수집 · 10분 자기보정 가동중</span>
            <button type="button" id="btnRecalibrate" class="btn-mini">🔄 지금 재학습</button>
          </div>
        </div>
        <div id="selfLearnBody" style="margin-top:10px; font-size:0.86rem; color:#334155;">
          서버(<code>scripts/serve.js</code>)가 실시간 주차 대수(1분)·도로·인구(3분)·공연일정(6시간)을 자체 누적하고, 경험적 베이즈 수축(w = n / (n + 6))으로 예측 오차를 자동 보정하는 중입니다...
        </div>
      </div>
    </div>

    <!-- SUB 2: ECONOMETRICS -->
    <div id="sub-econ" class="sub-pane">
      <div class="card" style="margin-bottom:16px;">
        <h2>📐 정제 계량 모형 (관객 성향 분리 · R² 82.67%, 연속모형 R² 91.66%, MAE 60.4대)</h2>
        <div class="alert" style="margin-top:0;">
          <strong>핵심 발견 (신뢰성 검증):</strong> 기존 단일 대형공연 더미 모형(<code>MAE 97.6대, KSPO 오차 221.3대</code>)의 큰 오차 원인은 관객층 이질성이었습니다. <strong>대중·성인 팬층(SG워너비: +444.6대***, 로그 +0.393**)</strong>과 <strong>K-POP 10·20대 팬덤(THE BOYZ·백현: 비유의)</strong>을 분리하자 전체 15분 모형 설명력이 <strong>71.01% → 91.66%</strong>로 상승하고, 공연일 MAE가 <strong>221.3대 → 104.3대(-52.9%)</strong>로 급감했습니다.
        </div>
        <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(360px, 1fr)); gap:16px;">
          <div class="table-scroll">
            <h3>Model 1 (2024.07 입출차). ln(Occupancy) · R² = 82.67% (F=98.76***)</h3>
            <table id="tblM1"></table>
          </div>
          <div class="table-scroll">
            <h3>Model 4 (2025년 혼잡도 669건 × KCISA 7,803건 · 전체 699건 중 2026년분 30건 제외) · R² = 20.43% (F=11.99***)</h3>
            <table id="tblM3"></table>
            <div style="font-size:0.75rem; color:var(--muted); margin-top:6px;">
              ※ 종속변수가 연속 차량수가 아닌 <strong>만차 여부(0/1) 이진 선형확률모형(LPM)</strong> 특성상 R²=20.4%·F=11.99***는 높은 설명력에 해당합니다(관람객·주말·오후·P1A/P1B 분산 모두 p&lt;0.02 유의).
            </div>
          </div>
        </div>
        <h3 style="margin-top:20px;">2025년 실제 공연관람객수 규모별 구역 만차율 (KCISA 7,803건 × 2025년 혼잡도 669건 · 결측/2026년분 30건 제외)</h3>
        <div id="kcisa2025Buckets" class="table-scroll" style="margin-bottom:14px;"></div>
        <h3 style="margin-top:20px;">구간별 예측 정밀도 &amp; 보수적 분위수(Quantile P15) 헛걸음 방어 검증 (LOOCV)</h3>
        <div id="segmentedEvalWrap" class="table-scroll" style="margin-bottom:14px;"></div>
        <h3 style="margin-top:16px;">Event Study: 관객 성향별 공연 시작(T=0) 전후 실측 체류 대수 (15분 단위)</h3>
        <div class="chart-wrap" id="eventStudyChartWrap"></div>
      </div>

      <div class="card">
        <h2>🛡️ 데이터 정제 · 오차 검증 및 2025년 확장 안내</h2>
        <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(250px, 1fr)); gap:12px;">
          <div class="note-box" style="margin-top:0;">
            <strong>1. 우천 × 대형공연 교란효과 투명 검증</strong><br/>
            관객 성향을 통제하면 일반일 강수는 <code>-6.3%* (p=0.013)</code>로 강건하게 유의하나, <code>대형공연×강수</code> 상호작용항은 <code>+0.145 (p=0.160)</code>로 통계적 비유의입니다. 즉 공연일 주차 폭증의 1차 동인은 날씨가 아니라 관객의 자차 성향입니다.
          </div>
          <div class="note-box" style="margin-top:0;">
            <strong>2. 임의 가정치 배제 원칙</strong><br/>
            데이터에 없는 '대기줄 시간(분)' 변환식이나 임의 기온 외삽 계수를 배제하고, 실측 7월 백분위(<code>p50=601대, p90=893대, p95=951대</code>)와 검증 오차 범위(<code>±MAE</code>)를 그대로 제시합니다.
          </div>
          <div class="note-box" style="margin-top:0;">
            <strong>3. 2025년 KCISA 연계 데이터(7,803건) 직접 결합 &amp; API 개선점</strong><br/>
            <code>API_CPM_009</code> 7,803건을 전수 수집해 2025년 실제 공연관람객수(136일 공연, 773시간)를 전체 혼잡도 로그 699건 중 2025년 유효 표본(669건 · 2026년 30건 제외)과 결합했습니다(관람객 1,000명당 만차 +1.00%p**). 단, KCISA 표준 응답의 <code>DESCRIPTION</code> 필드가 <code>null</code>로 매핑되어 차량대수·기상 원본 컬럼이 API에서 누락되는 점을 발견했습니다.
          </div>
          <div class="note-box" style="margin-top:0;">
            <strong>4. 2025 입출차 13.7만건·유사장소 교차검증 (채택 vs 배제)</strong><br/>
            <strong>채택:</strong> ① <code>API_CPM_008</code> 2025년 실측 <strong>137,813건</strong>(북2문 35.3%·동2문 28.7%·남2문 18.7%·외곽 17.2%) 기반 <strong>주말 나들이 일내 곡선</strong>(08시 <code>0.49x</code>→16시 <code>1.30x</code>), ② 2025~2026 구역×시간대×주말 수축(5-Fold CV <code>MSE -17.7%</code>), ③ 실시간 나우캐스팅(<code>+1h MAE -19.7%</code>), ④ <code>GetParkInfo</code> 송파 공영주차장 실측 스펙.<br/>
            <strong>유사장소·노이즈 배제:</strong> 서울열린데이터 46개월·2026년 267일 검증 결과 올팍역(<code>r=0.827</code>)·미사(<code>0.742</code>)·서울숲(<code>0.601</code>)은 월별 동조성은 높으나, LOYO 오차 개선이 미미(<code>6,799→6,751대</code>)하고 지하철은 평일 통근 집중으로 주말·공휴일 역전(서울숲 주말 <code>-29.1%***</code>)이 발생해 과적합 방지를 위해 주차 예측식 이식은 배제했습니다.
          </div>
        </div>
      </div>

      <div class="card" style="margin-top:16px;">
        <h2>🔗 한국체육산업개발 개방 데이터 결합 아키텍처 &amp; 품질 개선 제언</h2>
        <div class="table-scroll">
          <table>
            <thead><tr><th>제공 기관</th><th>공공데이터셋 / API 명칭</th><th>규모 · 주기</th><th>OlPark Flow 결합 역할</th></tr></thead>
            <tbody>
              <tr><td><strong>한국체육산업개발</strong></td><td>올림픽공원 입출차 정보 (2024.07) &amp; <code>API_CPM_008</code> (2025)</td><td>215,528건 + 137,813건</td><td>15분 단위 동시 체류량·단기 회차율(≤15분) 및 게이트 분산 비율 산출</td></tr>
              <tr><td><strong>한국체육산업개발</strong></td><td>주차장 혼잡도 정보 &amp; 월별주차현황</td><td>전체 699건(2025 유효 669·2026 30) · 36개월</td><td>Model 4 LPM 구역별 만차 확률 및 월별 계절성 승수(<code>monthVsJuly</code>) 도출</td></tr>
              <tr><td><strong>한국체육산업개발</strong></td><td>올림픽공원 공연·대관 일정 &amp; KCISA 연계(<code>API_CPM_009</code>)</td><td>386건 + 7,803건 · 6h 자동갱신</td><td>관객 성향(회차형 K-POP vs 체류형 대중) 분리 및 당일 복수 공연 중첩 감지</td></tr>
              <tr><td><strong>한국체육산업개발</strong></td><td>실시간 주차현황 API (<code>parkingorsApi.do</code>)</td><td>실시간 1분 자동 적재</td><td>나우캐스팅(<code>τ=120분</code>, 15분 평균 잔차 감쇠) 앵커, 이상치 필터링 및 온라인 자가보정</td></tr>
              <tr><td><strong>타 기관 (서울시·기상청)</strong></td><td>서울시 <code>CITYDATA(POI127/005)</code> · <code>GetParkInfo</code> · 기상청/Open-Meteo</td><td>3분 도로·인구 · 15분 예보</td><td>4대 게이트 시속, 잠실공영 실시간 빈자리, 공영주차장 스펙 및 강수 탄력성 반영</td></tr>
            </tbody>
          </table>
        </div>
        <div class="alert" style="margin-top:12px; margin-bottom:0;">
          <strong>📌 기관 개방 데이터 품질 개선 제언 (현업 실무 적용 시 정확도 추가 향상 포인트)</strong><br/>
          ① <strong>주차구역별(P1A~P11) 실시간 잔여 면수 API 세분화 및 CORS 허용:</strong> 현재 공원 전체 통합 대수(<code>parking_sum</code>)만 개방되어 구역별 값은 추정치에 의존하고 있으므로, 구역별 센서 값 추가 개방 시 즉시 구역 단위 오차를 제로화할 수 있습니다.<br/>
          ② <strong>입출차 데이터 내 '15분 무료 회차·정기권·공사차량' 구분 코드 추가:</strong> 24시간 초과 장기주차(310건) 및 픽업 회차 차량(33.8%)을 식별하는 상태 코드를 제공하면 별도 중도절단 정제 없이 모델 정확도가 향상됩니다.<br/>
          ③ <strong>KCISA 연계 API(<code>API_CPM_009</code>)의 <code>DESCRIPTION</code> null 매핑 복원:</strong> 7,803건 연계 응답에서 공연 관람객수는 제공되나 세부 차량대수·기상 컬럼이 <code>null</code>로 누락되고 있어 원본 필드 복구 시 활용성이 극대화됩니다.
        </div>
      </div>
    </div>

    <!-- SUB 3: SEASONALITY & EXPORT -->
    <div id="sub-season" class="sub-pane">
      <div class="card" style="margin-bottom:16px;">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
          <h2 style="margin:0;">📅 올림픽공원 36개월 월별 주차 추이 (2023~2025)</h2>
          <button class="btn-action" id="btnExportCsv">⬇️ 계량 분석 결과 CSV 다운로드</button>
        </div>
        <div class="chart-wrap" id="monthlyChartWrap"></div>
      </div>
      <div class="card">
        <h2>🎤 2026년 11~12월 올림픽공원 예정 공연 전체 (14건)</h2>
        <div class="table-scroll"><table id="tblUpcoming"></table></div>
      </div>
    </div>
  </section>

  <footer>
    <strong>OlPark Flow</strong> · 2026 공공데이터 활용 경진대회(한국체육산업개발(주)) · 활용 데이터: 2024.07 입출차(215,528건), 2025 전체구역 입출차 API_CPM_008(137,813건 표본), 2025 KCISA 연계(7,803건), 주차장 혼잡도(699건), 월별주차현황(36개월), 실시간 주차현황 API, 공연정보(386건), FAQ(49건), 잔디시설(8건) + 송파구 실시간 예보
  </footer>
</div>

<script>
const BUNDLE = ${JSON.stringify(bundle)};
const REFINED = ${JSON.stringify(refinedParams)};
const FORECAST_MAP = new Map();
let LIVE_PARKING_SUM = null;
let LIVE_WEATHER = null;
let LIVE_BUNDLE = null;
let arriveMin = 1080; // continuous minutes since midnight (480..1350 = 08:00..22:30)
let ACTIVE_PHASE = 'arrival';
let LAST_REC_CTX = null;
let LAST_REC_ZONE = null;
const SESSION_SPLIT_SEED = Math.floor(Math.random() * 100);

function setVisitorPhase(phase) {
  ACTIVE_PHASE = phase === 'return' ? 'return' : 'arrival';
  document.querySelectorAll('.phase-btn').forEach(b => b.classList.toggle('active', b.dataset.phase === ACTIVE_PHASE));
  const arrPane = document.getElementById('visitorArrivalPane');
  const retPane = document.getElementById('visitorReturnPane');
  if (arrPane) arrPane.style.display = ACTIVE_PHASE === 'arrival' ? 'block' : 'none';
  if (retPane) retPane.style.display = ACTIVE_PHASE === 'return' ? 'block' : 'none';
}
document.querySelectorAll('.phase-btn').forEach(btn => {
  btn.addEventListener('click', () => setVisitorPhase(btn.dataset.phase));
});

function wmoToLabel(code) {
  if (code === 0) return { icon: '☀️', text: '맑음', rainy: false };
  if (code <= 3) return { icon: '⛅', text: '구름/흐림', rainy: false };
  if (code <= 48) return { icon: '🌫️', text: '안개', rainy: false };
  if (code <= 67 || (code >= 80 && code <= 82)) return { icon: '🌧️', text: '비', rainy: true };
  if (code <= 77 || (code >= 85 && code <= 86)) return { icon: '❄️', text: '눈', rainy: true };
  return { icon: '⛈️', text: '소나기', rainy: true };
}

function todayKstStr() {
  return new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);
}

// Mode switcher (Visitor vs Analytics)
document.querySelectorAll('.mode-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.mode-btn').forEach(b => b.classList.remove('active'));
    document.querySelectorAll('.mode-pane').forEach(p => p.classList.remove('active'));
    btn.classList.add('active');
    document.getElementById('mode-' + btn.dataset.mode).classList.add('active');
  });
});

// Sub-tabs in Analytics mode
document.querySelectorAll('.sub-tab-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.sub-tab-btn').forEach(b => b.classList.remove('active'));
    document.querySelectorAll('.sub-pane').forEach(p => p.classList.remove('active'));
    btn.classList.add('active');
    document.getElementById('sub-' + btn.dataset.sub).classList.add('active');
  });
});

function fmtKstCompact(iso) {
  if (!iso) return '-';
  const s = String(iso).replace('T', ' ');
  return s.length >= 16 ? s.slice(5, 7) + '/' + s.slice(8, 10) + ' ' + s.slice(11, 16) : s;
}
function fmtShowTitle(t, maxLen = 22) {
  const clean = String(t || '')
    .replace(/^\\[(?:서울|올림픽공원)\\]\\s*/, '')
    .replace(/\\s+[＂"'<〈\\-].*$/, '')
    .replace(/\\s+/g, ' ')
    .trim();
  if (clean.length <= maxLen) return clean;
  const cut = clean.slice(0, maxLen).replace(/\\s+\\S*$/, '').trim();
  return (cut.length >= 8 ? cut : clean.slice(0, maxLen)) + '…';
}
function cleanEvTime(tm) {
  return String(tm || '').replace(/(\\d{1,2})\\(\\)/g, '$1일(일)').replace(/\\(\\s*\\)/g, '(일)');
}
function computeNowParkState(rawSum, overnightBase) {
  const raw = Number(rawSum);
  const ob = Number(overnightBase || 0);
  const netUsed = ob > 0 ? Math.max(0, raw - ob) : Math.max(0, raw);
  const availTotal = Math.max(0, 2200 - netUsed);
  const availPct = ((availTotal / 2200) * 100).toFixed(1);
  return { raw, ob, netUsed, availTotal, availPct };
}
function syncTopLiveParkingBadge(rawSum, overnightBase, timeStr) {
  const el = document.getElementById('liveText');
  if (!el || rawSum == null) return;
  const st = computeNowParkState(rawSum, overnightBase);
  const tStr = timeStr || '--:--';
  el.textContent = st.ob > 0
    ? \`실유동 \${st.netUsed.toLocaleString()}/2,200대 · 잔여 \${st.availTotal.toLocaleString()}대(\${st.availPct}%) · 원시 \${st.raw.toLocaleString()}대 (\${tStr} 기준)\`
    : \`실시간 공원 주차 \${st.raw.toLocaleString()}/2,200대 · 잔여 \${st.availTotal.toLocaleString()}대(\${st.availPct}%) (\${tStr} 기준)\`;
}

// Local server live bundle (/api/live-bundle: 1-min parking log + Seoul CITYDATA roads/crowd/Jamsil public lot + user reports)
async function loadLiveBundle() {
  try {
    const r = await fetch('/api/live-bundle?_=' + Date.now(), { cache: 'no-store' });
    if (!r.ok) return false;
    const j = await r.json();
    LIVE_BUNDLE = j;
    if (j.parkingSum != null) {
      LIVE_PARKING_SUM = Number(j.parkingSum);
      const obLive = j.selfLearning?.overnightBaseline || 0;
      syncTopLiveParkingBadge(LIVE_PARKING_SUM, obLive, j.parkingUpdatedAt || '--:--');
    }
    if (j.roadOverall || j.crowd || j.jamsilLot) {
      const parts = [];
      if (j.roadOverall) parts.push(\`진입도로 \${j.roadOverall.spd}km/h(\${j.roadOverall.idx})\`);
      if (j.crowd) parts.push(\`인구 \${j.crowd.min.toLocaleString()}~\${j.crowd.max.toLocaleString()}명(\${j.crowd.lvl})\`);
      if (j.jamsilLot) parts.push(\`잠실공영 \${j.jamsilLot.avail}대 빈자리\`);
      const cTime = j.cityUpdatedAt ? \` (\${j.cityUpdatedAt} 기준)\` : '';
      document.getElementById('cityLiveText').textContent = '📡 ' + parts.join(' · ') + cTime;
    }
    if (j.weather && j.weather.current) {
      applyWeatherData(j.weather, j.weatherUpdatedAt);
    }
    if (j.jamsilLot) {
      document.getElementById('jamsilLiveBadge').textContent = \`실시간 \${j.jamsilLot.avail}대 빈자리\`;
      document.getElementById('jamsilLiveSub').textContent = \`\${j.jamsilLot.addr} · \${j.jamsilLot.cur}/\${j.jamsilLot.cap}대 주차중 (\${(j.jamsilLot.time || '').slice(11, 16)} 실측) · 8호선·버스 5분\`;
    }
    if (Array.isArray(j.liveEvents) && j.liveEvents.length) {
      const seen = new Set(BUNDLE.upcomingEvents.map(e => \`\${e.beginDt}_\${e.plc}_\${e.title}\`));
      let added = 0;
      j.liveEvents.forEach(e => {
        const k = \`\${e.beginDt}_\${e.plc}_\${e.title}\`;
        if (!seen.has(k)) { seen.add(k); BUNDLE.upcomingEvents.push(e); added++; }
      });
      if (added > 0 && typeof refreshPresetOptions === 'function') {
        BUNDLE.upcomingEvents.sort((a, b) => (a.beginDt || '').localeCompare(b.beginDt || ''));
        refreshPresetOptions(document.getElementById('vDate')?.value || todayKstStr(), true, true);
      }
    }
    renderSelfLearningCard(j.selfLearning);
    renderVisitor();
    renderOperator();
    return true;
  } catch (e) { return false; }
}

function renderSelfLearningCard(sl) {
  const body = document.getElementById('selfLearnBody');
  const badge = document.getElementById('slStatusBadge');
  if (!body) return;
  if (!sl || !sl.total24hPoints) {
    body.textContent = '누적된 실시간 로그를 대기 중입니다 (1분마다 자동 적재).';
    return;
  }
  if (badge) badge.textContent = \`실시간 \${sl.total24hPoints.toLocaleString()}건 학습중 (\${fmtKstCompact(sl.lastCalibratedAt)})\`;
  const wfTxt = (sl.walkForwardCells > 0 && sl.walkForwardCalibratedMae != null)
    ? \`Walk-Forward 외삽(\${sl.walkForwardCells}셀): \${sl.walkForwardBaseMae}대 → <strong style="color:#059669;">\${sl.walkForwardCalibratedMae}대</strong>\`
    : \`시계열 누적 중 (\${sl.distinctDates}일차 · 2일 이상 같은 시간대 반복 시 Walk-Forward 자동 산출)\`;
  const rawAuditMae = sl.inSampleRawUnalignedMae != null ? \`\${sl.inSampleRawUnalignedMae}대\` : '1,180+대';
  const obVal = sl.overnightBaseline || 0;
  const obTxt = obVal > 0
    ? \`00~04시 \${sl.nightSampleCount || 0}건 중앙값 <strong>\${obVal.toLocaleString()}대</strong>를 분리해 2024.07 일일 순유동 모형과 기준선을 맞췄습니다.\`
    : '기준선 정렬 가동 중.';
  body.innerHTML = \`
    <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(175px, 1fr)); gap:10px; margin-bottom:10px;">
      <div class="stat-pill"><span>누적 실측 스냅샷</span><strong>\${sl.total24hPoints.toLocaleString()}건 (\${sl.distinctDates}일)</strong></div>
      <div class="stat-pill"><span>① 기준선(야간기저 -\${obVal.toLocaleString()}대) 정렬</span><strong>\${rawAuditMae} → \${sl.inSampleBaseMae ?? '-'}대</strong></div>
      <div class="stat-pill"><span>② 서버 자가학습(EB) 보정 MAE</span><strong>\${sl.inSampleBaseMae ?? '-'} → <span style="color:#059669;">\${sl.inSampleCalibratedMae ?? '-'}대</span></strong></div>
      <div class="stat-pill"><span>학습 슬롯 · 수축 계수</span><strong>\${sl.learnedBucketCount}개 · k=\${sl.shrinkK}</strong></div>
    </div>
    <div class="note-box" style="margin-top:0; margin-bottom:8px; border-color:#93c5fd; background:#eff6ff;">
      <strong>🔍 공단 API 데이터 품질 감사(Data Audit) 2단계 개선:</strong> 실시간 <code>parkingorsApi.do</code> 원시 카운터에 포함된 전일·상시 미출차(<strong>\${obVal.toLocaleString()}대</strong>)를 규명·분리하여 <strong>① 기준선 정렬만으로 오차 \${rawAuditMae} → \${sl.inSampleBaseMae ?? '-'}대</strong>로 교정하고, <strong>② 10분 주기 자가학습(Empirical Bayes)</strong>으로 <strong>\${sl.inSampleBaseMae ?? '-'} → \${sl.inSampleCalibratedMae ?? '-'}대</strong>까지 추가 축소했습니다.
    </div>
    <div class="note-box" style="margin-top:0;">
      <strong>기준선 정렬 + 자가진화:</strong> \${obTxt} · \${wfTxt} · 수집 기간: <strong>\${fmtKstCompact(sl.firstKst)} ~ \${fmtKstCompact(sl.lastKst)}</strong>.
    </div>\`;
}

document.addEventListener('click', async ev => {
  if (ev.target && ev.target.id === 'btnRecalibrate') {
    ev.target.disabled = true;
    ev.target.textContent = '⏳ 학습 중...';
    try {
      await fetch('/api/recalibrate', { method: 'POST' });
      await loadLiveBundle();
    } catch {}
    ev.target.disabled = false;
    ev.target.textContent = '🔄 지금 재학습';
  }
});

// Live Parking API (auto-refresh every 30s via /api/live-bundle, direct ksponco fallback)
async function loadLiveParking() {
  const ok = await loadLiveBundle();
  if (ok && LIVE_PARKING_SUM != null) return;
  const txt = document.getElementById('liveText');
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 3500);
    const res = await fetch('https://www.ksponco.or.kr/online/main/parkingorsApi.do?apiKey=PARKING21803504&_=' + Date.now(), { signal: ctrl.signal, cache: 'no-store' });
    clearTimeout(timer);
    const data = await res.json();
    if (Array.isArray(data) && data[0] && typeof data[0].parking_sum !== 'undefined') {
      LIVE_PARKING_SUM = Number(data[0].parking_sum);
      const kst = new Date(Date.now() + 9 * 3600 * 1000);
      const hh = String(kst.getUTCHours()).padStart(2, '0');
      const mm = String(kst.getUTCMinutes()).padStart(2, '0');
      const obLive = LIVE_BUNDLE?.selfLearning?.overnightBaseline || 0;
      syncTopLiveParkingBadge(LIVE_PARKING_SUM, obLive, \`\${hh}:\${mm}\`);
      renderVisitor();
      return;
    }
  } catch (e) {}
  txt.textContent = '실시간 주차 API (폴백 스냅샷)';
}
document.getElementById('livePill').addEventListener('click', loadLiveParking);

// Live Onsite Report Buttons
document.querySelectorAll('#zoneReportBox [data-rep]').forEach(btn => {
  btn.addEventListener('click', async () => {
    const zone = document.getElementById('vZone').value;
    const status = btn.dataset.rep;
    try {
      const r = await fetch('/api/report', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ zone, status })
      });
      if (r.ok) {
        document.getElementById('reportAck').textContent = \`✓ \${zone} 제보 반영됨\`;
        setTimeout(() => { const el = document.getElementById('reportAck'); if (el) el.textContent = ''; }, 3000);
        await loadLiveBundle();
      }
    } catch {}
  });
});

// Live Weather Forecast API (server cached via /api/live-bundle + direct Open-Meteo fallback)
function applyWeatherData(data, updatedTag = '') {
  const wEl = document.getElementById('weatherLiveText');
  if (data && data.current) {
    LIVE_WEATHER = data.current;
    const info = wmoToLabel(data.current.weather_code);
    const tNote = updatedTag ? \` (\${updatedTag})\` : '';
    wEl.textContent = \`송파구 현재 \${info.icon} \${data.current.temperature_2m}°C · \${info.text} (\${data.current.precipitation}mm)\${tNote}\`;
  }
  if (data && data.hourly && Array.isArray(data.hourly.time)) {
    data.hourly.time.forEach((t, i) => {
      FORECAST_MAP.set(t, {
        temp: data.hourly.temperature_2m[i],
        pop: data.hourly.precipitation_probability[i] ?? 0,
        precip: data.hourly.precipitation[i] ?? 0,
        code: data.hourly.weather_code[i] ?? 0
      });
    });
  }
}

async function loadWeather() {
  const wEl = document.getElementById('weatherLiveText');
  try {
    const hasCtrl = typeof AbortController !== 'undefined';
    const ctrl = hasCtrl ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), 4500) : null;
    const url = 'https://api.open-meteo.com/v1/forecast?latitude=37.5207&longitude=127.1227&current=temperature_2m,precipitation,weather_code,wind_speed_10m&hourly=temperature_2m,precipitation_probability,precipitation,weather_code&timezone=Asia%2FSeoul&forecast_days=14';
    const data = await (await fetch(url, ctrl ? { signal: ctrl.signal } : {})).json();
    if (timer) clearTimeout(timer);
    applyWeatherData(data);
    renderVisitor();
  } catch (e) {
    if (LIVE_BUNDLE && LIVE_BUNDLE.weather) {
      applyWeatherData(LIVE_BUNDLE.weather, (LIVE_BUNDLE.weatherUpdatedAt || '') + ' 캐시');
    } else if (!LIVE_WEATHER) {
      wEl.textContent = '송파구 기상 서버 캐시 동기화 중...';
    }
    renderVisitor();
  }
}

// App-Style Quick Date Chips + Bidirectional Event Selector
const presetSelect = document.getElementById('presetSelect');
const vDateInput = document.getElementById('vDate');

function addKstDays(baseStr, deltaDays) {
  const dt = new Date(baseStr + 'T12:00:00+09:00');
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  return dt.toISOString().slice(0, 10);
}
function fmtShortDateKor(dStr) {
  const days = ['일', '월', '화', '수', '목', '금', '토'];
  const dow = new Date(dStr + 'T12:00:00+09:00').getUTCDay();
  return \`\${Number(dStr.slice(5, 7))}/\${Number(dStr.slice(8, 10))}(\${days[dow]})\`;
}
function renderDateChips(activeDate) {
  const wrap = document.getElementById('vDateChips');
  if (!wrap) return;
  const today = todayKstStr();
  const tomorrow = addKstDays(today, 1);
  const dow = new Date(today + 'T12:00:00+09:00').getUTCDay();
  const satOff = (6 - dow + 7) % 7 || 7;
  const sunOff = (0 - dow + 7) % 7 || 7;
  const satStr = addKstDays(today, satOff);
  const sunStr = addKstDays(today, sunOff);
  const items = [
    { d: today, lbl: \`오늘 \${today.slice(5, 7)}/\${today.slice(8, 10)}\` },
    { d: tomorrow, lbl: \`내일 \${tomorrow.slice(5, 7)}/\${tomorrow.slice(8, 10)}\` },
    { d: satStr, lbl: \`토 \${satStr.slice(5, 7)}/\${satStr.slice(8, 10)}\` },
    { d: sunStr, lbl: \`일 \${sunStr.slice(5, 7)}/\${sunStr.slice(8, 10)}\` }
  ];
  const uniq = [], seen = new Set();
  items.forEach(it => { if (!seen.has(it.d)) { seen.add(it.d); uniq.push(it); } });
  wrap.innerHTML = uniq.map(it => \`<div class="chip \${activeDate === it.d ? 'active' : ''}" data-date="\${it.d}">\${it.lbl}</div>\`).join('');
  wrap.querySelectorAll('.chip').forEach(c => {
    c.addEventListener('click', () => {
      vDateInput.value = c.dataset.date;
      onUserDateChange();
    });
  });
}

function refreshPresetOptions(userDate, keepIfValid = true, keepPicnic = false) {
  const prevVal = presetSelect.value;
  const prevEv = (prevVal !== 'none_today') ? BUNDLE.upcomingEvents[Number(prevVal)] : null;
  const prevStillActive = keepIfValid && prevEv && prevEv.beginDt <= userDate && prevEv.endDt >= userDate;

  const sameDayIdx = [];
  const otherIdx = [];
  BUNDLE.upcomingEvents.forEach((ev, idx) => {
    if (ev.beginDt <= userDate && ev.endDt >= userDate) sameDayIdx.push(idx);
    else otherIdx.push(idx);
  });

  while (presetSelect.options.length > 1) presetSelect.remove(1);
  const tierOrder = idx => {
    const t = classifyArtistGenre(BUNDLE.upcomingEvents[idx]);
    return t === 'broadMega' ? 3 : t === 'idolMega' ? 2 : 1;
  };
  sameDayIdx.sort((a, b) => tierOrder(b) - tierOrder(a));

  const appendOpt = (idx, isToday) => {
    const ev = BUNDLE.upcomingEvents[idx];
    const opt = document.createElement('option');
    opt.value = String(idx);
    const span = ev.beginDt === ev.endDt ? fmtShortDateKor(ev.beginDt) : \`\${ev.beginDt.slice(5).replace('-', '/')}~\${ev.endDt.slice(5).replace('-', '/')}\`;
    opt.textContent = isToday
      ? \`★ 당일 공연 · [\${ev.plc.split('(')[0]}] \${ev.title.slice(0, 28)} (\${span})\`
      : \`[\${span}] \${ev.plc.split('(')[0]} - \${ev.title.slice(0, 28)}\`;
    presetSelect.appendChild(opt);
  };
  sameDayIdx.forEach(i => appendOpt(i, true));
  otherIdx.forEach(i => appendOpt(i, false));

  const badge = document.getElementById('dayEventBadge');
  if (badge) {
    badge.className = 'badge ' + (sameDayIdx.length > 0 ? 'b-warn' : 'b-good');
    badge.textContent = sameDayIdx.length > 0 ? \`🎤 \${fmtShortDateKor(userDate)} 공연 \${sameDayIdx.length}건\` : \`🌿 \${fmtShortDateKor(userDate)} 공연 없음\`;
  }

  if (prevVal === 'none_today' && keepPicnic) {
    presetSelect.value = 'none_today';
  } else if (prevStillActive) {
    presetSelect.value = prevVal;
  } else if (sameDayIdx.length > 0) {
    presetSelect.value = String(sameDayIdx[0]);
  } else {
    presetSelect.value = 'none_today';
  }
}

const initDate = BUNDLE.upcomingEvents.length > 0 ? BUNDLE.upcomingEvents[0].beginDt : todayKstStr();
vDateInput.value = initDate;
refreshPresetOptions(initDate, false);
renderDateChips(initDate);

function bindChips(id, cb) {
  const el = document.getElementById(id);
  el.querySelectorAll('.chip').forEach(c => {
    c.addEventListener('click', () => {
      el.querySelectorAll('.chip').forEach(x => x.classList.remove('active'));
      c.classList.add('active');
      cb(c.dataset);
    });
  });
}
function getChipVal(id, attr) {
  const act = document.querySelector('#' + id + ' .chip.active');
  return act ? act.dataset[attr] : null;
}

const TOTAL_PARK_CAP = 2200; // Official ksponco capacity across East2/South2/North2
const ZONE_META = {
  P5:  { label: 'P5 (북2문·KSPO DOME 앞)', walk: 'KSPO 1분 / 올림픽홀 9분', gate: '북2문', gateKey: 'north2', cap: 180, naverQ: '올림픽공원 P5주차장', addr: '서울 송파구 올림픽로 424 (체조경기장 앞)', fullRateLog: 0.427, lpmDiff: -0.0319, x: 300, y: 84 },
  P6:  { label: 'P6 (동2문·핸드볼경기장)', walk: '핸드볼 2분 / KSPO 5분', gate: '동2문', gateKey: 'east2', cap: 167, naverQ: '올림픽공원 P6주차장', addr: '서울 송파구 올림픽로 424 (핸드볼경기장 앞)', fullRateLog: 0.427, lpmDiff: -0.0242, x: 394, y: 144 },
  P2:  { label: 'P2 (동2문·올림픽홀 지하)', walk: '올림픽홀 1분 / 핸드볼 6분', gate: '동2문', gateKey: 'east2', cap: 330, naverQ: '올림픽공원 P2주차장', addr: '서울 송파구 올림픽로 424 (올림픽홀 지하)', fullRateLog: 0.321, lpmDiff: -0.1344, x: 394, y: 222 },
  P4:  { label: 'P4 (북2·동2·수영장/88호수)', walk: '수영장 2분 / KSPO 7분', gate: '북2문·동2문', gateKey: 'north2', altGateKey: 'east2', altGateName: '동2', cap: 150, naverQ: '올림픽공원 P4주차장', addr: '서울 송파구 올림픽로 424 (올림픽수영장 앞)', fullRateLog: 0.408, lpmDiff: -0.0181, x: 204, y: 112 },
  P7:  { label: 'P7 (남2문·우리금융아트홀)', walk: '아트홀 2분 / 잔디마당 6분', gate: '남2문', gateKey: 'south2', cap: 137, naverQ: '올림픽공원 P7주차장', addr: '서울 송파구 올림픽로 424 (우리금융아트홀)', fullRateLog: 0.405, lpmDiff: -0.0481, x: 256, y: 280 },
  P1A: { label: 'P1A (우회·K-아트홀/장미광장)', walk: 'KSPO 9분 / 장미광장 3분', gate: '평화의문·북2', gateKey: 'west', cap: 300, naverQ: '올림픽공원 P1주차장', addr: '서울 송파구 올림픽로 424 (K-아트홀 앞)', fullRateLog: 0.277, lpmDiff: -0.1723, x: 112, y: 112 },
  P1B: { label: 'P1B (우회·대규모 분산구역)', walk: 'KSPO 10분 / 아트홀 8분', gate: '서·남측', gateKey: 'west', altGateKey: 'south2', altGateName: '남2', cap: 300, naverQ: '올림픽공원 P1주차장', addr: '서울 송파구 올림픽로 424 (평화의광장측)', fullRateLog: 0.280, lpmDiff: -0.1710, x: 112, y: 214 }
};

function naverMapUrl(query) {
  return 'https://map.naver.com/p/search/' + encodeURIComponent(query);
}

function getZoneSeverity(zoneKey, isWeekend, arrMin) {
  const zmReg = REFINED.zoneMatrix && REFINED.zoneMatrix[zoneKey];
  if (!zmReg) return ZONE_META[zoneKey].fullRateLog;
  const tbl = zmReg[isWeekend ? 'wkd' : 'wk'];
  const hr = arrMin / 60;
  // Smooth continuous interpolation across Morning (<12.5), Afternoon (13.5..17.5), Evening (>18.5)
  if (hr <= 12.5) return tbl.M;
  if (hr < 13.5) {
    const w = hr - 12.5;
    return tbl.M * (1 - w) + tbl.A * w;
  }
  if (hr <= 17.5) return tbl.A;
  if (hr < 18.5) {
    const w = hr - 17.5;
    return tbl.A * (1 - w) + tbl.E * w;
  }
  return tbl.E;
}

function estimateZoneAvailability(zoneKey, totalOccupied, venue, isWeekend, isRain, showHour, arrMin) {
  const zm = ZONE_META[zoneKey];
  // Base park occupancy ratio from total 2,200 capacity, modulated by empirical 2025-2026 zone x timeBin x weekend shrinkage severity
  const baseRatio = Math.min(1.0, Math.max(0, totalOccupied / TOTAL_PARK_CAP));
  const avgSev = REFINED.globalSeverityMean || 0.525;
  const cellSev = getZoneSeverity(zoneKey, isWeekend, arrMin);
  let relWeight = 0.72 + (cellSev / avgSev) * 0.34;
  if ((venue === 'broadMega' || venue === 'idolMega') && zoneKey === 'P5') relWeight += 0.10;
  if (venue === 'midsmall' && (zoneKey === 'P6' || zoneKey === 'P2')) relWeight += 0.09;
  if (isRain) relWeight += 0.075; // Model 4 LPM empirical rain full-rate pressure (+7.5%p)
  const zoneOccRatio = Math.min(0.99, Math.max(0.03, baseRatio * relWeight));
  const availCars = Math.max(0, Math.round(zm.cap * (1 - zoneOccRatio)));
  const availPct = +((availCars / zm.cap) * 100).toFixed(1);
  return { cap: zm.cap, availCars, availPct, occPct: +(100 - availPct).toFixed(1) };
}

const ZONE_WALK_MAP = {
  broadMega: { P5: 1, P6: 5, P4: 7, P1A: 9, P1B: 10, P2: 10, P7: 11 },
  idolMega:  { P5: 1, P6: 5, P4: 7, P1A: 9, P1B: 10, P2: 10, P7: 11 },
  midsmall:  { P6: 2, P2: 2, P7: 4, P4: 6, P5: 7, P1A: 9, P1B: 9 },
  none:      { P1A: 3, P4: 3, P2: 4, P6: 4, P5: 5, P7: 5, P1B: 5 }
};

const SPILL_TARGETS = {
  broadMega: { core: 'P5', overflow: ['P4', 'P1A', 'P1B'] },
  idolMega:  { core: 'P5', overflow: ['P4', 'P1A', 'P1B'] },
  midsmall:  { core: 'P6', overflow: ['P7', 'P4', 'P1A'] }
};

/**
 * Evaluates entry-gate queue risk from live trunk road speed/index, parking occupancy, and 15-min pickup turnover.
 */
function assessGateQueue(roadInfo, altRoadInfo, occPct, shortRate) {
  const candidates = [roadInfo, altRoadInfo].filter(Boolean);
  if (!candidates.length) {
    return { level: 'unknown', penalty: 0, roadCircuit: false, bestSpd: null, label: '' };
  }
  const best = candidates.reduce((a, b) => ((b.spd ?? -1) > (a.spd ?? -1) ? b : a));
  const bestSpd = best.spd != null ? Number(best.spd) : null;
  const roadCircuit = !!(bestSpd !== null && bestSpd <= 13);
  if (roadCircuit || best.idx === '정체') {
    return { level: 'blocked', penalty: 6.5, roadCircuit, bestSpd, label: '정체·대기열 경고' };
  }
  if (best.idx === '서행') {
    const queueRisk = (bestSpd !== null && bestSpd <= 20) || occPct >= 72 || shortRate >= 45;
    return {
      level: queueRisk ? 'queue_warn' : 'slow',
      penalty: queueRisk ? 3.5 : 1.5,
      roadCircuit: false,
      bestSpd,
      label: queueRisk ? '진입대기 주의' : '서행'
    };
  }
  return { level: 'smooth', penalty: 0, roadCircuit: false, bestSpd, label: '원활' };
}

function recommendBestZone(venue, totalOccupied, isWeekend, isRain, showHour, arrMin, targetDateStr, shortRate = 30) {
  const walkTbl = ZONE_WALK_MAP[venue] || ZONE_WALK_MAP.none;
  const kstNow = new Date(Date.now() + 9 * 3600 * 1000);
  const nowMin = kstNow.getUTCHours() * 60 + kstNow.getUTCMinutes();
  const useLiveRoad = (targetDateStr === todayKstStr() && Math.abs(arrMin - nowMin) <= 120 && LIVE_BUNDLE && LIVE_BUNDLE.gateRoads);
  const zones = Object.keys(ZONE_META).map(zk => {
    const zm = ZONE_META[zk];
    const av = estimateZoneAvailability(zk, totalOccupied, venue, isWeekend, isRain, showHour, arrMin);
    const roadInfo = LIVE_BUNDLE?.gateRoads?.[zm.gateKey] || null;
    const altRoadInfo = zm.altGateKey ? (LIVE_BUNDLE?.gateRoads?.[zm.altGateKey] || null) : null;
    const qInfo = useLiveRoad
      ? assessGateQueue(roadInfo, altRoadInfo, av.occPct, shortRate)
      : { level: 'unknown', penalty: 0, roadCircuit: false, bestSpd: null, label: '' };
    const latestRep = (LIVE_BUNDLE?.reports || []).filter(rp => rp.zone === zk).slice(-1)[0];
    const blockedByReport = !!(latestRep && latestRep.status === 'full');
    const gateSpeedTxt = qInfo.bestSpd != null ? \`\${qInfo.bestSpd}km/h \${qInfo.label}\` : '';
    return {
      zone: zk, walkMin: walkTbl[zk] || 6, score: (walkTbl[zk] || 6) + qInfo.penalty,
      roadInfo, altRoadInfo, altGateName: zm.altGateName || null,
      queueLevel: qInfo.level, queueLabel: qInfo.label, gateSpeedTxt, bestRoadSpd: qInfo.bestSpd,
      spillAdded: 0, blockedByReport, roadCircuit: qInfo.roadCircuit, allocShare: 0, simAdded: 0,
      postSplitAvail: av.availCars, postSplitPct: av.availPct,
      ...av
    };
  });

  // Core-to-overflow spillover when primary venue lot exceeds 88% occupancy
  const spillRule = SPILL_TARGETS[venue];
  if (spillRule) {
    const coreZ = zones.find(z => z.zone === spillRule.core);
    if (coreZ && coreZ.occPct > 88) {
      const spillCars = Math.round(((coreZ.occPct - 88) / 100) * coreZ.cap * 0.60);
      const ovZones = spillRule.overflow.map(id => zones.find(z => z.zone === id)).filter(Boolean);
      const ovCapSum = ovZones.reduce((s, z) => s + z.cap, 0);
      if (spillCars > 0 && ovCapSum > 0) {
        ovZones.forEach(oz => {
          const share = Math.round(spillCars * (oz.cap / ovCapSum));
          oz.spillAdded = share;
          oz.availCars = Math.max(0, oz.availCars - share);
          oz.availPct = +((oz.availCars / oz.cap) * 100).toFixed(1);
          oz.occPct = +(100 - oz.availPct).toFixed(1);
          oz.postSplitAvail = oz.availCars;
          oz.postSplitPct = oz.availPct;
        });
      }
    }
  }

  // Anti-Herding Weighted Portfolio Allocation + Feedback Penalty + Hysteresis Circuit Breaker
  const safePool = zones.filter(z => !z.blockedByReport && !z.roadCircuit && z.availPct >= 18 && z.availCars >= 25);
  const candPool = safePool.length
    ? safePool
    : zones.filter(z => !z.blockedByReport).sort((a, b) => b.availCars - a.availCars);
  const workingPool = (candPool.length ? candPool : zones.slice()).map(z => {
    const loadPen = z.occPct > 70 ? (z.occPct - 70) * 0.42 : 0;
    const effCost = Math.max(2, z.score + loadPen + (z.roadCircuit ? 8 : 0));
    const wRaw = Math.pow(Math.max(12, z.availCars), 1.15) / Math.pow(effCost, 0.85);
    return { z, wRaw };
  }).sort((a, b) => b.wRaw - a.wRaw);

  const allocTargets = workingPool.slice(0, Math.min(3, workingPool.length)).map(item => item.z);
  const wSum = workingPool.slice(0, allocTargets.length).reduce((s, it) => s + it.wRaw, 0) || 1;
  let shareRem = 100;
  allocTargets.forEach((z, idx) => {
    const share = idx === allocTargets.length - 1
      ? Math.max(0, shareRem)
      : Math.max(10, Math.round((workingPool[idx].wRaw / wSum) * 100));
    shareRem -= share;
    z.allocShare = share;
  });

  // Simulate concentrated 100% single-lot herding vs dispersed proportional split
  const redirectPool = totalOccupied >= 650
    ? Math.min(180, Math.max(25, Math.round((totalOccupied - 600) * 0.14)))
    : 25;
  allocTargets.forEach(z => {
    z.simAdded = Math.round(redirectPool * (z.allocShare / 100));
    z.postSplitAvail = Math.max(0, z.availCars - z.simAdded);
    z.postSplitPct = +((z.postSplitAvail / z.cap) * 100).toFixed(1);
  });
  const top0 = allocTargets[0] || zones[0];
  const runnerUp = allocTargets[1] || zones.find(z => z.zone !== top0.zone) || top0;
  const naiveTopAvail = Math.max(0, top0.availCars - redirectPool);
  const naiveTopPct = +((naiveTopAvail / top0.cap) * 100).toFixed(1);
  const herdingReversalAvoided = allocTargets.length >= 2 && (top0.postSplitPct >= 15) && (naiveTopPct < runnerUp.availPct - 5);

  const liveTrend = LIVE_BUNDLE?.trend15m || LIVE_BUNDLE?.trend30m;
  const surgeLock = !!(useLiveRoad && liveTrend && liveTrend.ratePerHr >= 140 && (TOTAL_PARK_CAP - totalOccupied) <= 500);
  const blockedZones = zones.filter(z => z.blockedByReport || z.roadCircuit).map(z => z.zone);
  const divertToExternal = surgeLock || !safePool.length || (top0.postSplitPct < 15);
  const circuitReason = blockedZones.length
    ? \`\${blockedZones.join('·')} 현장제보·정체 차단\`
    : surgeLock ? \`실시간 급증(+\${liveTrend.ratePerHr}대/h) 서킷브레이커\`
    : divertToExternal ? '내부 분산 한계(<15%) · 외부 잠실공영 우회'
    : '정상 가중 분산';
  const circuitBroken = blockedZones.length > 0 || divertToExternal;

  // Deterministic session dispersion pick + hysteresis stability (prevents 1-min ping-pong)
  let picked = top0;
  let cum = 0;
  for (const z of allocTargets) {
    cum += z.allocShare;
    if (SESSION_SPLIT_SEED < cum) { picked = z; break; }
  }
  const ctxKey = \`\${targetDateStr || ''}|\${venue}|\${Math.floor(arrMin / 30)}\`;
  let hysteresisHeld = false;
  if (LAST_REC_CTX === ctxKey && LAST_REC_ZONE) {
    const prevZ = zones.find(z => z.zone === LAST_REC_ZONE);
    if (prevZ && !prevZ.blockedByReport && !prevZ.roadCircuit && prevZ.availPct >= 18 && (top0.postSplitPct - prevZ.postSplitPct) < 10) {
      picked = prevZ;
      hysteresisHeld = true;
    }
  }
  LAST_REC_CTX = ctxKey;
  LAST_REC_ZONE = picked.zone;

  return {
    best: picked,
    primaryZone: top0,
    zones,
    allocations: allocTargets,
    redirectPool,
    naiveTopPct,
    herdingReversalAvoided,
    divertToExternal,
    circuitBroken,
    circuitReason,
    hysteresisHeld,
    hasComfortable: safePool.length > 0
  };
}

function classifyArtistGenre(ev) {
  const title = (ev.title || '');
  const plc = (ev.plc || '');
  if (plc.includes('KSPO')) {
    if (/조용필|이승철|다비치|박진영|성시경|임영웅|나훈아|심수봉|이문세|김동률|박효신|SG/.test(title)) return 'broadMega';
    return 'idolMega';
  }
  if (plc.includes('핸드볼') || plc.includes('아레나') || plc.includes('올림픽홀')) return 'midsmall';
  return 'midsmall';
}

function parseEvShowHour(tm, dow) {
  let sh = 18;
  const hm = (tm || '').match(/(\\d{1,2})\\s*(?:시|:\\d{2}|PM)/i);
  if (hm) {
    sh = Number(hm[1]);
    if (/오후|PM/i.test(tm) && sh < 12) sh += 12;
  }
  if (dow === 0 && sh >= 18) sh -= 1;
  return Math.min(20, Math.max(11, sh));
}

function getVenueWeight(plc) {
  if (!plc) return 0.15;
  if (plc.includes('KSPO')) return 1.00;
  if (plc.includes('핸드볼') || plc.includes('아레나')) return 0.38;
  if (plc.includes('잔디')) return 0.55;
  if (plc.includes('올림픽홀')) return 0.24;
  return 0.12;
}

function getSelectedScenario() {
  const val = presetSelect.value;
  const userDate = document.getElementById('vDate').value || todayKstStr();
  const dow = new Date(userDate + 'T00:00:00+09:00').getDay();
  const isWeekend = (dow === 0 || dow === 6) ? 1 : 0;
  const tierRank = { none: 0, midsmall: 1, idolMega: 2, broadMega: 3 };
  const sameDayEvents = (BUNDLE.upcomingEvents || [])
    .filter(e => e.beginDt <= userDate && e.endDt >= userDate)
    .map(e => ({ ...e, tier: classifyArtistGenre(e), showHour: parseEvShowHour(e.tm, dow), weight: getVenueWeight(e.plc) }));

  if (val === 'none_today') {
    return {
      title: '일반 공원 나들이 / 피크닉', plc: '공원 전역', date: userDate, showHour: null,
      venue: 'none', chosenTier: 'none', isWeekend, defaultZone: 'P1A',
      sameDayEvents, overlapCount: sameDayEvents.length, secondaryCount: 0, secondaryEvents: []
    };
  }
  const ev = BUNDLE.upcomingEvents[Number(val)];
  const plc = ev.plc;
  let defaultZone = 'P7';
  if (plc.includes('KSPO')) defaultZone = 'P5';
  else if (plc.includes('핸드볼') || plc.includes('아레나')) defaultZone = 'P6';
  else if (plc.includes('올림픽홀')) defaultZone = 'P2';

  const showHour = parseEvShowHour(ev.tm, dow);
  const chosenTier = classifyArtistGenre(ev);
  let effectiveVenue = chosenTier;
  let leadIdx = sameDayEvents.findIndex(se => se.title === ev.title && se.plc === ev.plc);
  if (leadIdx < 0) leadIdx = 0;
  sameDayEvents.forEach((se, idx) => {
    if (tierRank[se.tier] > tierRank[effectiveVenue]) {
      effectiveVenue = se.tier;
      leadIdx = idx;
    }
  });
  const secondaryEvents = sameDayEvents.filter((_, idx) => idx !== leadIdx);
  return {
    title: ev.title, plc, date: userDate, showHour,
    venue: effectiveVenue, chosenTier, isWeekend, defaultZone,
    sameDayEvents, overlapCount: sameDayEvents.length, secondaryCount: Math.max(0, sameDayEvents.length - 1), secondaryEvents
  };
}

// Linear interpolation helper on sorted 15-min array
function interp15m(arr, keyVal, targetVal, fields) {
  if (!arr || arr.length === 0) return null;
  if (targetVal <= arr[0][keyVal]) return { ...arr[0] };
  if (targetVal >= arr[arr.length - 1][keyVal]) return { ...arr[arr.length - 1] };
  for (let i = 0; i < arr.length - 1; i++) {
    const a = arr[i], b = arr[i + 1];
    if (targetVal >= a[keyVal] && targetVal <= b[keyVal]) {
      const span = b[keyVal] - a[keyVal];
      const w = span > 0 ? (targetVal - a[keyVal]) / span : 0;
      const out = {};
      for (const f of fields) {
        const va = a[f], vb = b[f];
        if (va == null && vb == null) out[f] = null;
        else if (va == null) out[f] = vb;
        else if (vb == null) out[f] = va;
        else out[f] = va + (vb - va) * w;
      }
      return out;
    }
  }
  return { ...arr[0] };
}

function getSelfLearnOffset(venue, isWeekend, arrMin) {
  const offs = LIVE_BUNDLE?.selfLearning?.slotOffsets;
  if (!offs) return 0;
  const reg = venue === 'none' ? 'none' : venue;
  const s0 = Math.min(1350, Math.max(480, Math.floor(arrMin / 15) * 15));
  const s1 = Math.min(1350, s0 + 15);
  const v0 = offs[\`\${reg}_\${isWeekend}_\${s0}\`]?.offset;
  const v1 = offs[\`\${reg}_\${isWeekend}_\${s1}\`]?.offset;
  if (v0 == null && v1 == null) return 0;
  if (v0 != null && v1 != null && s1 !== s0) {
    const t = (arrMin - s0) / 15;
    return v0 * (1 - t) + v1 * t;
  }
  return v0 ?? v1 ?? 0;
}

function applyLogitSaturation(baseOcc, adjDelta) {
  if (!adjDelta) return baseOcc;
  const p0 = Math.min(0.985, Math.max(0.02, baseOcc / TOTAL_PARK_CAP));
  const z0 = Math.log(p0 / (1 - p0));
  const tangentScale = Math.max(180, TOTAL_PARK_CAP * p0 * (1 - p0));
  const dz = Math.max(-2.2, Math.min(2.2, adjDelta / tangentScale));
  return TOTAL_PARK_CAP / (1 + Math.exp(-(z0 + dz)));
}

function estimateOccAndTurn(venue, isRain, showHour, arrMin, monthNum, isWeekend, targetDateStr, applyNowcast = true, extraOverlap = 0) {
  const dp = interp15m(BUNDLE.dayProfiles15m, 'min', arrMin, ['wkd_occ', 'wkd_std', 'wkd_short', 'idol_occ', 'idol_std', 'idol_short', 'broad_occ', 'broad_std', 'broad_short', 'mid_occ', 'mid_std', 'mid_short']);
  const relMin = showHour != null ? (arrMin - showHour * 60) : null;
  const es = (relMin !== null && relMin >= -360 && relMin <= 240)
    ? interp15m(BUNDLE.eventStudy15m, 'relMin', relMin, ['idol_occ', 'idol_std', 'idol_short', 'broad_occ', 'broad_std', 'broad_short', 'mid_occ', 'mid_std', 'mid_short'])
    : null;

  const baseWkd = dp ? dp.wkd_occ : 550;
  const mRelJuly = (REFINED.monthVsJuly && REFINED.monthVsJuly[monthNum]) ? REFINED.monthVsJuly[monthNum] : 1.0;
  let occ = baseWkd;
  let std = dp ? dp.wkd_std : 80;
  let shortRate = dp ? dp.wkd_short : 35;
  let maeBand = BUNDLE.accuracyMetrics.Weekday_MAE;

  if (venue === 'broadMega') {
    const rawConcert = (es && es.broad_occ != null) ? es.broad_occ : (dp ? dp.broad_occ : 1100);
    std = (es && es.broad_std != null) ? es.broad_std : (dp ? dp.broad_std : 150);
    shortRate = (es && es.broad_short != null) ? es.broad_short : (dp ? dp.broad_short : 45);
    const delta = Math.max(0, rawConcert - baseWkd);
    // Apply damped 3-yr seasonality only to baseline park visitors, leaving concert crowd invariant
    occ = baseWkd * (1 + (mRelJuly - 1) * 0.35) + delta;
    maeBand = BUNDLE.accuracyMetrics.KSPO_Day_MAE;
    if (isRain) shortRate += 1.79; // Model 3 empirical rain effect (+1.79%p*)
  } else if (venue === 'idolMega') {
    const rawConcert = (es && es.idol_occ != null) ? es.idol_occ : (dp ? dp.idol_occ : 750);
    std = (es && es.idol_std != null) ? es.idol_std : (dp ? dp.idol_std : 120);
    shortRate = (es && es.idol_short != null) ? es.idol_short : (dp ? dp.idol_short : 44);
    const delta = Math.max(0, rawConcert - baseWkd);
    occ = baseWkd * (1 + (mRelJuly - 1) * 0.35) + delta;
    maeBand = BUNDLE.accuracyMetrics.KSPO_Day_MAE;
    if (isRain) shortRate += 1.79;
  } else if (venue === 'midsmall') {
    const rawConcert = (es && es.mid_occ != null) ? es.mid_occ : (dp ? dp.mid_occ : 600);
    std = (es && es.mid_std != null) ? es.mid_std : (dp ? dp.mid_std : 100);
    shortRate = (es && es.mid_short != null) ? es.mid_short : (dp ? dp.mid_short : 40);
    const delta = Math.max(0, rawConcert - baseWkd);
    occ = baseWkd * (1 + (mRelJuly - 1) * 0.45) + delta;
    maeBand = BUNDLE.accuracyMetrics.MAE;
    if (isRain) shortRate += 1.79;
  } else {
    // Non-concert: empirical 2025-2026 weekend surge (+28%, p<0.00001***) x 2025 weekend diurnal curve shape + 3-yr monthly baseline (p=0.0108*) + rain (-6.3%, p=0.013*)
    let wkdShape = 1.0;
    if (isWeekend && REFINED.wkdShapeRatio2025) {
      const hrF = Math.min(22, Math.max(8, arrMin / 60));
      const h0 = Math.floor(hrF), h1 = Math.min(22, h0 + 1), fw = hrF - h0;
      const r0 = REFINED.wkdShapeRatio2025[h0] ?? 1.0, r1 = REFINED.wkdShapeRatio2025[h1] ?? r0;
      wkdShape = r0 * (1 - fw) + r1 * fw;
    }
    const wkdLift = isWeekend ? 1.28 * wkdShape : 1.0;
    const baseSeason = 1 + (mRelJuly - 1) * 0.50;
    occ = baseWkd * wkdLift * baseSeason;
    if (isRain) { occ *= 0.937; shortRate += 1.79; }
  }

  const baseOcc = occ;
  let adjDelta = 0;

  // Capacity-weighted multi-venue effective inflow index (per-show relative time T ± dt)
  const secEvents = Array.isArray(extraOverlap) ? extraOverlap : null;
  const extraCount = secEvents ? secEvents.length : Number(extraOverlap || 0);
  if (extraCount > 0 && venue !== 'none') {
    if (secEvents) {
      let weightedAdd = 0;
      secEvents.forEach(se => {
        const sRel = se.showHour != null ? (arrMin - se.showHour * 60) : 0;
        const prox = Math.max(0.18, 1 - Math.abs(sRel) / 280);
        weightedAdd += (se.weight || 0.25) * 260 * prox;
      });
      adjDelta += Math.min(320, weightedAdd);
    } else {
      const prox = relMin !== null ? Math.max(0.2, 1 - Math.abs(relMin) / 300) : ((arrMin >= 720 && arrMin <= 1200) ? 0.8 : 0.3);
      adjDelta += Math.min(240, extraCount * 95) * prox;
    }
    maeBand = Math.max(maeBand, 115);
  }

  // Autonomous Empirical Bayes Self-Learning offset from server's accumulated live history
  const learnedDelta = getSelfLearnOffset(venue, isWeekend, arrMin);
  if (learnedDelta) adjDelta += learnedDelta;

  // Real-time 15-min smoothed residual + overnight baseline alignment + exponential decay (tau=120m)
  let nowcastShift = 0, velShift = 0, nowcastApplied = false;
  const rawAnchorObs = LIVE_BUNDLE?.avgParking15m ?? LIVE_PARKING_SUM;
  const obShift = LIVE_BUNDLE?.selfLearning?.overnightBaseline || 0;
  const anchorObs = rawAnchorObs != null ? Math.max(40, rawAnchorObs - obShift) : null;
  if (applyNowcast && targetDateStr && targetDateStr === todayKstStr() && anchorObs != null) {
    const kstNow = new Date(Date.now() + 9 * 3600 * 1000);
    const nowMin = Math.min(1350, Math.max(480, kstNow.getUTCHours() * 60 + kstNow.getUTCMinutes()));
    const baseNow = estimateOccAndTurn(venue, isRain, showHour, nowMin, monthNum, isWeekend, targetDateStr, false, extraOverlap);
    const leadMin = arrMin - nowMin;
    const diffMin = Math.abs(leadMin);
    const decay = Math.exp(-diffMin / 120);
    nowcastShift = (anchorObs - baseNow.occ) * decay;
    const trObj = LIVE_BUNDLE?.trend15m || LIVE_BUNDLE?.trend30m;
    if (leadMin > 0 && leadMin <= 120 && trObj && trObj.ratePerHr != null) {
      const rawVel = trObj.ratePerHr * (leadMin / 60) * 0.30;
      velShift = Math.max(-160, Math.min(200, rawVel)) * Math.exp(-leadMin / 45);
    }
    if (diffMin <= 180 && (Math.abs(nowcastShift) >= 5 || Math.abs(velShift) >= 5)) {
      adjDelta += nowcastShift + velShift;
      nowcastApplied = true;
    }
  }

  occ = Math.min(2180, Math.max(40, applyLogitSaturation(baseOcc, adjDelta)));
  const band = Math.max(maeBand, std || 0);
  const consOcc = Math.min(2195, Math.round(occ + 1.04 * band));
  const consAvail = Math.max(0, 2200 - consOcc);

  return {
    occ: Math.round(occ),
    low: Math.max(0, Math.round(occ - band)),
    high: Math.min(2200, Math.round(occ + band)),
    consOcc,
    consAvail,
    maeBand: Math.round(maeBand),
    learnedDelta: Math.round(learnedDelta),
    nowcastApplied,
    nowcastShift: Math.round(nowcastShift + velShift),
    shortRate: Math.min(85, Math.max(10, +shortRate.toFixed(1)))
  };
}

function calcZoneProb(zoneKey, venue, isWeekend, isRain, showHour, arrMin) {
  const zm = ZONE_META[zoneKey];
  // 2025 KCISA-merged LPM (N=669, R2=20.43%, F=11.99***):
  // Intercept=-0.0865, aud_1000=+0.0100**, isWeekend=+0.2988***, isRain=+0.0750, isAfternoon=+0.2918***
  const estAud1000 = venue === 'broadMega' ? 15 : venue === 'idolMega' ? 12 : venue === 'midsmall' ? 4 : 0;
  const aftWeight = (arrMin >= 780 && arrMin <= 1080) ? 1 : 0;
  const lpm25 = { P1A: -0.1855, P1B: -0.1938, P2: -0.1506, P4: -0.0389, P5: -0.0532, P6: -0.0368, P7: -0.0541 };
  let prob = -0.0865 + estAud1000 * 0.0100 + isWeekend * 0.2988 + isRain * 0.0750 + aftWeight * 0.2918 + (lpm25[zoneKey] ?? zm.lpmDiff);
  return Math.min(0.95, Math.max(0.05, prob));
}

function renderParkMap(selectedZone, venue, isWeekend, isRain, showHour, arrMin, recInfo) {
  const bestZ = recInfo.best.zone;
  const zMap = {};
  recInfo.zones.forEach(z => { zMap[z.zone] = z; });
  const selInfo = zMap[selectedZone];
  const needsDivert = selectedZone !== bestZ && selInfo.availPct < 20;
  const zoneColor = availPct => availPct >= 35 ? '#10b981' : availPct >= 15 ? '#f59e0b' : '#ef4444';
  const destHighlight = (venue === 'broadMega' || venue === 'idolMega') ? 'KSPO' : venue === 'midsmall' ? '핸드볼·올림픽홀' : '';

  const nodesSvg = Object.entries(ZONE_META).map(([k, zm]) => {
    const zEst = zMap[k];
    const col = zoneColor(zEst.availPct);
    const isSel = k === selectedZone;
    const isBest = k === bestZ;
    const barW = Math.round(72 * Math.max(0.06, Math.min(1, zEst.availPct / 100)));
    const recHalo = isBest
      ? \`<rect x="-47" y="-25" width="94" height="50" rx="11" fill="none" stroke="#2563EB" stroke-width="2" stroke-dasharray="4,2"/>\`
      : '';
    return \`
      <g class="zone-node" data-zone="\${k}" transform="translate(\${zm.x}, \${zm.y})">
        \${recHalo}
        <rect x="-44" y="-22" width="88" height="44" rx="9" fill="#ffffff" stroke="\${col}" stroke-width="\${isSel ? 2.8 : 1.7}"/>
        <rect x="-44" y="-22" width="88" height="44" rx="9" fill="\${col}" fill-opacity="\${isSel ? 0.16 : 0.06}"/>
        <text x="0" y="-5" fill="#191F28" font-size="11.5" font-weight="800" text-anchor="middle">\${k}\${isBest ? ' ★추천' : ''}</text>
        <text x="0" y="9" fill="#4E5968" font-size="9" font-weight="600" text-anchor="middle">~\${zEst.availCars}대 (\${Math.round(zEst.availPct)}%)</text>
        <rect x="-36" y="14" width="72" height="3.5" rx="2" fill="#E5E8EB"/>
        <rect x="-36" y="14" width="\${barW}" height="3.5" rx="2" fill="\${col}"/>
      </g>\`;
  }).join('');

  const gr = LIVE_BUNDLE?.gateRoads || {};
  const gateCoords = { north2: { x: 268, y: 34 }, east2: { x: 454, y: 184 }, south2: { x: 256, y: 318 }, west: { x: 64, y: 170 } };
  const gBadge = (label, info, x, y, w = 84) => {
    const col = !info ? '#0284c7' : info.idx === '정체' ? '#dc2626' : info.idx === '서행' ? '#d97706' : '#059669';
    const txt = info ? \`\${label} \${Math.round(info.spd)}k\` : label;
    return \`<g><rect x="\${x}" y="\${y}" width="\${w}" height="21" rx="6" fill="\${col}" stroke="#ffffff" stroke-width="1.5"/><text x="\${x + w / 2}" y="\${y + 14}" fill="#fff" font-size="9.5" font-weight="800" text-anchor="middle">\${txt}</text></g>\`;
  };

  const bz = ZONE_META[bestZ], sz = ZONE_META[selectedZone];
  const bestGatePt = gateCoords[bz.gateKey] || gateCoords.north2;
  const entryPath = \`<path d="M \${bestGatePt.x} \${bestGatePt.y} Q \${(bestGatePt.x + bz.x)/2} \${(bestGatePt.y + bz.y)/2} \${bz.x} \${bz.y}" fill="none" stroke="#059669" stroke-width="2.2" stroke-dasharray="4,3" opacity="0.85"/>\`;

  const midX = (sz.x + bz.x) / 2, midY = Math.min(sz.y, bz.y) - 26;
  const divertArrow = needsDivert ? \`
    <path d="M \${sz.x} \${sz.y} Q \${midX} \${midY} \${bz.x} \${bz.y}" fill="none" stroke="#d97706" stroke-width="2.5" stroke-dasharray="5,4"/>
    <circle cx="\${bz.x}" cy="\${bz.y}" r="4.5" fill="#d97706"/>
    <text x="\${midX}" y="\${Math.max(22, midY - 4)}" fill="#b45309" font-size="10" font-weight="800" text-anchor="middle">우회 추천: \${bestZ} (~\${zMap[bestZ].availCars}대)</text>
  \` : '';

  document.getElementById('parkMapWrap').innerHTML = \`
    <svg viewBox="0 0 520 350">
      <!-- External Road Ring -->
      <rect x="46" y="24" width="428" height="304" rx="34" fill="none" stroke="#cbd5e1" stroke-width="10"/>
      <text x="260" y="13" fill="#475569" font-size="9" font-weight="700" text-anchor="middle">강동대로 · 올림픽대로 방면 (북)</text>
      <text x="260" y="344" fill="#475569" font-size="9" font-weight="700" text-anchor="middle">위례성대로 · 방이동 방면 (남)</text>
      <text x="16" y="182" fill="#475569" font-size="9" font-weight="700" text-anchor="middle" transform="rotate(-90 16 182)">올림픽로 · 잠실 방면 (서)</text>
      <text x="506" y="182" fill="#475569" font-size="9" font-weight="700" text-anchor="middle" transform="rotate(90 506 182)">양재대로 · 둔촌 방면 (동)</text>

      <!-- Olympic Park Campus & Green Zone -->
      <rect x="64" y="34" width="390" height="284" rx="28" fill="#ffffff" stroke="#94a3b8" stroke-width="1.6"/>
      <ellipse cx="182" cy="176" rx="70" ry="42" fill="#ecfdf5" stroke="#6ee7b7" stroke-dasharray="4,3"/>
      <text x="182" y="172" fill="#047857" font-size="8.5" font-weight="800" text-anchor="middle">🌿 88잔디 · 몽촌토성</text>
      <text x="182" y="185" fill="#059669" font-size="7.5" font-weight="600" text-anchor="middle">나홀로나무 · 호수</text>

      <!-- Internal Park Ring Road -->
      <rect x="112" y="84" width="282" height="196" rx="36" fill="none" stroke="#cbd5e1" stroke-width="2" stroke-dasharray="6,4"/>

      <!-- Destination Venues -->
      <rect x="242" y="136" width="98" height="30" rx="8" fill="\${destHighlight==='KSPO'?'#fef2f2':'#f1f5f9'}" stroke="\${destHighlight==='KSPO'?'#dc2626':'#94a3b8'}" stroke-width="1.6"/>
      <text x="291" y="155" fill="\${destHighlight==='KSPO'?'#991b1b':'#0f172a'}" font-size="10.5" font-weight="800" text-anchor="middle">🏟️ KSPO DOME</text>

      <rect x="242" y="178" width="98" height="24" rx="6" fill="\${destHighlight==='핸드볼·올림픽홀'?'#eff6ff':'#f1f5f9'}" stroke="\${destHighlight==='핸드볼·올림픽홀'?'#0284c7':'#94a3b8'}"/>
      <text x="291" y="194" fill="#1e293b" font-size="9.5" font-weight="700" text-anchor="middle">핸드볼 · 올림픽홀</text>

      <rect x="202" y="216" width="96" height="24" rx="6" fill="\${destHighlight==='우리금융아트홀'?'#eff6ff':'#f1f5f9'}" stroke="\${destHighlight==='우리금융아트홀'?'#0284c7':'#94a3b8'}"/>
      <text x="250" y="232" fill="#1e293b" font-size="9" font-weight="700" text-anchor="middle">우리금융아트홀</text>

      <!-- Live Gate Badges -->
      \${gBadge('북2문', gr.north2, 226, 22, 84)}
      \${gBadge('동2문', gr.east2, 412, 173, 82)}
      \${gBadge('남2문', gr.south2, 214, 307, 84)}
      \${gBadge('평화의문·서', gr.west, 26, 160, 88)}

      <!-- Subway Stations + Walking Hints -->
      <line x1="426" y1="286" x2="340" y2="196" stroke="#6366f1" stroke-width="1.5" stroke-dasharray="3,3" opacity="0.7"/>
      <rect x="394" y="274" width="114" height="30" rx="7" fill="#eef2ff" stroke="#6366f1"/>
      <text x="451" y="287" fill="#312e81" font-size="9.5" font-weight="800" text-anchor="middle">🚇 올림픽공원역</text>
      <text x="451" y="299" fill="#4338ca" font-size="8" font-weight="600" text-anchor="middle">5·9호선 (도보 5~8분)</text>

      <rect x="26" y="34" width="104" height="30" rx="7" fill="#f5f3ff" stroke="#8b5cf6"/>
      <text x="78" y="47" fill="#4c1d95" font-size="9.5" font-weight="800" text-anchor="middle">🚇 몽촌토성역</text>
      <text x="78" y="59" fill="#6d28d9" font-size="8" font-weight="600" text-anchor="middle">8호선 (도보 20분)</text>

      <rect x="26" y="274" width="108" height="30" rx="7" fill="#eef2ff" stroke="#6366f1"/>
      <text x="80" y="287" fill="#312e81" font-size="9.5" font-weight="800" text-anchor="middle">🚇 한성백제역</text>
      <text x="80" y="299" fill="#4338ca" font-size="8" font-weight="600" text-anchor="middle">9호선 (도보 15분)</text>

      \${entryPath}\${divertArrow}\${nodesSvg}
    </svg>
    <div style="display:flex; justify-content:space-between; flex-wrap:wrap; gap:6px; font-size:0.74rem; color:var(--muted); margin-top:8px;">
      <span>* 구역 클릭 시 추천 동선·네이버지도 즉시 연동</span>
      <span>테두리: 🟢여유(35%+) 🟡보통(15~34%) 🔴혼잡(&lt;15%) · 파란점선: ★추천 · ┈ 진입동선</span>
    </div>\`;

  document.querySelectorAll('.zone-node').forEach(el => {
    el.addEventListener('click', () => {
      document.getElementById('vZone').value = el.dataset.zone;
      renderVisitor();
    });
  });
}

function fmtMin(m) {
  const hh = Math.floor(m / 60), mm = m % 60;
  return \`\${String(hh).padStart(2, '0')}:\${String(mm).padStart(2, '0')}\`;
}

function getOccPercentileLabel(occ, monthNum = 7) {
  const p = BUNDLE.occPercentiles;
  const mRel = (REFINED.monthVsJuly && REFINED.monthVsJuly[monthNum]) ? REFINED.monthVsJuly[monthNum] : 1.0;
  const mult = 1 + (mRel - 1) * 0.40;
  if (occ >= p.p99 * mult) return '초포화 경보 (계절보정 상위 1%)';
  if (occ >= p.p95 * mult) return '혼잡 경보 (계절보정 상위 5%)';
  if (occ >= p.p90 * mult) return '혼잡 주의 (계절보정 상위 10%)';
  if (occ >= p.p75 * mult) return '다소 혼잡 (상위 25%)';
  if (occ >= p.p50 * mult) return '보통 (평시 중앙값 이상)';
  return '여유 (평시 이하)';
}

function renderTimingChips(isConcert, showHour) {
  const container = document.getElementById('vTimingChips');
  if (!isConcert) {
    const slots = [
      { min: 600, label: '오전 10시' },
      { min: 720, label: '점심 12시' },
      { min: 840, label: '오후 2시' },
      { min: 960, label: '오후 4시' },
      { min: 1080, label: '저녁 6시' }
    ];
    container.innerHTML = slots.map(s => \`<div class="chip \${arriveMin === s.min ? 'active' : ''}" data-abs="\${s.min}">\${s.label}</div>\`).join('');
  } else {
    const relMin = arriveMin - showHour * 60;
    const offsets = [
      { off: -180, label: '3시간 전' },
      { off: -120, label: '2시간 전' },
      { off: -60, label: '1시간 전' },
      { off: -30, label: '30분 전' },
      { off: 0, label: '시작 직전' }
    ];
    container.innerHTML = offsets.map(o => \`<div class="chip \${relMin === o.off ? 'active' : ''}" data-offset="\${o.off}">\${o.label}</div>\`).join('');
  }
  container.querySelectorAll('.chip').forEach(c => {
    c.addEventListener('click', () => {
      if (c.dataset.abs !== undefined) arriveMin = Number(c.dataset.abs);
      else arriveMin = Math.min(1350, Math.max(480, showHour * 60 + Number(c.dataset.offset)));
      renderVisitor();
    });
  });
}

function renderVisitor() {
  const sc = getSelectedScenario();
  const activeVenue = sc.venue;
  const zone = document.getElementById('vZone').value;
  const weatherMode = getChipVal('vWeatherMode', 'val') || 'auto';
  const useSeason = false;
  const monthNum = Number(sc.date.slice(5, 7));

  document.getElementById('vArriveMin').value = arriveMin;
  document.getElementById('vArriveTimeLbl').textContent = fmtMin(arriveMin);

  const relMin = sc.showHour != null ? (arriveMin - sc.showHour * 60) : 0;
  if (activeVenue !== 'none' && sc.showHour != null) {
    const absM = Math.abs(relMin);
    const hPart = Math.floor(absM / 60), mPart = absM % 60;
    const spanTxt = (hPart ? hPart + '시간 ' : '') + (mPart ? mPart + '분 ' : '');
    document.getElementById('vRelLbl').textContent = relMin === 0 ? '(공연 정각)' : relMin < 0 ? \`(공연 \${spanTxt}전)\` : \`(시작 \${spanTxt}후)\`;
  } else {
    document.getElementById('vRelLbl').textContent = sc.isWeekend ? '(주말 나들이)' : '(평일 나들이)';
  }

  renderTimingChips(activeVenue !== 'none', sc.showHour || 14);

  const hrFloor = Math.floor(arriveMin / 60), hrCeil = Math.min(23, hrFloor + 1), frac = (arriveMin % 60) / 60;
  const fcA = FORECAST_MAP.get(\`\${sc.date}T\${String(hrFloor).padStart(2, '0')}:00\`);
  const fcB = FORECAST_MAP.get(\`\${sc.date}T\${String(hrCeil).padStart(2, '0')}:00\`) || fcA;
  let fcIsRain = false, tempC = 12;
  if (fcA) {
    const info = wmoToLabel(frac >= 0.5 && fcB ? fcB.code : fcA.code);
    const interpTemp = +(fcA.temp + ((fcB ? fcB.temp : fcA.temp) - fcA.temp) * frac).toFixed(1);
    const interpPop = Math.round(fcA.pop + ((fcB ? fcB.pop : fcA.pop) - fcA.pop) * frac);
    const interpPrecip = +(fcA.precip + ((fcB ? fcB.precip : fcA.precip) - fcA.precip) * frac).toFixed(1);
    fcIsRain = info.rainy || interpPrecip > 0.1 || interpPop >= 40;
    tempC = interpTemp;
    if (weatherMode === 'rain') {
      document.getElementById('forecastDetail').innerHTML = \`\${sc.date} \${fmtMin(arriveMin)} · 🌧️ <strong>수동 우천 적용</strong> (예보: \${info.text} \${interpTemp}°C)\`;
    } else if (weatherMode === 'dry') {
      document.getElementById('forecastDetail').innerHTML = \`\${sc.date} \${fmtMin(arriveMin)} · ☀️ <strong>수동 맑음 적용</strong> (예보: \${info.text} \${interpTemp}°C)\`;
    } else {
      document.getElementById('forecastDetail').innerHTML = \`\${sc.date} \${fmtMin(arriveMin)} · \${info.icon} <strong>\${interpTemp}°C</strong> · \${info.text} (강수확률 \${interpPop}%)\`;
    }
  } else {
    document.getElementById('forecastDetail').textContent = weatherMode === 'rain'
      ? \`\${sc.date} \${fmtMin(arriveMin)} · 🌧️ 수동 우천 적용 (예보 범위 외)\`
      : weatherMode === 'dry'
      ? \`\${sc.date} \${fmtMin(arriveMin)} · ☀️ 수동 맑음 적용 (예보 범위 외)\`
      : \`\${sc.date} \${fmtMin(arriveMin)} · 14일 예보 범위 외\`;
  }
  const isRain = weatherMode === 'rain' ? 1 : weatherMode === 'dry' ? 0 : (fcIsRain ? 1 : 0);
  const wBox = document.getElementById('heroWeatherBox');
  if (wBox) {
    wBox.style.borderColor = weatherMode !== 'auto' ? (isRain ? '#93C5FD' : '#FDE68A') : 'var(--border)';
    wBox.style.background = weatherMode === 'rain' ? '#EFF6FF' : weatherMode === 'dry' ? '#FFFBEB' : 'var(--bg-card)';
  }

  const advEl = document.getElementById('weatherAdvice');
  if (isRain) advEl.textContent = activeVenue === 'none' ? '☔ 비 반영: 일반 나들이 주차 -6.3% 감소 · 구역 혼잡압력 +7.5%p' : '☔ 비 반영: 공연객 비이탈 · 15분 회차 +1.8%p · LPM 구역만차압력 +7.5%p';
  else if (tempC <= 8) advEl.textContent = '🧥 쌀쌀함(' + tempC + '°C) · 야외 대기 시 겉옷 챙기세요';
  else if (tempC >= 28) advEl.textContent = '🥤 더위(' + tempC + '°C) · 생수 지참(음수대 18개소)';
  else advEl.textContent = '👍 야외 이동 쾌적한 날씨';

  const est = estimateOccAndTurn(activeVenue, isRain, sc.showHour, arriveMin, monthNum, sc.isWeekend, sc.date, true, sc.secondaryEvents || sc.secondaryCount || 0);
  const recInfo = recommendBestZone(activeVenue, est.occ, sc.isWeekend, isRain, sc.showHour, arriveMin, sc.date, est.shortRate);
  const bestZone = recInfo.best;
  const bestMeta = ZONE_META[bestZone.zone];
  const selZoneInfo = recInfo.zones.find(z => z.zone === zone) || bestZone;
  const highOccWarn = (est.occ >= 1650 || est.consAvail <= 280);
  const transitRec = (est.occ >= 1200 || (activeVenue === 'broadMega' && est.occ >= 950) || bestZone.availPct < 15 || highOccWarn);
  const pctLabel = getOccPercentileLabel(est.occ, monthNum);
  const overlapTag = (activeVenue !== 'none' && sc.overlapCount >= 2) ? \` · 공연 \${sc.overlapCount}건 동시 개최\` : '';
  const escalatedNote = (activeVenue !== 'none' && sc.chosenTier && activeVenue !== sc.chosenTier)
    ? \` · 타 공연장 대형 중첩: \${sc.sameDayEvents.map(e => e.plc.split('(')[0]).slice(0, 3).join('+')}\`
    : (activeVenue !== 'none' && sc.overlapCount >= 2)
    ? \` · 동시 개최 \${sc.overlapCount}건: \${sc.sameDayEvents.map(e => fmtShowTitle(e.title, 22)).slice(0, 3).join(', ')}\`
    : (activeVenue === 'none' && sc.overlapCount > 0)
    ? \` ※ 참고: 선택한 날짜에 공원 내 공연 \${sc.overlapCount}건이 예정되어 실제 혼잡이 더 높을 수 있습니다.\`
    : '';
  const rainDesc = isRain ? (activeVenue === 'none' ? ' · ☔ 우천 일반 -6.3% 반영' : ' · ☔ 우천 회차+1.8%p · 구역만차+7.5%p 반영') : '';
  const consNote = (highOccWarn ? \` · 🛡 하위15% 보장여유: \${est.consAvail.toLocaleString()}대\` : '') + rainDesc;

  const hero = document.getElementById('heroCard');
  hero.className = 'hero-card';
  if (est.occ >= 1200 || (activeVenue === 'broadMega' && est.occ >= 950)) {
    hero.classList.add('danger');
    document.getElementById('heroBadge').textContent = \`🚨 주차 포화 · \${pctLabel}\${overlapTag}\`;
    document.getElementById('heroTitle').textContent = \`지하철(5·9호선) 최우선 · 자차 시 \${bestZone.zone} 추천\`;
    document.getElementById('heroDesc').textContent = activeVenue === 'broadMega'
      ? \`\${fmtMin(arriveMin)} 예상 체류 \${est.occ.toLocaleString()}대 · 대중·성인 팬층 자차 집중\${escalatedNote}\${consNote}\`
      : \`\${fmtMin(arriveMin)} 예상 체류 \${est.occ.toLocaleString()}대 (\${est.low.toLocaleString()}~\${est.high.toLocaleString()}대)\${escalatedNote}\${consNote}\`;
  } else if (selZoneInfo.availPct < 25 || est.occ >= 850) {
    hero.classList.add('warn');
    document.getElementById('heroBadge').textContent = \`⚠️ 혼잡 주의 · \${pctLabel}\${overlapTag}\`;
    document.getElementById('heroTitle').textContent = zone === bestZone.zone
      ? \`\${zone} 주차 권장 (여유 \${selZoneInfo.availCars}대 · \${selZoneInfo.availPct}%)\`
      : \`\${bestZone.zone} 주차 추천 (여유 \${bestZone.availCars}대 · \${bestZone.availPct}%)\`;
    document.getElementById('heroDesc').textContent = activeVenue === 'idolMega'
      ? \`\${fmtMin(arriveMin)} 예상 체류 \${est.occ.toLocaleString()}대 · K-POP 회차(픽업) 비중 높아 게이트 진입 서행\${escalatedNote}\${consNote}\`
      : \`\${fmtMin(arriveMin)} 예상 체류 \${est.occ.toLocaleString()}대 · \${bestMeta.gate} 방면 진입 권장\${escalatedNote}\${consNote}\`;
  } else {
    hero.classList.add('good');
    document.getElementById('heroBadge').textContent = \`✅ 비교적 여유 · \${pctLabel}\${overlapTag}\`;
    document.getElementById('heroTitle').textContent = \`\${bestMeta.gate} → \${bestZone.zone} 직진 추천 (여유 \${bestZone.availCars}대)\`;
    document.getElementById('heroDesc').textContent = \`\${fmtMin(arriveMin)} 전체 예상 체류 \${est.occ.toLocaleString()}대 · 선택하신 \${zone} 약 \${selZoneInfo.availCars}대(\${selZoneInfo.availPct}%) 여유\${escalatedNote}\`;
  }

  // Instant Best Parking Recommendation Banner + Anti-Herding Weighted Dispersion Portfolio
  const bannerEl = document.getElementById('bestParkBanner');
  bannerEl.className = 'rec-banner' + (transitRec || recInfo.divertToExternal ? ' transit' : '');
  const splitTxt = (recInfo.allocations || []).map(a => \`\${a.zone} \${a.allocShare}%\`).join(' · ');
  const splitColors = ['#059669', '#0284c7', '#6366f1'];
  const splitBarHtml = (recInfo.allocations || []).map((a, idx) =>
    \`<div class="split-seg" style="width:\${a.allocShare}%; background:\${splitColors[idx % splitColors.length]};" title="\${a.zone} \${a.allocShare}% 배분"></div>\`
  ).join('');
  const jLotInfo = LIVE_BUNDLE?.jamsilLot;
  const extMsg = jLotInfo ? \`잠실역 공영(실시간 \${jLotInfo.avail}대)\` : '잠실역 공영(357면)';
  const herdGuardMsg = recInfo.divertToExternal
    ? \`🚨 <strong>서킷브레이커 작동:</strong> 동시 유입(+\${recInfo.redirectPool}대 가정) 반영 시 내부 구역 전체 포화(&lt;15%) → <strong>\${extMsg} · 방이동·지하철 외부 분산 전환</strong>\`
    : recInfo.herdingReversalAvoided
    ? \`⚖️ <strong>쏠림 역전 방지:</strong> 100% 단일 추천 시 \${recInfo.primaryZone.zone} 여유가 \${recInfo.naiveTopPct}%로 역전되나, 가중 분산(+\${recInfo.redirectPool}대 기준)으로 <strong>\${recInfo.primaryZone.postSplitPct}%</strong> 유지\`
    : \`⚖️ <strong>쏠림 방지 자동 분산:</strong> \${splitTxt} (서킷브레이커: \${recInfo.circuitBroken ? '⚠️ ' + recInfo.circuitReason : '정상'})\`;
  const queueWarnZones = (recInfo.zones || []).filter(z => z.queueLevel === 'queue_warn' || z.queueLevel === 'blocked');
  const avoidedGates = [...new Set(queueWarnZones.filter(z => z.zone !== bestZone.zone).map(z => ZONE_META[z.zone].gate))];
  const queueAlertNote = (bestZone.queueLevel === 'queue_warn' || bestZone.queueLevel === 'blocked')
    ? \`<div style="margin-top:5px; font-size:0.75rem; color:#92400e; background:#fffbeb; border:1px solid #fde68a; border-radius:7px; padding:4px 8px;">⏳ <strong>진입 대기열 주의:</strong> 내부 빈자리(\${bestZone.postSplitAvail}대)와 별개로 \${bestMeta.gate} 진입로(\${bestZone.gateSpeedTxt})가 느려 차단기 앞 대기가 생길 수 있습니다. (간선도로 링크 기준 · 현장 체감은 아래 제보 버튼으로 보완)</div>\`
    : avoidedGates.length
    ? \`<div style="margin-top:5px; font-size:0.75rem; color:#1e40af; background:#eff6ff; border:1px solid #bfdbfe; border-radius:7px; padding:4px 8px;">🚦 <strong>진입 정체·대기열 회피:</strong> \${avoidedGates.slice(0, 2).join('·')} 방면 도로 서행/정체 반영 → 상대적으로 원활한 <strong>\${bestMeta.gate}</strong> 측 우선 배정</div>\`
    : '';
  const bannerHead = (transitRec || recInfo.divertToExternal)
    ? \`<strong>🚇 지하철 · 외부 \${extMsg} 최우선</strong> · 잔여 시 내부 대안: <strong style="color:#047857;">\${bestZone.zone} (\${bestMeta.gate})</strong>\`
    : \`<strong>⭐ 세션 분산 배정: <span style="color:#047857;">\${bestZone.zone} (\${bestMeta.label.replace(/^[^ ]+ /, '')})</span></strong>\`;
  const subAvailMsg = recInfo.divertToExternal
    ? \`\${fmtMin(arriveMin)} 내부 잔여(배분전 \${bestZone.availCars}대 · 배분후 \${bestZone.postSplitAvail}대) · 외부 환승 강력 권장\`
    : \`\${fmtMin(arriveMin)} 예상 <strong>\${bestZone.postSplitAvail}대 여유 (\${bestZone.postSplitPct}%, 배분후)</strong> · 도보 약 \${bestZone.walkMin}분 · \${bestMeta.addr}\`;
  bannerEl.innerHTML = \`
    <div style="font-size:0.88rem; line-height:1.45; flex:1; min-width:250px;">
      \${bannerHead}<br/>
      <span style="color:#334155; font-size:0.82rem;">\${subAvailMsg}</span>
      <div style="margin-top:6px; font-size:0.76rem; color:#1e293b;">\${herdGuardMsg}\${recInfo.divertToExternal ? '' : ' · 배분비율: <strong>' + splitTxt + '</strong>'}</div>
      \${queueAlertNote}
      <div class="split-bar">\${splitBarHtml}</div>
    </div>
    <div style="display:flex; gap:8px; flex-wrap:wrap; align-items:center;">
      \${zone !== bestZone.zone ? \`<button type="button" id="btnSelectBestZone" class="btn-mini">🎯 \${bestZone.zone} 선택</button>\` : ''}
      <a href="\${naverMapUrl(recInfo.divertToExternal ? '잠실역 공영주차장' : bestMeta.naverQ)}" target="_blank" rel="noopener noreferrer" class="btn-mini rec">📍 \${recInfo.divertToExternal ? '잠실공영 지도 ↗' : bestZone.zone + ' 네이버지도 바로가기 ↗'}</a>
    </div>\`;
  const btnBestSel = document.getElementById('btnSelectBestZone');
  if (btnBestSel) {
    btnBestSel.addEventListener('click', () => {
      document.getElementById('vZone').value = bestZone.zone;
      renderVisitor();
    });
  }

  // Inline Off-Park Plan B Recommendation Strip (surfaced immediately above the fold on saturation alerts)
  const heroPlanB = document.getElementById('heroPlanBInline');
  if (heroPlanB) {
    if (transitRec || highOccWarn || est.occ >= 1200) {
      const jLot = LIVE_BUNDLE?.jamsilLot;
      const jamStat = jLot ? \`실시간 \${jLot.avail}대 빈자리\` : '357면 · 8호선·버스 5분';
      heroPlanB.style.display = 'flex';
      heroPlanB.style.cssText = 'display:flex; flex-wrap:wrap; justify-content:space-between; align-items:center; gap:8px; margin-top:10px; padding:11px 14px; border-radius:12px; background:var(--danger-bg); border:1px solid #FECDD3; color:var(--danger-text); font-size:0.83rem;';
      heroPlanB.innerHTML = \`
        <div>
          <strong>🚨 포화 시 공원 밖 '플랜 B' 공영주차장:</strong>
          <span class="badge b-good" style="margin-left:4px;">잠실역 공영(시) · \${jamStat}</span>
          <span class="badge" style="background:#fff; color:var(--text-sub); border:1px solid var(--border); margin-left:4px;">방이동 공영(131면·토/휴일 무료)</span>
        </div>
        <div style="display:flex; gap:6px; flex-wrap:wrap;">
          <a href="https://map.naver.com/p/search/%EC%9E%A0%EC%8B%A4%EC%97%AD%20%EA%B3%B5%EC%98%81%EC%A3%BC%EC%B0%A8%EC%9E%A5" target="_blank" rel="noopener noreferrer" class="btn-mini rec">📍 잠실공영 지도 ↗</a>
          <a href="#planBSection" class="btn-mini">대체주차 5곳 보기 ↓</a>
        </div>\`;
    } else {
      heroPlanB.style.display = 'none';
      heroPlanB.innerHTML = '';
    }
  }

  // Real-Time Gate Roads & Flow Speed Strip
  const gateBar = document.getElementById('gateTrafficBar');
  if (gateBar) {
    const gr = LIVE_BUNDLE?.gateRoads;
    const roadChip = (lbl, info) => {
      if (!info) return \`<span class="badge" style="background:#f1f5f9; color:#475569; border:1px solid #cbd5e1;">\${lbl} 조회중</span>\`;
      const cls = info.idx === '정체' ? 'b-danger' : info.idx === '서행' ? 'b-warn' : 'b-good';
      return \`<span class="badge \${cls}">\${lbl} \${info.spd}km/h (\${info.idx})</span>\`;
    };
    const tr = LIVE_BUNDLE?.trend30m || LIVE_BUNDLE?.trend15m;
    const trendChip = tr
      ? \`<span class="badge \${tr.ratePerHr > 80 ? 'b-danger' : tr.ratePerHr < -50 ? 'b-good' : 'b-warn'}">실시간 유입 \${tr.ratePerHr >= 0 ? '+' : ''}\${tr.ratePerHr}대/h (\${tr.spanMin}분)</span>\`
      : \`<span class="badge" style="background:#eff6ff; color:#0369a1; border:1px solid #bae6fd;">1분 수집 가동 중</span>\`;
    const crChip = LIVE_BUNDLE?.crowd
      ? \`<span style="color:#334155;">👥 체류인구 <strong>\${LIVE_BUNDLE.crowd.min.toLocaleString()}~\${LIVE_BUNDLE.crowd.max.toLocaleString()}명</strong>(\${LIVE_BUNDLE.crowd.lvl} · 40~60대 \${LIVE_BUNDLE.crowd.age4060}%)</span>\`
      : '';
    const staleBadge = (LIVE_BUNDLE?.staleMin > 15)
      ? \`<span class="badge b-warn">⏱ 센서 갱신 지연 \${LIVE_BUNDLE.staleMin}분</span>\`
      : '';
    const curOccPctNow = Math.round(((LIVE_PARKING_SUM != null ? computeNowParkState(LIVE_PARKING_SUM, LIVE_BUNDLE?.selfLearning?.overnightBaseline || 0).netUsed : est.occ) / TOTAL_PARK_CAP) * 100);
    const slowGates = [
      ['북2', gr?.north2], ['동2', gr?.east2], ['남2', gr?.south2], ['서·남4', gr?.west]
    ].filter(([, inf]) => {
      const q = assessGateQueue(inf, null, curOccPctNow, est.shortRate);
      return q.level === 'blocked' || q.level === 'queue_warn';
    }).map(([n]) => n);
    const queueChip = slowGates.length
      ? \`<span class="badge b-warn" title="빈자리가 있어도 간선도로 서행·정체 시 게이트 앞 진입 대기열이 발생할 수 있습니다 (짧은 차단기 대기열은 현장제보로 보완)">⏳ \${slowGates.join('·')} 진입대기줄 주의</span>\`
      : '';
    const outBadge = (LIVE_BUNDLE?.outliersFiltered > 0)
      ? \`<span class="badge b-good">🛡 이상치 \${LIVE_BUNDLE.outliersFiltered}건 보정</span>\`
      : '';
    gateBar.innerHTML = \`
      <strong style="color:#0f172a;">🚦 게이트 진입도로:</strong>
      \${roadChip('북2문(강동대로)', gr?.north2)}
      \${roadChip('동2문(양재대로)', gr?.east2)}
      \${roadChip('남2문(위례성대로)', gr?.south2)}
      \${roadChip('평화의문·남4', gr?.west)}
      \${queueChip}
      \${trendChip}
      \${staleBadge}
      \${outBadge}
      \${crChip}
    \`;
  }

  const jamsilEl = document.getElementById('jamsilLiveItem');
  if (jamsilEl) {
    jamsilEl.style.boxShadow = highOccWarn ? '0 0 0 2px rgba(248,113,113,0.75)' : 'none';
  }

  // Update Naver Map link & address hint
  const zmSel = ZONE_META[zone];
  document.getElementById('btnNaverMap').href = naverMapUrl(zmSel.naverQ);
  document.getElementById('btnNaverMap').textContent = \`📍 \${zone} 네이버지도 열기\`;
  document.getElementById('zoneAddrHint').textContent = \`\${zmSel.addr} · \${zmSel.naverQ}\`;

  // 1) Current park total availability (aligned identically with top live badge via computeNowParkState)
  const obNow = LIVE_BUNDLE?.selfLearning?.overnightBaseline || 0;
  if (LIVE_PARKING_SUM != null) {
    const st = computeNowParkState(LIVE_PARKING_SUM, obNow);
    document.getElementById('feelNowAvail').textContent = \`\${st.availTotal.toLocaleString()}대 (\${st.availPct}%)\`;
    document.getElementById('feelNowSub').textContent = obNow > 0
      ? \`API 원시 \${st.raw.toLocaleString()}대 - 야간기저 \${obNow.toLocaleString()}대 → 당일 실유동 \${st.netUsed.toLocaleString()}대\`
      : \`현재 \${st.raw.toLocaleString()} / 2,200대 주차 중\`;
  } else {
    document.getElementById('feelNowAvail').textContent = '조회 중...';
    document.getElementById('feelNowSub').textContent = '정원 2,200대 기준';
  }

  // 2) Arrival time expected park availability (Model prediction + Quantile P15)
  const arrAvail = Math.max(0, TOTAL_PARK_CAP - est.occ);
  const arrPct = ((arrAvail / TOTAL_PARK_CAP) * 100).toFixed(1);
  document.getElementById('feelWait').textContent = \`\${arrAvail.toLocaleString()}대 (\${arrPct}%)\`;
  const nowcastNote = est.nowcastApplied ? \` · 📡 실시간 보정 \${est.nowcastShift >= 0 ? '+' : ''}\${est.nowcastShift}대\` : '';
  const slNote = Math.abs(est.learnedDelta || 0) >= 10 ? \` · 🧠 자가학습 \${est.learnedDelta >= 0 ? '+' : ''}\${est.learnedDelta}대\` : '';
  const consSub = highOccWarn ? \` · 🛡 하위15% 보장 \${est.consAvail.toLocaleString()}대\` : '';
  document.getElementById('feelWaitSub').textContent = \`예상 체류 \${est.occ.toLocaleString()}대 · \${zone} 약 \${selZoneInfo.availCars}대(\${selZoneInfo.availPct}%)\${consSub}\${slNote}\${nowcastNote}\`;

  const turnLabel = est.shortRate >= 50 ? '매우 높음 (2대 중 1대)' : est.shortRate >= 40 ? '높음' : '보통';
  document.getElementById('feelTurn').textContent = pctLabel;
  document.getElementById('feelTurnSub').textContent = \`15분 내 회차 \${est.shortRate}% (\${turnLabel})\`;

  document.getElementById('feelRoute').textContent = (transitRec || recInfo.divertToExternal) ? \`🚇 지하철 · 잠실공영 우회\` : \`🅿️ \${bestZone.zone} 분산배정\`;
  document.getElementById('feelRouteSub').textContent = recInfo.divertToExternal
    ? \`서킷브레이커 작동 · 내부잔여 \${bestZone.zone}(\${bestZone.availCars}대)보다 외부 환승 유리\`
    : \`\${bestZone.zone} 배분(\${bestZone.allocShare || 100}%) 후 여유 \${bestZone.postSplitAvail ?? bestZone.availCars}대 · 도보 \${bestZone.walkMin}분\`;

  // Render Per-Zone Current vs Arrival Capacity Table with Visual Bars
  const nowTotalUsed = LIVE_PARKING_SUM != null ? Math.max(40, LIVE_PARKING_SUM - obNow) : 550;
  const kstNowObj = new Date(Date.now() + 9 * 3600 * 1000);
  const nowKstMin = kstNowObj.getUTCHours() * 60 + kstNowObj.getUTCMinutes();
  const nowKstDow = kstNowObj.getUTCDay();
  const nowIsWeekend = (nowKstDow === 0 || nowKstDow === 6) ? 1 : 0;
  const availBarColor = pct => pct >= 35 ? '#10b981' : pct >= 15 ? '#f59e0b' : '#ef4444';
  const zRows = Object.keys(ZONE_META).map(zk => {
    const zInfo = ZONE_META[zk];
    const curZ = estimateZoneAvailability(zk, nowTotalUsed, 'none', nowIsWeekend, 0, 14, nowKstMin);
    const arrZ = recInfo.zones.find(z => z.zone === zk);
    const cBadge = curZ.availPct < 15 ? 'b-danger' : curZ.availPct < 35 ? 'b-warn' : 'b-good';
    const aBadge = arrZ.availPct < 15 ? 'b-danger' : arrZ.availPct < 35 ? 'b-warn' : 'b-good';
    const isSel = zk === zone;
    const isBest = zk === bestZone.zone;
    const rInfo = arrZ.roadInfo;
    const altNote = arrZ.altRoadInfo
      ? \`<div style="font-size:0.69rem; color:var(--muted); margin-top:2px;">우회 \${arrZ.altGateName} \${arrZ.altRoadInfo.spd}k (\${arrZ.altRoadInfo.idx})</div>\`
      : '';
    const qNote = arrZ.queueLevel === 'queue_warn'
      ? \`<div style="font-size:0.68rem; color:#b45309; font-weight:700; margin-top:2px;">⏳ 진입대기 주의</div>\`
      : arrZ.queueLevel === 'blocked'
      ? \`<div style="font-size:0.68rem; color:#dc2626; font-weight:700; margin-top:2px;">🚨 정체·대기 경고</div>\`
      : '';
    const rBadge = rInfo
      ? \`<span class="badge \${rInfo.idx === '정체' ? 'b-danger' : rInfo.idx === '서행' ? 'b-warn' : 'b-good'}">\${rInfo.spd}km/h \${rInfo.idx}</span>\${altNote}\${qNote}\`
      : \`<span style="color:var(--muted); font-size:0.75rem;">대기</span>\`;
    const latestRep = (LIVE_BUNDLE?.reports || []).filter(rp => rp.zone === zk).slice(-1)[0];
    const repTag = latestRep
      ? \` <span class="badge \${latestRep.status === 'full' ? 'b-danger' : latestRep.status === 'busy' ? 'b-warn' : 'b-good'}">제보:\${latestRep.status === 'full' ? '만차' : latestRep.status === 'busy' ? '혼잡' : '원활'}(\${latestRep.kst})</span>\`
      : '';
    const statusBadge = arrZ.blockedByReport
      ? \`<span class="badge b-danger">⛔ 제보만차 차단</span>\`
      : arrZ.roadCircuit
      ? \`<span class="badge b-danger">⛔ 진입정체 우회</span>\`
      : isBest
      ? \`<span class="badge b-good">⭐ 세션배정 (\${arrZ.allocShare}%)</span>\`
      : arrZ.allocShare > 0
      ? \`<span class="badge b-good">⚖️ 분산배정 \${arrZ.allocShare}%</span>\`
      : arrZ.availPct >= 35 ? \`<span class="badge b-good">🟢 여유</span>\`
      : arrZ.availPct >= 15 ? \`<span class="badge b-warn">🟡 보통</span>\`
      : \`<span class="badge b-danger">🔴 혼잡</span>\`;
    const rowBg = isBest ? 'background:rgba(16,185,129,0.10);' : isSel ? 'background:rgba(56,189,248,0.10);' : '';
    const spillBadge = arrZ.spillAdded > 0
      ? \` <span style="color:#b45309; font-size:0.72rem; font-weight:700;">(풍선효과 +\${arrZ.spillAdded}대)</span>\`
      : '';
    return \`<tr style="\${rowBg}">
      <td>
        <a href="\${naverMapUrl(zInfo.naverQ)}" target="_blank" rel="noopener noreferrer" style="color:#0284c7; font-weight:700; text-decoration:none;">📍 \${zk}</a>
        <span style="color:var(--muted); font-size:0.75rem;">(\${zInfo.gate})</span>
        \${isBest ? '<span style="color:#059669; font-size:0.74rem; font-weight:800; margin-left:4px;">★추천</span>' : ''}\${repTag}
      </td>
      <td class="num">\${zInfo.cap}대</td>
      <td class="num">\${rBadge}</td>
      <td class="num">
        <div class="avail-wrap">
          <span class="badge \${cBadge}">약 \${curZ.availCars}대 (\${curZ.availPct}% 추정)</span>
          <div class="avail-bar"><div class="avail-fill" style="width:\${curZ.availPct}%; background:\${availBarColor(curZ.availPct)};"></div></div>
        </div>
      </td>
      <td class="num">
        <div class="avail-wrap">
          <span class="badge \${aBadge}">약 \${arrZ.availCars}대 (\${arrZ.availPct}% 추정)\${spillBadge}</span>
          <div class="avail-bar lg"><div class="avail-fill" style="width:\${arrZ.availPct}%; background:\${availBarColor(arrZ.availPct)};"></div></div>
        </div>
      </td>
      <td class="num">\${statusBadge} <span style="color:var(--muted); font-size:0.74rem;">도보 \${arrZ.walkMin}분</span></td>
      <td><a href="\${naverMapUrl(zInfo.naverQ)}" target="_blank" rel="noopener noreferrer" class="btn-mini rec" style="padding:4px 9px; font-size:0.74rem; border-radius:7px;">지도 ↗</a></td>
    </tr>\`;
  }).join('');
  document.getElementById('tblZoneAvailability').innerHTML = \`
    <thead>
      <tr>
        <th>주차구역 (클릭 시 네이버지도)</th>
        <th class="num">정원</th>
        <th class="num">진입도로 (실측)</th>
        <th class="num">현재 추정 (센서 X)</th>
        <th class="num">\${fmtMin(arriveMin)} 도착 예상 (추정)</th>
        <th class="num">상태 · 추천</th>
        <th>길찾기</th>
      </tr>
    </thead>
    <tbody>\${zRows}</tbody>\`;

  // Continuous 15-min curve SVG with prediction band [low, high]
  const slots = [];
  for (let m = 480; m <= 1350; m += 15) {
    slots.push({ m, ...estimateOccAndTurn(activeVenue, isRain, sc.showHour, m, monthNum, sc.isWeekend, sc.date, true) });
  }
  const cw = 820, ch = 140, pL = 42, pR = 14, pT = 14, pB = 22;
  const pw = cw - pL - pR, ph = ch - pT - pB;
  const maxY = Math.max(1600, ...slots.map(s => s.high));
  const cx = m => pL + ((m - 480) / (1350 - 480)) * pw;
  const cy = v => pT + ph - (v / maxY) * ph;
  const linePath = slots.map((s, i) => (i === 0 ? 'M' : 'L') + cx(s.m).toFixed(1) + ',' + cy(s.occ).toFixed(1)).join(' ');
  const bandPath = slots.map((s, i) => (i === 0 ? 'M' : 'L') + cx(s.m).toFixed(1) + ',' + cy(s.high).toFixed(1)).join(' ') + ' '
    + slots.slice().reverse().map(s => 'L' + cx(s.m).toFixed(1) + ',' + cy(s.low).toFixed(1)).join(' ') + ' Z';
  let cGrid = '';
  const stepY = maxY > 2000 ? 700 : 500;
  for (let v = 0; v <= maxY; v += stepY) {
    cGrid += \`<line x1="\${pL}" y1="\${cy(v)}" x2="\${cw - pR}" y2="\${cy(v)}" stroke="#e2e8f0"/>\`;
    cGrid += \`<text x="\${pL - 5}" y="\${cy(v) + 3}" fill="#64748b" font-size="9.5" text-anchor="end">\${v}</text>\`;
  }
  for (let hr = 8; hr <= 22; hr += 2) {
    cGrid += \`<text x="\${cx(hr * 60)}" y="\${ch - 6}" fill="#64748b" font-size="9.5" text-anchor="middle">\${hr}시</text>\`;
  }
  document.getElementById('continuousCurveWrap').innerHTML = \`
    <svg viewBox="0 0 \${cw} \${ch}">
      \${cGrid}
      <line x1="\${pL}" y1="\${cy(951)}" x2="\${cw - pR}" y2="\${cy(951)}" stroke="#dc2626" stroke-dasharray="4,4" stroke-width="1.2"/>
      <text x="\${pL + 6}" y="\${cy(951) - 4}" fill="#dc2626" font-size="9" font-weight="700" text-anchor="start" style="paint-order:stroke; stroke:#ffffff; stroke-width:3px; stroke-linejoin:round;">혼잡 경계 기준선 (2024.07 상위 5%, 951대)</text>
      <path d="\${bandPath}" fill="rgba(2, 132, 199, 0.14)"/>
      <path d="\${linePath}" fill="none" stroke="#0284c7" stroke-width="2.6"/>
      <line x1="\${cx(arriveMin)}" y1="\${pT}" x2="\${cx(arriveMin)}" y2="\${pT + ph}" stroke="#d97706" stroke-width="1.6" stroke-dasharray="3,2"/>
      <circle cx="\${cx(arriveMin)}" cy="\${cy(est.occ)}" r="5" fill="#d97706" stroke="#ffffff" stroke-width="2"/>
      <text x="\${Math.min(cw - 75, Math.max(pL + 75, cx(arriveMin)))}" y="\${Math.max(pT + 10, cy(est.occ) - 8)}" fill="#b45309" font-size="10" font-weight="800" text-anchor="middle">\${fmtMin(arriveMin)} (\${est.occ}대)</text>
    </svg>\`;

  const endHr = Math.min(23, sc.showHour + 3);
  const tlItems = activeVenue === 'none' ? [
    { cls: '', time: fmtMin(arriveMin), title: '공원 도착 및 주차', desc: \`\${ZONE_META[zone].label} 이용 (\${isRain ? '비로 일반 방문 -6.3% 감소 경향' : '일반 나들이'})\` },
    { cls: '', time: '이용 중', title: '잔디·산책 시설 확인', desc: '88잔디마당 등은 11월~5월 잔디 통제기간인지 아래 안내에서 확인하세요.' },
    { cls: '', time: '22:00 / 24:00', title: '공원 운영 마감', desc: '일반 도보 05~22시(평화의광장 24시), 차량 06~22시 입차 가능.' }
  ] : [
    { cls: 'good', time: \`\${Math.max(8, sc.showHour - 3)}:00 이전\`, title: '🚗 자차 진입 골든타임 마감', desc: '대형 공연 기준 2시간 전(T-2h)부터 시간당 737~911대 수준의 입차가 시작됩니다.' },
    { cls: 'warn', time: \`\${sc.showHour - 1}:00 ~ \${sc.showHour - 1}:30\`, title: activeVenue === 'broadMega' ? '🚨 자차 주차 대혼잡 (최대 2,000대+)' : '⚠️ 입구 드롭오프·회차 병목 정점 (회차 56%)', desc: activeVenue === 'broadMega' ? '대중·성인 팬층 공연은 자차 집중으로 주차장 포화가 심합니다.' : '아이돌형 공연은 체류 대수 대비 픽업·배웅(15분 내 회차)이 급증합니다.' },
    { cls: '', time: \`\${sc.showHour}:00\`, title: \`🎤 \${fmtShowTitle(sc.title, 28)} 시작\`, desc: \`장소: \${sc.plc} · 분실물 문의: 평화의광장 안내센터(02-2180-3564)\` },
    { cls: 'danger', time: \`\${endHr - 1}:30 ~ \${endHr}:00\`, title: '🚨 종료 직후 출차·개찰구 혼잡 회피', desc: '실측 출차 피크(755대/h, 픽업 회차 61%). 지하철은 한성백제역(9호선, 15분)·몽촌토성역(8호선, 20분) 도보 우회를 권장합니다.' }
  ];
  document.getElementById('showTimeline').innerHTML = tlItems.map(t => \`
    <li class="\${t.cls}"><div class="tl-time">\${t.time}</div><div class="tl-title">\${t.title}</div><div class="tl-desc">\${t.desc}</div></li>\`).join('');

  renderParkMap(zone, activeVenue, sc.isWeekend, isRain, sc.showHour, arriveMin, recInfo);
  renderReturnView(sc, est, isRain, relMin);
}

function renderReturnView(sc, est, isRain, relMin) {
  const pane = document.getElementById('visitorReturnPane');
  const hint = document.getElementById('returnPhaseHint');
  const isConcert = sc.venue !== 'none' && sc.showHour != null;
  if (hint) hint.style.display = (isConcert && relMin >= 90) ? 'inline-block' : 'none';
  if (!pane) return;

  const gr = LIVE_BUNDLE?.gateRoads || {};
  const jLot = LIVE_BUNDLE?.jamsilLot;
  const es3 = (BUNDLE.eventStudy || []).find(d => d.relHour === 3) || { mega_outflow: 755.3, mega_shortTurnPct: 58.2, mid_shortTurnPct: 70.2 };
  const es4 = (BUNDLE.eventStudy || []).find(d => d.relHour === 4) || { mega_outflow: 359.0, mega_shortTurnPct: 61.3 };
  const delayDropPct = Math.round((1 - (es4.mega_outflow / es3.mega_outflow)) * 100);

  // Weighted 3-station return dispersion (prevents everyone funneling into Olympic Park Station)
  const jamEast = (gr.east2 && gr.east2.idx === '정체') ? 10 : 0;
  const jamWest = (gr.west && gr.west.idx === '정체') ? 8 : 0;
  let wOl = Math.max(20, (isConcert ? 35 : 42) - jamEast);
  let wHb = Math.max(20, 35 - jamWest + Math.round(jamEast * 0.6));
  let wMc = Math.max(15, 100 - wOl - wHb);

  // External Pickup Zone split (prohibits looping inside P4/P5 when pickup turnover hits 58%+)
  const wPickWest = (gr.west && gr.west.idx === '정체') ? 25 : 45;
  const wPickSouth = (gr.south2 && gr.south2.idx === '정체') ? 20 : 35;
  const wPickJamsil = 100 - wPickWest - wPickSouth;

  const winStart = isConcert ? Math.min(23, sc.showHour + 2) : 17;
  const winEnd = isConcert ? Math.min(23, sc.showHour + 3) : 20;
  const delayTime = isConcert ? \`\${winEnd}:00 ~ \${winEnd}:30\` : '18:30 이후';
  const badgeTxt = isConcert
    ? \`🚨 종료 직후 출차·회차 충돌 경보 (시작 \${sc.showHour}:00 → 예상 종료창 \${winStart}:00~\${winEnd}:30)\`
    : '🌿 일반 나들이 귀가·출차 분산 가이드 (22시 차량 통제 유의)';

  const gBadge = (nm, info) => !info
    ? \`<span class="badge" style="background:#f1f5f9; color:#475569; border:1px solid #cbd5e1;">\${nm} 대기</span>\`
    : \`<span class="badge \${info.idx === '정체' ? 'b-danger' : info.idx === '서행' ? 'b-warn' : 'b-good'}">\${nm} \${info.spd}km/h (\${info.idx})</span>\`;

  pane.innerHTML = \`
    <div class="hero-card \${isConcert ? 'warn' : 'good'}" style="margin-bottom:14px;">
      <div class="hero-top">
        <div>
          <span class="hero-badge">\${badgeTxt}</span>
          <h2 class="hero-title">\${isConcert ? \`공연 후 귀가 분산: 즉시 출차 대신 +30분 대기 · 3개역 분산 (\${wOl}/\${wHb}/\${wMc}%)\` : '평시 귀가: 몽촌토성·한성백제·올림픽공원역 균형 이용'}</h2>
          <p class="hero-desc">\${isConcert
            ? \`실측 이벤트 스터디 기준 종료 구간(T+3h)에 <strong>출차 \${es3.mega_outflow}대/h</strong>와 <strong>15분 픽업 회차 \${es3.mega_shortTurnPct}%</strong>(중·소형 공연 \${es3.mid_shortTurnPct}%)가 정면 충돌합니다. <em>※ 공연 러닝타임·앵콜에 따라 종료 시각이 ±30분 변동되므로 구간 기준으로 안내합니다.</em>\`
            : '평상시 차량 입차는 22:00까지, 평화의광장·만남의광장 도보 개방은 24:00까지입니다(야간 대형행사 시 출차 탄력 운영).'}</p>
        </div>
        <div class="weather-box">
          <strong>⚖️ 쏠림 방지 지하철 배분</strong><br/>
          <span>올팍(5·9) \${wOl}% · 한성백제(9) \${wHb}% · 몽촌토성(8) \${wMc}%</span>
          <div class="split-bar">
            <div class="split-seg" style="width:\${wOl}%; background:#ef4444;"></div>
            <div class="split-seg" style="width:\${wHb}%; background:#0284c7;"></div>
            <div class="split-seg" style="width:\${wMc}%; background:#059669;"></div>
          </div>
        </div>
      </div>

      <div class="feel-grid">
        <div class="feel-item">
          <div class="f-lbl">종료 직후 출차 (T+3h 실측)</div>
          <div class="f-val" style="color:var(--danger);">\${es3.mega_outflow}대/h</div>
          <div class="f-sub">단기 픽업 회차율 \${es3.mega_shortTurnPct}% 충돌</div>
        </div>
        <div class="feel-item is-live">
          <div class="f-lbl">+35분 지연 출차 (T+4h 실측)</div>
          <div class="f-val" style="color:var(--good);">\${es4.mega_outflow}대/h (-\${delayDropPct}%)</div>
          <div class="f-sub">\${delayTime} 출차 시 출차부하 절반 이하</div>
        </div>
        <div class="feel-item">
          <div class="f-lbl">픽업(마중) 차량 외부 분리</div>
          <div class="f-val">남4문·한성백제 \${wPickWest}%</div>
          <div class="f-sub">원내 P4·P5 진입 시 양방향 교착</div>
        </div>
        <div class="feel-item">
          <div class="f-lbl">대중교통 쏠림 방지 1순위</div>
          <div class="f-val">한성백제·몽촌토성</div>
          <div class="f-sub">도보 15~20분 · 개찰구 대기 회피</div>
        </div>
      </div>
    </div>

    <div class="grid-2-eq">
      <div class="card">
        <h2>🚘 자차 출차 · 픽업(마중) 차량 분산 컨트롤</h2>
        <div class="note-box" style="margin-top:0; margin-bottom:10px;">
          <strong>🚦 실시간 출차 외곽 도로 소통:</strong> \${gBadge('북2문', gr.north2)} \${gBadge('동2문', gr.east2)} \${gBadge('남2문', gr.south2)} \${gBadge('평화의문·남4', gr.west)}
        </div>
        <div class="alt-list">
          <div class="alt-item" style="border-color:#fca5a5; background:#fef2f2;">
            <div>
              <strong>⛔ 원내 마중(픽업) 진입 자제 · +35분 지연 출차 권장</strong>
              <small>T+3h 15분 회차 비율 \${es3.mega_shortTurnPct}%(중·소형 공연 \${es3.mid_shortTurnPct}%)로 마중 차량 유입 시 P4·P5 원내 순환로가 즉시 마비됩니다.</small>
            </div>
            <span class="alt-tag" style="color:#b91c1c; background:#fee2e2; border-color:#fecaca;">출차 -\${delayDropPct}%</span>
          </div>
          <div class="alt-item">
            <div>
              <strong>📍 픽업 존 A (\${wPickWest}% 배분) · 남4문 한성백제역 2번출구 앞</strong>
              <small>올림픽로 변 정차 대기 용이 · 9호선 이용객 동시 픽업 최적</small>
            </div>
            <a href="\${naverMapUrl('한성백제역 2번출구')}" target="_blank" rel="noopener noreferrer" class="alt-tag" style="text-decoration:none;">지도 ↗</a>
          </div>
          <div class="alt-item">
            <div>
              <strong>📍 픽업 존 B (\${wPickSouth}% 배분) · 남2문 위례성대로 / 몽촌토성역 1번출구</strong>
              <small>방이동·위례성대로 방면 귀가 차량 분리</small>
            </div>
            <a href="\${naverMapUrl('몽촌토성역 1번출구')}" target="_blank" rel="noopener noreferrer" class="alt-tag" style="text-decoration:none;">지도 ↗</a>
          </div>
          <div class="alt-item">
            <div>
              <strong>📍 픽업 존 C (\${wPickJamsil}% 배분) · 잠실역 공영(\${jLot ? '실시간 ' + jLot.avail + '대 여유' : '357면'}) 회차 대기</strong>
              <small>8호선·버스 1~2정거장 이동 후 픽업 시 공원 정체 100% 회피</small>
            </div>
            <a href="\${naverMapUrl('잠실역 공영주차장')}" target="_blank" rel="noopener noreferrer" class="alt-tag" style="text-decoration:none;">지도 ↗</a>
          </div>
        </div>
      </div>

      <div class="card">
        <h2>🚇 지하철 3개역 · 출입문별 심야버스 가중 분산 (공단 FAQ 연동)</h2>
        <div class="alt-list">
          <div class="alt-item">
            <div>
              <strong>🚇 올림픽공원역 (5·9호선) · 배분 \${wOl}% [동2문]</strong>
              <small>도보 5~8분(가장 가까우나 개찰구 대기 길어 35% 이하 분산 권장) · 버스 3214·3220·3319·3412·3413·6300·30·30-5</small>
            </div>
            <span class="alt-tag" style="color:#b91c1c; background:#fef2f2; border-color:#fecaca;">인원 \${wOl}%</span>
          </div>
          <div class="alt-item" style="border-color:#93c5fd; background:#eff6ff;">
            <div>
              <strong>🚇 한성백제역 (9호선 2번출구) · 배분 \${wHb}% [남4문]</strong>
              <small>도보 약 15분 · 강남·여의도 방면 9호선 쾌적 승차 · 버스 3412·3413·30·30-5·35</small>
            </div>
            <span class="alt-tag">추천 \${wHb}%</span>
          </div>
          <div class="alt-item" style="border-color:#6ee7b7; background:#ecfdf5;">
            <div>
              <strong>🚇 몽촌토성역 (8호선 1번출구) · 배분 \${wMc}% [평화의광장]</strong>
              <small>도보 약 20분 · 잠실·천호·판교 방면 8호선 대기 없음 · 버스 340·3412·3413 + 올림픽회관 심야버스 <strong>N-34</strong> (340·341·351)</small>
            </div>
            <span class="alt-tag" style="color:#047857; background:#d1fae5; border-color:#6ee7b7;">원활 \${wMc}%</span>
          </div>
        </div>
        <div class="note-box">
          <strong>⏰ 야간 운영·분실물 안내 (공단 FAQ 49건 반영):</strong> 공원 차량 일반 출입은 <code>06~22시</code>(야간 공연 시 탄력 출차), 평화의광장·만남의광장 도보 출입은 <code>24시</code>까지 가능합니다. 분실물은 <strong>평화의광장 안내센터(02-2180-3564)</strong>에서 접수합니다.
        </div>
      </div>
    </div>\`;
}

function onUserDateChange() {
  const newDate = document.getElementById('vDate').value || todayKstStr();
  const prevVal = presetSelect.value;
  const keepConcertIfActive = (prevVal !== 'none_today');
  refreshPresetOptions(newDate, keepConcertIfActive);
  renderDateChips(newDate);
  const sc = getSelectedScenario();
  document.getElementById('vZone').value = sc.defaultZone;
  if (sc.venue !== 'none' && sc.showHour != null) {
    arriveMin = Math.min(1350, Math.max(480, sc.showHour * 60 - 60));
  }
  renderVisitor();
}

presetSelect.addEventListener('change', () => {
  const val = presetSelect.value;
  let targetDate = document.getElementById('vDate').value || todayKstStr();
  if (val !== 'none_today') {
    const ev = BUNDLE.upcomingEvents[Number(val)];
    if (ev && (targetDate < ev.beginDt || targetDate > ev.endDt)) {
      targetDate = ev.beginDt;
      document.getElementById('vDate').value = targetDate;
    }
  }
  refreshPresetOptions(targetDate, true, val === 'none_today');
  renderDateChips(targetDate);
  const sc = getSelectedScenario();
  document.getElementById('vZone').value = sc.defaultZone;
  if (sc.venue !== 'none' && sc.showHour != null) {
    arriveMin = Math.min(1350, Math.max(480, sc.showHour * 60 - 60));
  }
  renderVisitor();
});
document.getElementById('vDate').addEventListener('change', onUserDateChange);
document.getElementById('vArriveMin').addEventListener('input', e => {
  arriveMin = Number(e.target.value);
  renderVisitor();
});
document.getElementById('vZone').addEventListener('change', renderVisitor);
bindChips('vWeatherMode', () => renderVisitor());

// Render Grass Notice & FAQ
(function initFaqAndGrass() {
  const gEl = document.getElementById('grassNotice');
  const nowMonth = new Date(Date.now() + 9 * 3600 * 1000).getUTCMonth() + 1;
  const isClosed = (nowMonth >= 11 || nowMonth <= 5);
  gEl.innerHTML = \`<strong>🌿 잔디광장 개방 현황 (공공데이터):</strong> 나홀로나무·피크닉장 연중 개방 · 88마당/지구촌공원/전시마당은 <strong>6/1~10/31 개방</strong> (현재 <strong>11/1~익년 5/31 잔디 보호 출입통제 기간\${isClosed ? ' 해당' : ''}</strong>)\`;

  const faqEl = document.getElementById('faqList');
  const searchEl = document.getElementById('faqSearch');
  const priority = BUNDLE.faqs.filter(f => f.category.includes('올림픽') || /화장실|분실|이용시간|대중교통|자전거|주차/.test(f.q));

  function drawFaq(qStr) {
    const kw = (qStr || '').trim().toLowerCase();
    const list = (kw ? BUNDLE.faqs : priority).filter(f => !kw || f.q.toLowerCase().includes(kw) || f.a.toLowerCase().includes(kw)).slice(0, 12);
    faqEl.innerHTML = list.map(f => \`
      <div class="faq-item">
        <div class="faq-q">[\${f.category}] \${f.q}</div>
        <div class="faq-a">\${f.a.slice(0, 220)}\${f.a.length > 220 ? '...' : ''}</div>
      </div>\`).join('') || '<div style="color:var(--muted); font-size:0.83rem;">검색 결과가 없습니다.</div>';
  }
  searchEl.addEventListener('input', () => drawFaq(searchEl.value));
  drawFaq('');
})();

// ================= MODE 2: OPERATOR & ECONOMETRICS =================
function renderOperator() {
  const reg = document.getElementById('opRegime').value;
  const rain = Number(getChipVal('opRainToggle', 'val') || 0);
  const divert = Number(document.getElementById('opDivert').value);
  document.getElementById('opDivertLbl').textContent = divert + '%';

  const isWk = (reg === 'wkendMid' || reg === 'wkendMega') ? 1 : 0;
  const estAud1000 = (reg === 'friMega' || reg === 'wkendMega') ? 15 : reg === 'wkendMid' ? 4 : 0;
  const lpm25 = { P1A: -0.1855, P1B: -0.1938, P2: -0.1506, P4: -0.0389, P5: -0.0532, P6: -0.0368, P7: -0.0541, P8: -0.0320, P9: -0.0165, P10: -0.0324, P11: 0 };

  const probByZone = {};
  document.getElementById('opZoneBars').innerHTML = BUNDLE.zoneSummary.map(z => {
    let baseProb = Math.min(0.95, Math.max(0.05, -0.0865 + estAud1000 * 0.0100 + isWk * 0.2988 + rain * 0.0750 + 0.2918 + (lpm25[z.zone] || 0)));
    let afterProb = baseProb;
    if (['P5', 'P6', 'P11', 'P4', 'P7'].includes(z.zone)) afterProb = Math.max(0.05, baseProb * (1 - divert * 0.008));
    if (['P1A', 'P1B'].includes(z.zone)) afterProb = Math.min(0.92, baseProb + divert * 0.0045);
    probByZone[z.zone] = +(afterProb * 100).toFixed(1);
    const pctB = (baseProb * 100).toFixed(1), pctA = (afterProb * 100).toFixed(1);
    const color = afterProb >= 0.65 ? '#f87171' : afterProb >= 0.45 ? '#fbbf24' : '#34d399';
    return \`
      <div style="margin-bottom:9px;">
        <div style="display:flex; justify-content:space-between; font-size:0.81rem; margin-bottom:3px;">
          <strong>\${z.zone}</strong>
          <span>분산 전 <strong>\${pctB}%</strong> → 분산 후 <strong style="color:\${color}">\${pctA}%</strong> (로그 만차 \${z.fullPct}%)</span>
        </div>
        <div class="bar-track"><div class="bar-fill" style="width:\${pctA}%; background:\${color};"></div></div>
      </div>\`;
  }).join('');
  const tnEl = document.getElementById('opTradeoffNote');
  if (tnEl) {
    const p1a = probByZone.P1A ?? 0, p1b = probByZone.P1B ?? 0, p5 = probByZone.P5 ?? 0;
    tnEl.innerHTML = (p1a > p5 || p1b > p5)
      ? \`⚖️ <strong>분산 트레이드오프 안내:</strong> 우회율 <strong>\${divert}%</strong> 적용 시 외곽 P1A(<strong>\${p1a}%</strong>)·P1B(<strong>\${p1b}%</strong>) 만차 리스크가 중심 P5(<strong>\${p5}%</strong>)를 넘어섭니다. <strong>우회율 15~20%</strong>가 전 구역 균형 최적점입니다.\`
      : \`✅ <strong>균형 분산 구간:</strong> 우회율 <strong>\${divert}%</strong>에서 P1A(\${p1a}%)·P1B(\${p1b}%) ≤ P5(\${p5}%)로 유지됩니다. 권장 균형 최적점은 <strong>15~20%</strong>입니다.\`;
  }
  renderDispatchKit(reg, rain, divert);
}

function renderDispatchKit(reg, rain, divert) {
  const el = document.getElementById('dispatchKitBody');
  if (!el) return;
  const regLabel = {
    wkd: '평일 일반 운영',
    friMega: '금요일 KSPO DOME 단독 대관',
    wkendMid: '주말 중·소형 공연 · 핸드볼/올림픽홀',
    wkendMega: '주말 KSPO DOME 대형 콘서트 · 복수 공연'
  }[reg] || reg;
  const jLot = LIVE_BUNDLE?.jamsilLot;
  const jamsilStr = jLot ? \`잠실역 공영(현재 \${jLot.avail}면 여유)\` : '잠실역 공영주차장(357면·8호선 5분)';
  const rainNote = rain ? '우천 시 자차 쏠림·회차 급증 대비 ' : '';
  // Anti-herding proportional target split so VMS never overloads P1A alone
  const p1aShare = Math.min(55, Math.max(40, 50 - Math.round(divert * 0.2)));
  const p1bShare = Math.max(25, 100 - p1aShare - 20);
  const p2Share = 100 - p1aShare - p1bShare;
  const vmsDivertText = divert >= 30 || (reg === 'wkendMega' && rain)
    ? \`[올림픽공원 안내] 금일 \${regLabel} 관람객 밀집. \${rainNote}북2문(P5) 포화 임박 → P1A(\${p1aShare}%)·P1B(\${p1bShare}%)·P2(\${p2Share}%) 분산 주차 및 \${jamsilStr}·지하철 5·8·9호선 이용 바랍니다.\`
    : \`[올림픽공원 안내] 금일 공연 주차 혼잡 예상. P5·P6 만차 전 P1A·P1B 외곽 분산(\${divert}% 유도 목표) 및 15분 무료 회차 차량은 남4문 외곽 정차를 이용해 주세요.\`;
  const alimText = \`[한국체육산업개발 · 올림픽공원 관람객 교통 안내]\\n금일 [\${regLabel}] 공연 전후 2시간(입차) 및 종료 구간(T+3h · 출차·픽업 회차 58%)은 공원 내 순환도로가 매우 혼잡합니다.\\n1) 자차 분산 입차: P5·P6 집중 방지를 위해 평화의문·남4문·동2문으로 분산 진입해 주세요. (권장 배분: P1A \${p1aShare}% · P1B \${p1bShare}% · P2 \${p2Share}%)\\n2) 만차 플랜B: \${jamsilStr} 또는 방이동 공영주차장 이용 후 지하철 5·8·9호선 환승\\n3) 귀가·픽업: 종료 직후 출차·마중 충돌 시간대는 +35분 지연 출차(부하 -52%) 또는 한성백제 9호선 · 몽촌토성 8호선 · 올림픽공원 5·9호선 3개역 분산을 권장합니다.\`;
  const staffText = \`[\${regLabel}\${rain ? ' + 우천' : ''} 현장 배치 요약]\\n• T-2h ~ T-1h (입차 피크 816대/h · 회차 52%): 북2문 P5 · 동2문 P6 회차 전용 유도선 분리 및 사인보드 전환 (분산 목표 \${divert}% → P1A \${p1aShare}% : P1B \${p1bShare}% : P2 \${p2Share}%)\\n• T+2.5h ~ T+4h (출차 755대/h · 회차 58~61%): 원내 P4·P5 마중 차량 차단 → 남4문 한성백제역 · 평화의광장 외부 픽업존 유도, 동2문 올림픽공원역 쏠림 완화 보행 유도.\`;

  const makeBox = (id, title, sub, text) => \`
    <div class="dispatch-box">
      <div>
        <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; margin-bottom:6px;">
          <strong style="font-size:0.86rem;">\${title}</strong>
          <span class="badge b-good">\${sub}</span>
        </div>
        <pre class="dispatch-pre" id="\${id}">\${text}</pre>
      </div>
      <button type="button" class="btn-mini btn-copy" data-copy-target="\${id}" style="width:100%; padding:7px 10px;">📋 문구 원클릭 복사</button>
    </div>\`;
  el.innerHTML = [
    makeBox('vmsText', '🖥️ 1. 공원 전광판(VMS) 문구', \`\${vmsDivertText.length}자\`, vmsDivertText),
    makeBox('alimText', '📱 2. 기획사 · 예매자 알림톡/문자', '입차+귀가 통합', alimText),
    makeBox('staffText', '🦺 3. 게이트별 현장 요원 배치표', \`우회율 \${divert}%\`, staffText)
  ].join('');
}

document.addEventListener('click', ev => {
  const btn = ev.target && ev.target.closest ? ev.target.closest('.btn-copy') : null;
  if (!btn) return;
  const target = document.getElementById(btn.dataset.copyTarget);
  if (!target) return;
  const text = target.textContent || '';
  const done = () => {
    const orig = btn.textContent;
    btn.textContent = '✅ 클립보드 복사 완료!';
    setTimeout(() => { btn.textContent = orig; }, 1600);
  };
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(done).catch(() => done());
  } else {
    const ta = document.createElement('textarea');
    ta.value = text; document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); } catch {}
    document.body.removeChild(ta); done();
  }
});
document.getElementById('opRegime').addEventListener('change', renderOperator);
document.getElementById('opDivert').addEventListener('input', renderOperator);
bindChips('opRainToggle', renderOperator);

function renderRegTable(tableId, modelObj, labelMap) {
  const rows = modelObj.coefs.map(c => \`
    <tr>
      <td>\${labelMap[c.name] || c.name}</td>
      <td class="num"><strong>\${c.beta.toFixed(4)}\${c.sig}</strong></td>
      <td class="num">(\${c.seHC3.toFixed(4)})</td>
      <td class="num">\${c.t.toFixed(2)}</td>
      <td class="num">\${c.p < 0.001 ? '<0.001' : c.p.toFixed(4)}</td>
    </tr>\`).join('');
  document.getElementById(tableId).innerHTML = \`
    <thead><tr><th>변수 (시간대 FE 포함)</th><th class="num">계수 (β)</th><th class="num">HC3 SE</th><th class="num">t값</th><th class="num">p값</th></tr></thead>
    <tbody>\${rows}</tbody>\`;
}
renderRegTable('tblM1', BUNDLE.m_refinedLog, {
  Intercept: '상수항 (08시 평일 기준)', IdolMega_KSPO: 'K-POP 아이돌 KSPO DOME',
  BroadDemoMega_KSPO: '대중·성인 팬층 KSPO DOME', MidSmallOnly: '중·소형 공연 단독',
  isDualConcert: '복수 공연 동시 개최', isRain: '강수 여부 (일반일)',
  Mega_x_Rain: 'KSPO DOME × 강수 (상호작용)'
});
renderRegTable('tblM3', BUNDLE.kcisa2025Summary.m2025, {
  Intercept: '상수항 (기준: P11)', aud_1000: '실제 관람객 수 (1,000명당)', isWeekend: '주말 더미',
  isRain: '강수 여부', isAfternoon_13_18: '오후 피크 (13~18시)',
  zone_P1A: '구역 P1A (vs P11)', zone_P1B: '구역 P1B (vs P11)'
});
if (BUNDLE.kcisa2025Summary && BUNDLE.kcisa2025Summary.audBuckets) {
  document.getElementById('kcisa2025Buckets').innerHTML = \`<table><thead><tr><th>2025년 일일 최대 관람객 규모</th><th class="num">관측 수(n)</th><th class="num">만차 비율</th><th class="num">혼잡+만차 비율</th></tr></thead><tbody>\${
    BUNDLE.kcisa2025Summary.audBuckets.map(b => \`<tr><td><strong>\${b.label}</strong></td><td class="num">\${b.n}</td><td class="num"><strong>\${b.fullPct}%</strong></td><td class="num">\${b.busyOrFullPct}%</td></tr>\`).join('')
  }</tbody></table>\`;
}
if (REFINED && REFINED.segmentedEval) {
  const strictHtml = (REFINED.strictDateCv && REFINED.strictDateCv.length) ? \`
    <h3 style="margin-top:18px;">엄격 날짜 단위(29-Fold GroupKFold, N=1,711) &amp; Two-Stage 로짓 하이브리드 검증</h3>
    <table><thead><tr>
      <th>검증 구간</th><th class="num">15분 슬롯(n)</th>
      <th class="num">시계시각 기준 MAE</th><th class="num">공연 상대시각(T±Δt) MAE</th>
      <th class="num">Two-Stage 로짓트리 MAE</th><th class="num">Two-Stage RMSE</th>
    </tr></thead><tbody>\${
      REFINED.strictDateCv.map(d => \`<tr>
        <td><strong>\${d.seg}</strong></td>
        <td class="num">\${d.n.toLocaleString()}</td>
        <td class="num">\${d.clockMae}대</td>
        <td class="num">\${d.relTimeMae}대</td>
        <td class="num"><strong style="color:#059669;">\${d.twoStageLogitMae}대</strong></td>
        <td class="num">\${d.twoStageLogitRmse}대</td>
      </tr>\`).join('')
    }</tbody></table>\` : '';
  const decayHtml = (REFINED.decayGridSearch && REFINED.decayGridSearch.length) ? \`
    <h3 style="margin-top:16px;">실시간 15분 평균 잔차 감쇠(e₁₅ₘ · e⁻λʰ) 그리드 서치 결과 (Out-of-Sample)</h3>
    <table><thead><tr>
      <th>예측 선행시간(h)</th><th class="num">감쇠 미적용 MAE</th>
      <th class="num">τ=60m MAE</th><th class="num">τ=90m MAE</th><th class="num">τ=120m(채택 · 최저MAE)</th>
    </tr></thead><tbody>\${
      REFINED.decayGridSearch.map(g => \`<tr>
        <td><strong>\${g.horizon} 뒤 도착</strong></td>
        <td class="num">\${g.noDecayMae}대</td>
        <td class="num">\${g.tau60M15Mae}대</td>
        <td class="num">\${g.tau90M15Mae}대</td>
        <td class="num"><strong style="color:#059669;">\${g.tau120M15Mae}대</strong></td>
      </tr>\`).join('')
    }</tbody></table>\` : '';
  document.getElementById('segmentedEvalWrap').innerHTML = \`
    <table><thead><tr>
      <th>검증 구간</th><th class="num">표본(n)</th>
      <th class="num">15분 프로필 MAE</th><th class="num">GBDT LOOCV MAE</th><th class="num">앙상블(Hybrid) MAE</th>
      <th class="num">평균 예측 헛걸음률</th><th class="num">보수적 P15 헛걸음률</th>
    </tr></thead><tbody>\${
      REFINED.segmentedEval.map(s => \`<tr>
        <td><strong>\${s.Segment}</strong></td>
        <td class="num">\${s.N}</td>
        <td class="num"><strong style="color:#059669;">\${s.Profile15m_MAE}대</strong></td>
        <td class="num">\${s.GBDT_LOOCV_MAE}대</td>
        <td class="num">\${s.Hybrid_MAE}대</td>
        <td class="num">\${s.Mean_FalseSafePct}%</td>
        <td class="num"><strong style="color:#059669;">\${s.QuantileP15_FalseSafePct}%</strong></td>
      </tr>\`).join('')
    }</tbody></table>
    \${strictHtml}\${decayHtml}
    <div class="note-box" style="margin-top:10px;">
      ※ <strong>실증 검증 요약:</strong> ① 날짜 단위(GroupKFold, N=1,711) 엄격 검증에서 <strong>공연 상대시각(T±Δt) 베이스라인 대비</strong> Two-Stage 로짓 하이브리드가 전 구간(전체 87.1→84.1 · 평시 44.6→43.5 · 공연일 181.6→174.3 · 고혼잡 185.6→185.0대, 전체 RMSE 134.8→127.8대)을 일관 개선했습니다. (시계시각 기준 대비로는 평시 44.6→43.5대 및 핵심 병목인 고혼잡 피크 <strong>223.6→185.0대(-17.3%)</strong>에서 우수하며, 비피크 시간대가 포함된 전체·공연일 평균에서는 시계시각 평균선 79.8·158.2대가 다소 낮습니다.) ② 실시간 15분 평균 잔차 감쇠는 3개 선행구간 모두 최저 MAE를 기록한 <strong>τ=120분(반감기 ~83분)</strong>을 채택해 감쇠 미적용 대비 <strong>30분 뒤 83.5→40.9대(-51.0%), 60분 뒤 82.4→56.4대(-31.6%), 120분 뒤 78.8→69.8대</strong>로 단기 오차를 대폭 낮췄습니다.
    </div>\`;
}

(function renderEventStudyChart() {
  const es = BUNDLE.eventStudy15m;
  const w = 780, h = 268, padL = 50, padR = 25, padT = 42, padB = 34;
  const plotW = w - padL - padR, plotH = h - padT - padB;
  const maxY = 2200;
  const x = rel => padL + ((rel + 360) / 600) * plotW;
  const y = val => padT + plotH - (val / maxY) * plotH;
  const broadPath = es.map((d, i) => (i === 0 ? 'M' : 'L') + x(d.relMin).toFixed(1) + ',' + y(d.broad_occ).toFixed(1)).join(' ');
  const idolPath = es.map((d, i) => (i === 0 ? 'M' : 'L') + x(d.relMin).toFixed(1) + ',' + y(d.idol_occ).toFixed(1)).join(' ');
  const midPath = es.map((d, i) => (i === 0 ? 'M' : 'L') + x(d.relMin).toFixed(1) + ',' + y(d.mid_occ).toFixed(1)).join(' ');
  let grid = '';
  for (let v = 0; v <= 2000; v += 500) {
    const yy = y(v);
    grid += \`<line x1="\${padL}" y1="\${yy}" x2="\${w - padR}" y2="\${yy}" stroke="#e2e8f0"/>\`;
    grid += \`<text x="\${padL - 8}" y="\${yy + 4}" fill="#475569" font-size="11" text-anchor="end">\${v}</text>\`;
  }
  for (let hRel = -6; hRel <= 4; hRel++) {
    grid += \`<text x="\${x(hRel * 60)}" y="\${h - 10}" fill="#475569" font-size="11" text-anchor="middle">T\${hRel >= 0 ? '+' + hRel : hRel}h</text>\`;
  }
  document.getElementById('eventStudyChartWrap').innerHTML = \`
    <svg viewBox="0 0 \${w} \${h}">
      <text x="\${w - padR}" y="17" fill="#dc2626" font-size="11" font-weight="700" text-anchor="end">
        <tspan fill="#dc2626">━ 대중·성인형(2,000대+)</tspan>
        <tspan fill="#b45309"> &nbsp;&nbsp; ━ K-POP 아이돌형(900~1,100대)</tspan>
        <tspan fill="#0284c7"> &nbsp;&nbsp; ┈ 중·소형 공연</tspan>
      </text>
      \${grid}
      <line x1="\${x(0)}" y1="\${padT}" x2="\${x(0)}" y2="\${padT + plotH}" stroke="#64748b" stroke-dasharray="4,4"/>
      <text x="\${x(0) + 6}" y="\${padT + 14}" fill="#0f172a" font-size="11" font-weight="700">공연 시작 (T=0)</text>
      <path d="\${broadPath}" fill="none" stroke="#dc2626" stroke-width="3"/>
      <path d="\${idolPath}" fill="none" stroke="#d97706" stroke-width="2.5"/>
      <path d="\${midPath}" fill="none" stroke="#0284c7" stroke-width="2" stroke-dasharray="6,3"/>
    </svg>\`;
})();

(function renderMonthly() {
  const mp = BUNDLE.monthlyParking;
  const years = ['2023', '2024', '2025'];
  const colors = { '2023': '#64748b', '2024': '#0284c7', '2025': '#059669' };
  const w = 780, h = 240, padL = 62, padR = 25, padT = 24, padB = 34;
  const plotW = w - padL - padR, plotH = h - padT - padB;
  const maxY = 130000;
  const x = mIdx => padL + (mIdx / 11) * plotW;
  const y = val => padT + plotH - (val / maxY) * plotH;
  let grid = '';
  for (let v = 0; v <= 120000; v += 30000) {
    const yy = y(v);
    grid += \`<line x1="\${padL}" y1="\${yy}" x2="\${w - padR}" y2="\${yy}" stroke="#e2e8f0"/>\`;
    grid += \`<text x="\${padL - 8}" y="\${yy + 4}" fill="#475569" font-size="11" text-anchor="end">\${(v / 10000).toFixed(0)}만</text>\`;
  }
  for (let m = 0; m < 12; m++) grid += \`<text x="\${x(m)}" y="\${h - 10}" fill="#475569" font-size="11" text-anchor="middle">\${m + 1}월</text>\`;
  const paths = years.map(yr => {
    const sub = mp.filter(d => d.year === yr);
    const p = sub.map((d, i) => (i === 0 ? 'M' : 'L') + x(i).toFixed(1) + ',' + y(d.count).toFixed(1)).join(' ');
    return \`<path d="\${p}" fill="none" stroke="\${colors[yr]}" stroke-width="\${yr === '2025' ? 3 : 2}"/>\`;
  }).join('');
  document.getElementById('monthlyChartWrap').innerHTML = \`
    <svg viewBox="0 0 \${w} \${h}">\${grid}\${paths}
      <text x="\${padL + 10}" y="\${padT + 14}" fill="#475569" font-size="11" font-weight="700">■ 2023년</text>
      <text x="\${padL + 80}" y="\${padT + 14}" fill="#0284c7" font-size="11" font-weight="700">■ 2024년</text>
      <text x="\${padL + 150}" y="\${padT + 14}" fill="#059669" font-size="11" font-weight="700">■ 2025년</text>
    </svg>\`;

  document.getElementById('tblUpcoming').innerHTML = \`
    <thead><tr><th>공연장</th><th>공연명</th><th>기간</th><th>시간</th></tr></thead>
    <tbody>\${BUNDLE.upcomingEvents.map(ev => \`<tr><td>\${ev.plc}</td><td><strong>\${ev.title}</strong></td><td>\${ev.beginDt} ~ \${ev.endDt}</td><td>\${cleanEvTime(ev.tm)}</td></tr>\`).join('')}</tbody>\`;
})();

document.getElementById('btnExportCsv').addEventListener('click', () => {
  const lines = ['relHour,mega_occ,mega_inflow,mega_outflow,mega_shortTurnPct,mid_occ,mid_inflow'];
  BUNDLE.eventStudy.forEach(d => lines.push([d.relHour, d.mega_occ, d.mega_inflow, d.mega_outflow, d.mega_shortTurnPct, d.mid_occ, d.mid_inflow].join(',')));
  const blob = new Blob(['\\uFEFF' + lines.join('\\n')], { type: 'text/csv;charset=utf-8;' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'olpark_event_study_summary.csv'; a.click();
});

renderVisitor();
renderOperator();
loadLiveParking();
loadWeather();
setInterval(loadLiveParking, 30000);
setInterval(loadWeather, 600000);
</script>
</body>
</html>`;

const outPath = path.join(__dirname, '..', 'index.html');
fs.writeFileSync(outPath, html, 'utf8');
console.log('Generated visitor-first index.html:', fs.statSync(outPath).size, 'bytes');
