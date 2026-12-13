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
cp .env.example .env   # DATABASE_URL, ADMIN_TOKEN(선택), ALLOWED_ORIGINS, GOOGLE_API_KEY 채우기
.venv\Scripts\python.exe -m uvicorn app.main:app --host 0.0.0.0 --port 8000
```

### Frontend
```bash
cd frontend/Customized_lifesytle-main/customize
npm install
cp .env.example .env.local
npm start
```

### Android 앱
→ 아래 [안드로이드 앱 빌드](#안드로이드-앱-빌드) 참고

## 안드로이드 앱 빌드

앱 화면은 React로 만들고 Capacitor로 감싸서 안드로이드 앱이 된다.
순서는 항상 **웹 빌드 → 안드로이드로 복사 → Android Studio에서 빌드**.

### 0. 준비물 (처음 한 번)

| 필요한 것 | 버전 | 비고 |
|---|---|---|
| Node.js | 22 이상 | `node -v`로 확인 |
| Android Studio | 최신 | JDK 21 내장 (따로 설치 불필요) |
| Android SDK | 36 | Android Studio → SDK Manager에서 "Android 16 (API 36)" 설치 |
| 테스트할 폰 | Android 8.0 이상 | Health Connect 때문에 8.0 미만은 설치 불가 |

### 1. 코드 받기

```bash
git pull origin main
cd frontend/Customized_lifesytle-main/customize
npm install
```

### 2. 서버 주소·토큰 설정 (세 군데)

앱은 화면(웹)과 백그라운드 건강 데이터 전송, 두 곳에서 서버를 부른다.

**① 화면용** — `customize/.env.production.local` 새로 만들기:
```properties
REACT_APP_API_BASE_URL=https://내-백엔드-주소.onrender.com
```

**② 백그라운드 전송용** — `customize/android/local.properties`에 추가
(Android Studio로 한 번 열면 `sdk.dir`이 들어간 채로 자동 생성됨):
```properties
lifecoach.apiBaseUrl=https://내-백엔드-주소.onrender.com/
```
- 주소 끝에 `/` 필수
- 두 파일 모두 git에 올라가지 않는다

**③ 백엔드(Render) 환경변수** — `ALLOWED_ORIGINS`에 앱 화면 주소 `https://localhost` 추가:
```
ALLOWED_ORIGINS=https://내-vercel-주소.vercel.app,https://localhost
```

> ⚠️ 백엔드는 반드시 **HTTPS**. 앱 화면이 `https://localhost`에서 뜨므로 http 서버 호출은 막힌다 (Render 기본 주소는 HTTPS라 OK).

### 3. 웹 빌드 → 안드로이드로 복사

```bash
npm run cap:sync
```
- React 빌드 결과를 `android/`로 복사하고 필요한 파일을 생성한다.
- **웹 화면 코드를 고칠 때마다 다시 실행**해야 앱에 반영된다.
- 이 단계 없이 Android Studio를 열면 `capacitor-cordova-android-plugins` Gradle 오류가 난다.

### 4. Android Studio로 열기

```bash
npm run cap:open
```
또는 Android Studio → **Open** → `customize/android` 폴더 선택.

- 첫 Gradle 동기화는 몇 분 걸린다.
- "Gradle JDK" 오류 → Settings → Build Tools → Gradle → Gradle JDK를 **jbr-21**(내장)로 변경.

### 5. 폰에 설치해서 실행

건강 데이터 확인은 실제 폰을 추천한다.
1. 폰 설정 → 휴대전화 정보 → **빌드 번호 7번 탭** (개발자 모드)
2. 개발자 옵션 → **USB 디버깅** 켜기
3. USB 연결 후 폰에 뜨는 "USB 디버깅 허용" 누르기
4. Android Studio 상단에서 폰 선택 → ▶ Run

명령어로 설치 (Windows는 `gradlew.bat`):
```bash
cd android && ./gradlew installDebug
```

### 6. 앱에서 확인할 것

1. 첫 화면 **"내 건강 보기"** → 공유 코드가 자동으로 채워짐 → 시작하기
   (앱이 처음 실행될 때 서버에 기기를 등록하고 코드를 받는다. 인터넷이 필요하다.)
2. **더보기** 탭 → "건강 데이터 연동" 카드
   - Health Connect가 없으면 "Health Connect 설치하기" (Android 14+는 기본 내장)
   - "권한 허용하기" → 걸음·수면·심박·산소포화도 모두 허용
   - "지금 보내기" → "건강 데이터를 보냈어요"가 뜨면 성공
3. **오늘** 탭에 데이터가 보이면 완료. 이후 15분마다 자동 전송.
4. 보호자 폰은 같은 앱(또는 웹)에서 **"가족 건강 돌보기"** → 이 코드를 입력.
   코드가 새어 나갔으면 더보기 → **코드 새로 만들기** (예전 코드는 바로 막힌다).

### 7. 배포용 파일 만들기 (Play 스토어 / 직접 배포)

Android Studio → **Build → Generate Signed App Bundle or APK**

| 용도 | 선택 |
|---|---|
| Play 스토어 업로드 | **Android App Bundle (.aab)** |
| 설치 파일 직접 전달 | **APK** |

1. **Create new...**로 키스토어(.jks) 생성 + 비밀번호 설정
2. **release** 선택 → Create
3. 결과물: `android/app/release/`

> ⚠️ **키스토어 파일과 비밀번호는 잃어버리면 안 되고 git에 올리면 안 된다.** 잃어버리면 같은 앱으로 업데이트를 올릴 수 없으니 별도로 백업해둘 것.

- Play 스토어용 아이콘(512px)·배너(1024×500)는 [`branding/`](branding/README.md)에 있다.
- Health Connect를 쓰는 앱은 Play Console에서 **건강 데이터 사용 신고서**를 따로 작성해야 한다.

### 자주 나는 문제

| 증상 | 해결 |
|---|---|
| 앱 화면이 하얗거나 옛날 화면 | `npm run cap:sync` 다시 → Run |
| 화면은 뜨는데 데이터가 안 불러와짐 | ① 백엔드가 https인지 ② `ALLOWED_ORIGINS`에 `https://localhost` 있는지 ③ `.env.production.local` 토큰 확인 → cap:sync 다시 |
| "지금 보내기" 실패 | `local.properties` 주소(끝 `/`)와 토큰 확인 → 앱 다시 빌드 |
| Gradle 오류 `capacitor-cordova-android-plugins` | `npm run cap:sync` 먼저 실행 |
| Gradle JDK 오류 | Gradle JDK를 jbr-21로 변경 |
| 설치가 안 됨 | 폰이 Android 8.0 미만 (지원 안 함) |

## 테스트
```bash
cd backend/CapStone/backend/server && pip install -r requirements-dev.txt && python -m pytest -q tests
cd frontend/Customized_lifesytle-main/customize && npm test -- --watchAll=false
```

## 보안 메모
- **기기별 토큰.** 공용 토큰은 없다. 휴대폰 앱이 처음 실행될 때 `POST /v1/devices/register`로 등록하고 두 값을 받는다.
  - `device_token`(`lcd_…`): 앱만 보관. 건강 데이터 전송·FCM 등록·공유 코드 재발급. 화면(웹뷰)에도 넘기지 않는다.
  - `share_code`(`lcs_…`): 본인·가족이 웹에서 조회·복약 관리할 때 쓰는 코드. 데이터 전송은 못 한다. 언제든 새로 만들 수 있다.
- 모든 요청은 `Authorization: Bearer <토큰>` 하나만 보낸다. **uid는 서버가 토큰에서 정한다** — 본문·쿼리의 uid는 믿지 않는다 (본문 uid가 토큰과 다르면 403).
- 서버에는 토큰의 SHA-256 해시만 저장한다.
- 하루 한도: 알약 분석(Gemini) 기기당 20회·전체 200회, 기기 등록 IP당 20회 (환경변수로 조정). 한도는 메모리에 있어 서버 워커 1개를 전제로 한다.
- 관리자 API(`/v1/data/uids`, `/v1/view/*`)는 `ADMIN_TOKEN` 설정 시에만 동작.

## 앱 화면 / 아이콘
![화면 미리보기](branding/app-screens-preview.png)

- 웹 앱은 홈 화면에 설치 가능한 PWA (오늘 · 기록 · 복약 · 더보기 4탭, 큰 글씨 모드 지원)
- 아이콘·스토어 이미지 원본은 [`branding/`](branding/README.md)
