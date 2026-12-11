# 라이프코치 브랜딩 에셋

| 파일 | 용도 |
|---|---|
| `app-icon.svg` | 앱 아이콘 원본 (하트 + 심박선 + 해). 모든 아이콘은 이 파일에서 만든다 |
| `playstore-icon-512.png` | Google Play 스토어 아이콘 (512×512) |
| `playstore-feature-graphic-1024x500.png` | Google Play 그래픽 이미지(배너) |
| `share-image-1200x630.png` | 링크 공유 미리보기 (웹 `public/thumbnail.png` 와 동일) |
| `app-icon-preview.png` | 홈 화면 아이콘 모양별 미리보기 |
| `app-screens-preview.png` | 앱 주요 화면 미리보기 |

색상: 브랜드 `#1E9C78` · 그라데이션 `#34C08F → #127A63` · 포인트(해) `#FFC27A`

적용 위치
- 웹/PWA: `frontend/.../public/` (favicon.ico, logo192/512, maskable-192/512, apple-touch-icon, manifest.json)
- Android: `res/mipmap-*/ic_launcher*.webp`(구형 기기), `res/drawable/ic_launcher_{background,foreground,monochrome}.xml`(적응형·테마 아이콘)
