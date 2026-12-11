# 라이프코치 (Life Coach)

어르신들을 위한 헬스케어 소프트웨어 — Health Connect 기반 건강 데이터 수집, AI 기반 피드백, 복약 관리, 보호자 공유 기능을 제공하는 캡스톤 프로젝트.

## 구조

```
backend/    데이터 수집/조회 API, 복약 사진 분석, 건강 리포트 생성 (FastAPI, SQLAlchemy, PostgreSQL)
frontend/Customized_lifesytle-main/customize/
            하나의 앱: React 화면 + Capacitor 안드로이드 앱
  src/        화면 (오늘·기록·복약·더보기), src/native/ = 안드로이드 기능 호출
  android/    Capacitor 안드로이드 프로젝트 — Health Connect 데이터를 15분마다 백엔드로 전송
              (Kotlin LifeCoach 플러그인, WorkManager, Retrofit)
```

## 기술 스택

- **Android 앱**: Capacitor 8 + Kotlin 플러그인 (Health Connect, WorkManager, Retrofit)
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

### Android 앱 (Capacitor — 웹 화면과 건강 데이터 수집이 앱 하나)
필요: Node 22+, Android Studio(JDK 21, Android SDK 36).

1. 앱 화면이 부를 서버 주소/토큰을 `customize/.env.production.local`에 적는다 (빌드 때 번들에 들어감):
   ```properties
   REACT_APP_API_BASE_URL=https://<배포된 백엔드>
   REACT_APP_API_TOKEN=<백엔드 API_TOKEN>
   ```
2. 백그라운드 수집용 값을 `customize/android/local.properties`(깃에 안 올라감)에 적는다:
   ```properties
   lifecoach.apiBaseUrl=https://<배포된 백엔드>/
   lifecoach.apiToken=<백엔드 API_TOKEN>
   ```
3. 백엔드 `.env`의 `ALLOWED_ORIGINS`에 `https://localhost`(앱 웹뷰의 출처)를 추가한다.
4. 빌드·실행:
   ```bash
   cd frontend/Customized_lifesytle-main/customize
   npm install
   npm run cap:sync      # 웹 빌드 → android/ 로 복사
   npm run cap:open      # Android Studio 열기 (또는: cd android && ./gradlew installDebug)
   ```

- 앱은 `https://localhost` 에서 화면을 띄우므로 **백엔드는 HTTPS** 여야 한다 (http 호출은 웹뷰가 막음).
- 앱에서 "내 건강 보기"를 고르면 이 휴대폰의 기기 코드가 자동으로 채워지고, 더보기 탭에서 Health Connect 권한 허용·"지금 보내기"를 할 수 있다.
- 보호자는 같은 앱(또는 웹)에서 "가족 건강 돌보기"로 부모님 휴대폰의 코드를 입력한다.
- 웹 화면을 고친 뒤에는 항상 `npm run cap:sync` 를 다시 실행한다.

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
