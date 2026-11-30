# OlPark Flow 기관 운영 및 자가학습 서버 이관 가이드

OlPark Flow는 별도 외부 스크립트나 수동 재배포 없이 **웹 서버 자체가 실시간 데이터를 24시간 자동 적재하고, 누적된 실측 오차를 바탕으로 스스로 예측 정확도를 갱신(Self-Calibration)**하도록 설계된 독립형 웹 서비스입니다.

## 1. 1분 실행 (기관 서버 / Linux VM / Windows 서버)
Node.js 18 이상만 설치되어 있으면 추가 외부 패키지 설치 없이 바로 실행됩니다.

```bash
# 1) 환경변수 설정 (서울 열린데이터 인증키)
export SEOUL_API_KEY="<발급받은_서울열린데이터_인증키>"
export HOST="0.0.0.0"   # 외부 접속 허용 시
export PORT="4173"      # 원하는 서비스 포트

# 2) 서버 기동 (무중단 프로세스 매니저 pm2 권장)
npm start
# 또는: pm2 start scripts/serve.js --name olpark-flow
```

*(폐쇄망·오프라인 테스트 시 `OLPARK_OFFLINE=1`을 설정하면 외부 GitHub 동기화 시도를 건너뛰고 내부 적재 로그만으로 자가학습을 수행합니다.)*

## 2. 서버 내부 무중단 자동화 루프 (`scripts/serve.js`)
| 주기 | 자동 수행 작업 | 저장 위치 |
|---|---|---|
| **1분마다** | 공단 실시간 주차대수 수집 + 센서 이상치(`&lt;0`, `&gt;4000`, 3분 내 `±200대` 급변) 자동 필터링 | `data/raw/live_parking_log.jsonl` |
| **3분마다** | 서울시 `CITYDATA` 진입도로 시속·체류인구·잠실공영 빈자리 수집 | `data/raw/live_citydata_log.jsonl` |
| **10분마다** | **자가학습(Self-Calibration) 엔진 실행**: `(공연등급 × 평일/주말 × 15분 시간대)`별 실측-예측 잔차에 **경험적 베이즈 수축($w = \frac{n}{n+6}$)** 을 적용해 예측 곡선 자동 보정 + `Walk-Forward` 정밀도 계산 | `data/processed/adaptive_model.json` |
| **6시간마다** | 공단 공식 공연일정 API(`eventInfoListAjax.es`) 자동 크롤링으로 향후 3개월 신규 공연 자동 반영 | `data/processed/live_events.json` |

## 3. 자가학습 현황 확인 & API 엔드포인트
- `GET /api/health` : 서비스 헬스체크 및 자가학습 누적 건수 조회 (`200 OK`, Render·UptimeRobot용)
- `GET /api/live-bundle` : 실시간 주차·도로·인구·신규 공연일정·자가학습 보정값 통합 JSON
- `GET /api/self-learning` : 누적 관측 건수, 학습된 15분 슬롯 수, 보정 전/후 오차 상세 조회
- `POST /api/recalibrate` : 운영자가 즉시 자가학습 재계산 실행

## 4. 상시 웹 배포 (Render.com 무료 플랜 · `render.yaml` 포함)
1. 이 프로젝트 폴더를 GitHub 저장소로 푸시합니다. (`data/raw/.seoul_key`는 `.gitignore`로 자동 제외됨)
2. Render에서 **New → Blueprint** (또는 Web Service)로 해당 저장소를 연결하면 [render.yaml](render.yaml) 설정(`npm run build` / `npm start` / `/api/health`)이 자동 인식됩니다.
3. Render **Environment Variables**에 `SEOUL_API_KEY`를 입력합니다.
4. *(선택 · 권장)* Render 무료 플랜 15분 무접속 슬립을 막으려면 무료 핑 서비스(UptimeRobot / cron-job.org)에서 10분마다 `https://<배포주소>/api/health`를 호출하도록 걸거나 GitHub Repository Variables에 `RENDER_HEALTH_URL`을 등록하세요. 슬립 후 재기동되더라도 부팅 즉시 `syncCloudBackup()`이 24시간 GitHub 수집 로그를 받아와 자가학습을 이어갑니다.
