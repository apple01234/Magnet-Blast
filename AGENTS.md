# 마그넷 블라스트

## 이 앱

- 8×8 자석 블록 퍼즐 게임(웹 + 안드로이드 앱). 규칙과 모든 수치는 README.md 에 있다.
- 화면: 타이틀, 게임, 스테이지 목록, 상점(스킨), 카드(레벨업), 업적, 오늘의 미션, 순위표.
- 저장: 기기 안 `magnetBlast.profile` 하나(코인, 스킨, 업적, 카드 레벨, 스테이지 별 등). 온라인 순위표는 사용자의 Supabase.
- 언어 13개. 문구를 추가하면 13개 파일 모두에 넣어야 한다(영어 파일이 기준).
- 2026-11-21 요청: 순위표 이름 바꾸기 때 휴대폰 키보드가 올라오면 화면이 깨지던 버그 수정
  (입력하는 동안 게임 영역 크기를 고정하고 이름 창을 화면 위쪽에 띄움).
- 같은 날 추가: 스킨 3종(마법소녀 별빛, 8비트 도트, 수묵 동양풍), 스테이지 모드 30개,
  새 카드 3종, 업적·오늘의 미션 확장.
- 스테이지 모드: 퍼즐 정의는 src/stages.ts, 목록 화면은 StageScene. 별 기록은 프로필의 `stages`.
  새 별마다 30코인, 10·20·30 첫 성공 100코인. 순위표·광고 이어하기에서는 빠진다.
- 새 스킨 배경음악은 아직 전용 곡이 없고 기존 스킨 곡을 빌려 쓴다.
- 사용자 취향: 서브컬처풍 디자인.
- 앱 버전: 2026-11-22 새 콘텐츠로 versionCode 12 / 1.2.0 (타이틀 v1.2). APK 는 여기서 못 만들고
  사용자 PC 에서 `npm run android:release` 로 만든다(README 「출시」).
- GitHub Actions 「Android release」(.github/workflows/android-release.yml, 수동 실행 또는 v* 태그)가 APK·AAB 를
  만들어 GitHub 릴리즈 v<versionName> 에 올린다. 서명 키 Secret 4개가 다 있으면 서명, 없으면 -unsigned 파일.
  2026-11-22: ANDROID_KEYSTORE_BASE64 는 아직 없음(사용자가 준 값이 키 파일이 아니었음) → 1.2.0 은 서명 없이 올렸고 사용자가 직접 서명.
  진짜 키가 없으면 GitHub Secret 의 테스트 키(ANDROID_TEST_KEYSTORE_*)로 서명한 -test.apk 도 올린다(폰 설치용, Play 업로드 불가).
- 웹은 Vercel(magnet-blast-pi.vercel.app)이 GitHub apple01234/Nexon_GAKI_AI 에 올라온 커밋을 자동 빌드한다.
  커밋 작성자가 사용자 GitHub 계정이 아니면 Vercel 이 막으므로 apple01234 noreply 메일로 커밋한다.
  사용자 결정(2026-11-22): 브랜치·PR 없이 항상 main 에서 작업하고 main 에 바로 올린다(= 실제 사이트 반영).
