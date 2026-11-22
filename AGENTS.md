# 마그넷 블라스트

## 이 앱

- 8×8 자석 블록 퍼즐 게임(웹 + 안드로이드 앱). 규칙과 모든 수치는 README.md 에 있다.
- 화면: 타이틀, 게임, 스테이지 목록, 상점(스킨), 카드(레벨업), 업적, 오늘의 미션, 순위표.
- 저장: 기기 안 `magnetBlast.profile` 하나(코인, 스킨, 업적, 카드 레벨, 스테이지 별 등). 온라인 순위표는 Vercel Function(api/rpc.ts) + Neon Postgres(Vercel Storage, 스키마 db/schema.sql). 2026-11-22 Supabase 에서 옮김.
- 언어 13개. 문구를 추가하면 13개 파일 모두에 넣어야 한다(영어 파일이 기준).
- 2026-11-21 요청: 순위표 이름 바꾸기 때 휴대폰 키보드가 올라오면 화면이 깨지던 버그 수정
  (입력하는 동안 게임 영역 크기를 고정하고 이름 창을 화면 위쪽에 띄움).
- 같은 날 추가: 스킨 3종(마법소녀 별빛, 8비트 도트, 수묵 동양풍), 스테이지 모드 30개,
  새 카드 3종, 업적·오늘의 미션 확장.
- 스테이지 모드: 퍼즐 정의는 src/stages.ts, 목록 화면은 StageScene. 별 기록은 프로필의 `stages`.
  새 별마다 30코인, 10·20·30 첫 성공 100코인. 순위표·광고 이어하기에서는 빠진다.
- 새 스킨 3종은 1.3.0 부터 전용 배경음악(타이틀 60초·게임 90초, Lyria 3 Pro 로 생성)을 쓴다.
- 1.3.0 스테이지 난이도 조정: 블록 수·별 기준을 줄이고 20·28(판 비우기) 판을 새로 짜고 24 를 콤보 5 로.
  확인은 /tmp 의 헤드리스 봇(탐욕·빔 탐색)으로 했다. 뒤 스테이지는 미리 계산해야 풀리는 판이 있다.
- 사용자 취향: 서브컬처풍 디자인.
- 앱 버전: versionCode 18 / 1.3.5 (타이틀 v1.3, 다른 작품 대사·상표 문구를 바꿈). 1.3.4 = 17 (스테이지 모드 전면 광고 5판마다), 1.3.3 = 16 (이름 입력 HTML 화면), 1.3.2 = 15, 1.3.1 = 14 (순위표 Vercel+Neon), 1.3.0 = 13, 1.2.0 = 12. APK 는 여기서 못 만들고
  사용자 PC 에서 `npm run android:release` 로 만든다(README 「출시」).
- GitHub Actions 「Android release」(.github/workflows/android-release.yml, 수동 실행 또는 v* 태그)가 APK·AAB 를
  만들어 GitHub 릴리즈 v<versionName> 에 올린다. 서명 키 Secret 4개가 다 있으면 서명, 없으면 -unsigned 파일.
  2026-11-22: ANDROID_KEYSTORE_BASE64 는 아직 없음(사용자가 준 값이 키 파일이 아니었음) → 1.2.0 은 서명 없이 올렸고 사용자가 직접 서명.
  진짜 키가 없으면 GitHub Secret 의 테스트 키(ANDROID_TEST_KEYSTORE_*)로 서명한 -test.apk 도 올린다(폰 설치용, Play 업로드 불가).
- 웹은 Vercel(magnet-blast-pi.vercel.app)이 GitHub apple01234/Nexon_GAKI_AI 에 올라온 커밋을 자동 빌드한다.
  커밋 작성자가 사용자 GitHub 계정이 아니면 Vercel 이 막으므로 apple01234 noreply 메일로 커밋한다.
  사용자 결정(2026-11-22): 브랜치·PR 없이 항상 main 에서 작업하고 main 에 바로 올린다(= 실제 사이트 반영).
