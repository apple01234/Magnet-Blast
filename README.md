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

카드는 10종이고 최대 5장까지 들 수 있습니다. 2줄 이상 지우거나 콤보 2·4·8…일 때 받고, 1줄만 지워도 30% 확률로 받습니다.
정리 폭탄(줄 2개), 십자 폭탄, 망치, 컬러 폭탄, 조커, 중력, 블록 교체, 블록 회전, 자력 전환(N/S 뒤집기), 자력 해제.

## 모드와 메뉴

- **튜토리얼**: 처음 시작하면 나옵니다. 정해 둔 판에서 줄 → 폭탄 → 밀기 → 바늘 자석 → 카드 순서로 직접 해 봅니다. 설정에서 다시 볼 수 있습니다.
- **오늘의 판**: 날짜로 시드를 정해서 그날은 모두 같은 블록이 나옵니다. 블록 40개. 하루 첫 판에 보너스 코인.
- **업적** 14개, **설정**(음악, 효과음, 진동, 화면 흔들림 줄이기).
- **상점**: 스킨 6종. 스킨을 바꾸면 블록 모양과 함께 화면 테마(배경, 보드, 패널, 버튼 색)도 바뀝니다.
  기본(크림 종이) · 파스텔(연분홍) · 네온(밤) · 캔디(복숭아) · 메탈(강철 회색) · 보석(와인색 벨벳). 색 값은 `src/skins.ts` 의 `theme`.
- 저장은 `localStorage` 의 `magnetBlast.profile` 하나에 합니다.

## 돈 버는 부분

- 판이 끝나면 점수의 4%를 코인으로 줍니다. 코인으로 스킨을 사거나 이어하기(150)를 합니다. 스킨은 보이는 것만 바뀌고 점수에는 영향이 없습니다.
- 앱에서만: 보상형 광고(이어하기, 코인 두 배), 3판마다 전면 광고, 인앱 결제(광고 제거, 코인 1,000개).
- 수치는 `src/config.ts` 의 `ECONOMY` 에 있습니다.
- 웹에서 광고 흐름을 보려면 주소 뒤에 `?fakeads=1`.

광고와 결제는 실제 기기에서 아직 확인하지 못했습니다. 테스트는 웹에서 가짜 광고로 흐름만 봅니다.

## 출시

**웹 / itch.io**: `npm run itch` 로 만든 zip을 HTML 게임으로 올리면 됩니다. 세로 화면이라 540×960 정도가 맞습니다. 경로가 전부 상대 경로라 다른 정적 호스팅에도 `dist/` 를 그대로 올리면 됩니다.

**Android**: `npm run cap:sync` → `npx cap open android` → Android Studio에서 서명된 AAB 생성.

**iOS**: Mac 필요. `npm run cap:sync` → `cd ios/App && pod install` → `npx cap open ios`. 결제 플러그인 때문에 SPM 대신 CocoaPods로 만들었습니다.

올리기 전에 바꿀 것:

- `src/config.ts` 광고 단위 ID (지금은 Google 테스트 ID), `testing: false`
- AdMob 앱 ID: `android/app/src/main/AndroidManifest.xml`, `ios/App/App/Info.plist`
- 인앱 상품 `remove_ads`, `coins_1000` 를 스토어에 같은 ID로 등록
- 앱 ID `com.magnetblast.game` (`capacitor.config.ts`, `android/app/build.gradle`). 한 번 올리면 못 바꿉니다
- 개인정보처리방침 URL (광고 SDK 때문에 필요)

## 코드

```
src/logic.ts        규칙과 턴 진행. 화면 코드 없음
src/data.ts         상수, 카드, 블록 모양
src/scenes/         Boot, Title, Game, Shop, Achievements
src/ui.ts           버튼, 창, 알림 등 공용 UI. 색은 테마에서 받아 씀
src/textures.ts     블록·카드·로고 텍스처를 캔버스로 그림
src/audio.ts        효과음, 음악, 진동
src/monetization.ts 광고, 인앱 결제
src/config.ts       광고 ID, 상품 ID, 경제 수치
tests/e2e.cjs       Playwright
```

화면은 720×1280 기준으로 짜고, 비율이 다른 화면에서는 가운데 맞춤으로 늘립니다. `main.ts` 에서 `maxTextures: 1` 을 켜 뒀는데, Phaser 4에서 여러 텍스처를 한 번에 그릴 때 카드와 글자가 엉뚱한 텍스처로 찍히는 일이 있어서입니다.

## 에셋

| 종류 | 출처 | 라이선스 |
| --- | --- | --- |
| 음악 | Komiku "Chill Out Theme", "Get Ready" | CC0 |
| 효과음 | Kenney (Interface, Digital, Jingles), rubberduck | CC0 |
| 파티클, UI 아이콘 | Kenney | CC0 |
| 카드 아이콘 | Lorc, Delapouite (game-icons.net) | CC BY 3.0 |
| 글꼴 | Black Han Sans | OFL |

블록, 카드, 로고, 앱 아이콘은 코드로 그렸습니다. 자세한 목록은 `public/assets/CREDITS.txt`, 게임 안에서는 설정 → 만든 사람들.

## 테스트

`npm run build && npm run test:e2e`. 규칙(배치, 줄, 폭탄, 밀기, 고정 극, 고정 극 비율, 회전 중 배치), 카드 10종, 게임 오버와 코인, 이어하기, 오늘의 판, 튜토리얼, 상점과 스킨별 테마, 배경음악이 한 곡만 나오는지, 모바일 터치를 확인하고 콘솔 에러가 없어야 통과입니다.
