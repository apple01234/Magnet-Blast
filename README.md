# 마그넷 블라스트

8×8 블록 퍼즐인데 블록에 자석이 붙어 있습니다. N과 S가 붙으면 터지고, 같은 극끼리는 밀어냅니다.

Phaser 4 + TypeScript + Vite. 앱은 Capacitor로 감쌉니다.

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # dist/
npm run test:e2e   # 빌드한 dist/ 로 E2E
npm run itch       # release/magnet-blast-web.zip
npm run cap:sync   # 빌드해서 android/ios 에 복사
```

## 규칙

- 아래 블록 3개를 보드에 끌어 놓습니다. 가로든 세로든 한 줄이 차면 지워집니다.
- 칸 중 일부는 특수 칸입니다. 확률은 30%에서 시작해 점수 4000점쯤에 60%까지 오릅니다 (`0.3 × 2^(점수/4000)`).
  - **고정 극 (N/S)**: 사방 8칸 모두에 같은 극을 냅니다. 특수 칸의 약 60%가 이것입니다. 한 블록 안의 고정 극은 같은 극이고 서로 붙어 있지 않습니다.
  - **바늘 자석**: 놓는 순간과 줄이 지워질 때마다 빙글 돌다가 8방향 중 하나에 멈춥니다. 빨간 쪽이 N입니다.
- 옆 칸(대각선 포함)과 극이 마주 보면
  - N↔S: 붙어서 둘레 3×3이 터집니다.
  - 같은 극: 서로 한 칸씩 밀립니다. 뒤에 줄지어 있던 블록도 같이 밀리고, 판 밖으로 밀린 블록은 깨지면서 점수를 줍니다.
- 놓은 블록으로 줄이 차면 자석이 돌기 전에 줄부터 지웁니다. 그 뒤 자석 판정 → 줄 지우기 → 재회전이 최대 10번 이어집니다.
- 자석이 도는 동안에도 다음 블록을 놓을 수 있습니다. 폭발이나 밀기처럼 블록이 실제로 움직이는 순간에만 막힙니다(미리보기가 빨개짐).
- 놓을 데가 없고 카드도 없으면 끝입니다.

| 점수 | |
| --- | --- |
| 블록 놓기 | 칸당 1 |
| 줄 | 100 × 줄 수² × 콤보 |
| 황금 블록 | +50 |
| 자석 폭탄 | 300 + 칸당 20 |
| 판 밖으로 밀어냄 | 150 |
| 한 턴에 폭탄 4번 이상 | +2000 |

**자석 연쇄**: 한 턴 안에서 자력으로 점수가 날 때마다(폭탄, 판 밖으로 밀어냄) 연쇄가 1단계씩 오르고, n번째 득점에 `1 + 0.5 × (n − 1)` 배를 곱합니다 (×1, ×1.5, ×2, ×2.5 …). 줄을 지운 뒤 자석이 다시 돌아서 이어진 반응도 같은 연쇄로 칩니다. 줄 콤보는 여러 턴에 걸쳐 쌓이고 정수로 곱하는 반면, 자석 연쇄는 턴이 끝나면 처음부터 다시 셉니다. 숫자는 `src/data.ts` 의 `CHAIN_STEP`.

카드는 10종이고 최대 5장까지 들 수 있습니다. 2줄 이상 지우거나 콤보 2·4·8…일 때 받고, 1줄만 지워도 30% 확률로 받습니다.
정리 폭탄(줄 2개), 십자 폭탄, 망치, 컬러 폭탄, 조커, 중력, 블록 교체, 블록 회전, 자력 전환(N/S 뒤집기), 자력 해제.

## 모드와 메뉴

- **튜토리얼**: 처음 시작하면 나옵니다. 정해 둔 판에서 줄 → 폭탄 → 밀기 → 바늘 자석 → 카드 순서로 직접 해 봅니다. 설정에서 다시 볼 수 있습니다.
- **일일 도전**: 날짜로 시드를 정해서 그날은 모두 같은 블록이 나옵니다. 블록 40개. 하루 첫 판에 보너스 코인.
- **업적** 14개, **설정**(음악, 효과음, 진동, 화면 흔들림 줄이기).
- **상점**: 스킨 6종. 스킨을 바꾸면 블록 모양과 함께 화면 테마(배경, 보드, 패널, 버튼 색)도 바뀝니다.
  기본(크림 종이) · 파스텔(연분홍) · 네온(밤) · 캔디(복숭아) · 메탈(강철 회색) · 보석(와인색 벨벳). 색 값은 `src/skins.ts` 의 `theme`.
- 저장은 `localStorage` 의 `magnetBlast.profile` 하나에 합니다.

## 언어

기본은 영어입니다. 처음 켜면 언어 선택창이 한 번 뜨고, 타이틀 오른쪽 아래 지구본 버튼이나 설정 → 언어에서 언제든 바꿀 수 있습니다.

영어, 중국어(간체), 힌디어, 스페인어, 아랍어, 프랑스어, 벵골어, 포르투갈어(브라질), 인도네시아어, 우르두어, 러시아어, 일본어, 한국어 (13개)

- 번역은 `src/i18n/<언어>.ts`. 영어 파일(`en.ts`)의 키를 다른 언어가 하나라도 빠뜨리면 타입 검사에서 걸립니다.
- 직역 대신 그 나라 게이머 말투로 썼고, 콤보·신기록·게임 오버·업적 이름 같은 곳에 현지 밈을 조금씩 섞었습니다 (예: 영어 "It's over 9000!", 일본어 "まだだ、まだ終わらんよ！", 중국어 "芜湖起飞", 포르투갈어 "Tá pegando fogo, bicho!", 힌디어 "पिक्चर अभी बाकी है!"). 정치적이거나 공격적인 밈은 넣지 않았습니다.
- 글꼴은 언어별로 고릅니다. 한국어·영어·인도네시아어는 Black Han Sans, 나머지는 기기의 시스템 글꼴(Noto 등)을 씁니다. 아랍어·우르두어는 오른쪽 정렬, 힌디어·벵골어·아랍 문자는 글자가 이어지므로 배너를 글자 단위로 쪼개지 않습니다.
- 번역 문구가 길면 버튼·제목 글자 크기를 자동으로 줄입니다.
- 원어민 검수는 아직 안 받았습니다. 출시 전에 언어별로 한 번씩 확인받는 걸 권합니다.

## 돈 버는 부분

- 판이 끝나면 점수의 4%를 코인으로 줍니다. 코인으로는 스킨을 삽니다. 이어하기는 한 판에 한 번, 보상형 광고를 보면 됩니다 (광고가 없는 웹 버전에는 이어하기가 없음). 스킨을 바꾸면 블록, 화면 색, 효과음 음색, 배경음악(타이틀·게임 각각)이 함께 바뀝니다. 점수에는 영향이 없습니다.
- 앱에서만: 보상형 광고(이어하기, 코인 두 배), 3판마다 전면 광고, 인앱 결제(광고 제거, 코인 1,000개).
- 수치는 `src/config.ts` 의 `ECONOMY` 에 있습니다.
- 웹에서 광고 흐름을 보려면 주소 뒤에 `?fakeads=1`.

광고와 결제는 실제 기기에서 아직 확인하지 못했습니다. 테스트는 웹에서 가짜 광고로 흐름만 봅니다.

## 출시

**웹 / itch.io**: `npm run itch` 로 만든 zip을 HTML 게임으로 올리면 됩니다. 세로 화면이라 540×960 정도가 맞습니다. 경로가 전부 상대 경로라 다른 정적 호스팅에도 `dist/` 를 그대로 올리면 됩니다.

**Android**: `npm run android:release` 하나로 웹 빌드 → Capacitor 동기화 → 서명된 APK·AAB까지 만듭니다.

- 결과물: `android/app/build/outputs/apk/release/app-release.apk` (폰에 바로 설치), `android/app/build/outputs/bundle/release/app-release.aab` (Play Console 업로드용)
- 필요한 것: JDK 21, Android SDK (platform 36, build-tools 36). `android/local.properties` 에 `sdk.dir=SDK경로`
- 서명: `android/keystore.properties` 에 키 파일 경로와 비밀번호를 적어 둡니다. 이 파일과 `.jks` 키 파일은 git 에 올리지 않습니다. 키를 잃어버리면 같은 앱으로 업데이트를 올릴 수 없으니 두 파일을 꼭 따로 백업해 두세요. Play Console에서는 "Play 앱 서명"을 켜고 이 키를 업로드 키로 씁니다
- 형식:
  ```
  storeFile=../release/magnet-blast-upload.jks
  storePassword=...
  keyAlias=magnetblast
  keyPassword=...
  ```
- 다음 버전을 올릴 때는 `android/app/build.gradle` 의 `versionCode` 를 1씩 올립니다
- 안드로이드 뒤로 가기: 게임 중에는 일시정지, 다른 화면에서는 타이틀로, 타이틀에서는 앱을 내립니다

**iOS**: Mac 필요. `npm run cap:sync` → `cd ios/App && pod install` → `npx cap open ios`. 결제 플러그인 때문에 SPM 대신 CocoaPods로 만들었습니다.

올리기 전에 바꿀 것:

- `src/config.ts` 광고 단위 ID (지금은 Google 테스트 ID), `testing: false`
- AdMob 앱 ID: `android/app/src/main/AndroidManifest.xml`, `ios/App/App/Info.plist`
- 인앱 상품 `remove_ads`, `coins_1000` 를 스토어에 같은 ID로 등록
- 앱 ID `com.magnetblast.game` (`capacitor.config.ts`, `android/app/build.gradle`). 한 번 올리면 못 바꿉니다
- 개인정보 처리방침: `public/privacy.html` 의 `[CONTACT EMAIL]` 을 바꿔서 웹에 올리고(GitHub Pages, itch.io 페이지 등), 그 주소를 `src/config.ts` 의 `PRIVACY_URL` 과 스토어 등록 화면에 넣습니다. 넣으면 설정 창에 버튼이 생깁니다
- 유럽 사용자 동의: AdMob 콘솔 → 개인정보 보호 및 메시지에서 GDPR 메시지를 만들어 두면 앱이 첫 실행 때 동의 창을 띄웁니다 (코드는 이미 들어 있음). iOS 추적 허용 창도 같은 곳에서 켭니다

## 코드

```
src/logic.ts        규칙과 턴 진행. 화면 코드 없음
src/data.ts         상수, 카드, 블록 모양
src/scenes/         Boot, Title, Game, Shop, Achievements
src/ui.ts           버튼, 창, 알림 등 공용 UI. 색은 테마에서 받아 씀
src/textures.ts     블록·카드·로고 텍스처를 캔버스로 그림
src/audio.ts        효과음, 음악, 진동
src/monetization.ts 광고, 인앱 결제
src/config.ts       광고 ID, 상품 ID, 경제 수치, 개인정보 처리방침 주소
src/i18n/           번역 (언어당 파일 하나)
tests/e2e.cjs       Playwright
```

화면은 720×1280 기준으로 짜고, 비율이 다른 화면에서는 가운데 맞춤으로 늘립니다. `main.ts` 에서 `maxTextures: 1` 을 켜 뒀는데, Phaser 4에서 여러 텍스처를 한 번에 그릴 때 카드와 글자가 엉뚱한 텍스처로 찍히는 일이 있어서입니다.

## 에셋

| 종류 | 출처 | 라이선스 |
| --- | --- | --- |
| 음악 | Komiku 11곡, Fupi 1곡 (스킨마다 타이틀·게임 한 곡씩) | CC0 |
| 효과음 | Kenney (Interface, Digital, Jingles), rubberduck | CC0 |
| 파티클, UI 아이콘 | Kenney | CC0 |
| 카드 아이콘 | Lorc, Delapouite (game-icons.net) | CC BY 3.0 |
| 글꼴 | Black Han Sans | OFL |

블록, 카드, 로고, 앱 아이콘은 코드로 그렸습니다. 코드 라이브러리 라이선스 전문은 `public/THIRD-PARTY-NOTICES.txt` (빌드에 같이 들어감). 자세한 목록은 `public/assets/CREDITS.txt`, 게임 안에서는 설정 → 만든 사람들.

## ElevenLabs 로 만드는 소리·그림

`scripts/elevenlabs-prompts.mjs` 에 효과음 16개, 배경음악 12곡, 키 아트 프롬프트가 있습니다.
`ELEVENLABS_API_KEY` 를 환경 변수로 넣고 `node scripts/elevenlabs-audio.mjs` 를 돌리면 없는 소리만 만들어서
원본은 `assets-src/elevenlabs/`, 게임용(음량 맞춤·모노)은 `public/assets/audio/` 에 넣습니다. 키는 파일이나 코드에 적지 않습니다.
비용은 효과음 1초에 약 10 크레딧, 음악 1분에 750 크레딧입니다 (전부 약 11,400).

## 테스트

`npm run build && npm run test:e2e`. 규칙(배치, 줄, 폭탄, 밀기, 고정 극, 고정 극 비율, 회전 중 배치), 카드 10종, 게임 오버와 코인, 이어하기, 일일 도전, 튜토리얼, 상점과 스킨별 테마, 자석 연쇄 배율, 언어 선택과 13개 언어 화면, 배경음악이 한 곡만 나오는지와 스킨마다 곡이 바뀌는지, 모바일 터치를 확인하고 콘솔 에러가 없어야 통과입니다.
