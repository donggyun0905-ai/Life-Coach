# 라이프코치 (Life Coach)

어르신들을 위한 헬스케어 소프트웨어 — Health Connect 기반 건강 데이터 수집, AI 기반 피드백, 복약 관리, 보호자 공유 기능을 제공하는 캡스톤 프로젝트.

## 구조

```
android/    걸음/심박/수면 등 Health Connect 데이터를 15분 주기로 수집해 백엔드로 전송 (Kotlin, WorkManager, Retrofit)
backend/    데이터 수집/조회 API, 복약 사진 분석, 건강 리포트 생성 (FastAPI, SQLAlchemy, PostgreSQL)
frontend/   보호자/사용자용 웹 대시보드 — 건강 데이터 확인, AI 리포트, 복약 관리 (React, React Router)
```

## 기술 스택

- **Android**: Kotlin, Health Connect API, WorkManager, Retrofit
- **Backend**: FastAPI, SQLAlchemy, PostgreSQL, Google Gemini Vision(복약 사진 분석)
- **Frontend**: React, React Router, Chart.js

## 주요 기능

- Health Connect로 걸음/심박/거리/칼로리/수면/운동/산소포화도 자동 수집
- 최근 15/30일 데이터 기반 통계 예측 + 규칙 기반 건강 피드백 (외부 AI 비용 없이 동작)
- 알약 사진을 찍으면 AI가 이름/효능/주의사항 분석
- 보호자-사용자 역할 분리, 실시간 건강 상태 공유

## 로컬 실행

### Backend
```bash
cd backend/CapStone/backend/server
python -m venv .venv
.venv\Scripts\pip install -r requirements.txt
cp .env.example .env   # DATABASE_URL, API_TOKEN, ALLOWED_ORIGINS, GOOGLE_API_KEY 채우기
.venv\Scripts\python.exe -m uvicorn app.main:app --host 0.0.0.0 --port 8000
```

### Frontend
```bash
cd frontend/Customized_lifesytle-main/customize
npm install
cp .env.example .env.local
npm start
```

### Android
`android/Myapplication - 브릿지 파일/local.properties`(깃에 안 올라감)에 서버 주소와 토큰을 적는다:
```properties
lifecoach.apiBaseUrl=http://192.168.0.10:8000/
lifecoach.apiToken=<백엔드 API_TOKEN 과 같은 값>
```
앱 첫 화면에 표시되는 **기기 코드(uid)** 를 길게 눌러 복사한 뒤, 웹에서 그 값으로 사용자를 등록한다.

Android Studio에서 `android/Myapplication - 브릿지 파일` 열고 실행, 또는:
```bash
cd "android/Myapplication - 브릿지 파일"
./gradlew installDebug
```

## 테스트
```bash
cd backend/CapStone/backend/server && pip install -r requirements-dev.txt && python -m pytest -q tests
cd frontend/Customized_lifesytle-main/customize && npm test -- --watchAll=false
```

## 보안 메모
- 모든 API는 `Authorization: Bearer <API_TOKEN>` 필요. 관리자 API(`/v1/data/uids`, `/v1/view/*`)는 `ADMIN_TOKEN` 설정 시에만 동작.
- uid가 사실상 접근 키이므로 추측 불가능한 값(앱이 자동 생성)을 사용하고 외부에 공유하지 않는다.
- 프론트의 `REACT_APP_API_TOKEN`은 번들에 포함되어 공개된다 — 실제 로그인(사용자 인증) 도입 전까지는 1차 방어선일 뿐이다.

## 앱 화면 / 아이콘
![화면 미리보기](branding/app-screens-preview.png)

- 웹 앱은 홈 화면에 설치 가능한 PWA (오늘 · 기록 · 복약 · 더보기 4탭, 큰 글씨 모드 지원)
- 아이콘·스토어 이미지 원본은 [`branding/`](branding/README.md)
