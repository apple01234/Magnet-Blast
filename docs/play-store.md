# Google Play 등록 정보 모음 · 등록 방법

패키지 `com.magnetblast.game` · 버전 1.0.1 (versionCode 56, 도움말 창 추가 · 정식 출시 첫 버전은 1.0.0 (55) · 테스트 트랙에는 1.9.5 (54)까지 올라가 있어 versionCode 는 55 부터) · 무료 + 광고 + 인앱 구매

## 0. 준비물 (파일 위치)

| 항목 | 파일 | 규격 |
| --- | --- | --- |
| 앱 번들 | GitHub 릴리즈 `v1.0.1` 의 `MagnetBlast-1.0.1.aab` (또는 로컬 `android:release`) | 업로드 키로 서명됨 |
| 앱 아이콘 | `release/store/icon-512.png` (또는 `public/icon-512.png`) | 512×512 PNG |
| 그래픽 이미지 | `release/store/feature-graphic-en.png`, `feature-graphic-ko.png` | 1024×500 PNG |
| 휴대폰 스크린샷 | `release/store/screenshots/ko/*.png`, `en/*.png` | 1080×1920, 8장씩 |
| 출시 노트 | `docs/release-notes-1.0.1.txt` (1.0.0 은 게임 소개 `docs/release-notes-1.0.0.txt`) | 14개 언어, 언어 태그 형식, 언어마다 500자 이하 |
| 홍보 영상 (선택) | `release/store/video/magnet-blast-trailer-en-landscape.mp4`, `-ko-landscape.mp4` | YouTube 에 올린 뒤 주소만 입력 |
| 개인정보처리방침 | https://magnet-blast-fp.vercel.app/privacy.html | 연락처 copycats0324@gmail.com |
| 서비스 약관 | https://magnet-blast-fp.vercel.app/terms.html | 영어·한국어, 준거법 대한민국 |

## 1. 앱 만들기

Play Console → 앱 만들기

- 앱 이름: `Magnet Blast`
- 기본 언어: 영어(미국) en-US (한국어 등록정보는 번역으로 추가)
- 앱 또는 게임: **게임** / 무료 또는 유료: **무료**
- 선언 2개(개발자 프로그램 정책, 미국 수출 법규) 체크

## 2. 앱 설정 (대시보드의 "앱 설정" 항목)

### 2-1. 개인정보처리방침
- 주소: `https://magnet-blast-fp.vercel.app/privacy.html`
- 연락처: copycats0324@gmail.com (게임 설정 화면에도 개인정보 처리방침 버튼이 있음)

### 2-2. 앱 액세스
- "모든 기능을 특별한 액세스 권한 없이 이용할 수 있음" (로그인 없음)

### 2-3. 광고
- 앱에 광고가 있나요? **예** (AdMob 보상형·전면)

### 2-4. 콘텐츠 등급
- `docs/content-rating.md` 대로 답하면 IARC 3+ / 전체이용가

### 2-5. 타겟층 및 콘텐츠
- 타겟 연령: **13–15, 16–17, 18세 이상** (13세 미만 제외. 가족 정책 요건을 피하고 개인정보처리방침과 맞춤)
- 아동이 의도치 않게 관심을 가질 수 있나요? **아니요**

### 2-6. 데이터 보안
- 데이터를 수집하거나 공유하나요? **예**
- 전송 중 암호화? **예**
- 계정 만들기: **없음** (계정 삭제 URL 불필요)

| 데이터 유형 | 수집 | 공유 | 목적 | 비고 |
| --- | --- | --- | --- | --- |
| 기기 또는 기타 ID | 예 | 예 | 광고·마케팅, 분석, 사기 방지 | AdMob 광고 ID |
| 기기 또는 기타 ID | 예 | 아니요 | 앱 기능 | 순위표용 무작위 플레이어 코드(해시만 저장) |
| 앱 활동 → 앱 상호작용 | 예 | 예 | 광고·마케팅, 분석 | AdMob |
| 앱 활동 → 기타 작업 | 예 | 아니요 | 앱 기능 | 게임 점수(순위표) |
| 앱 활동 → 기타 사용자 생성 콘텐츠 | 예 | 아니요 | 앱 기능 | 순위표 이름(공개) |
| 앱 정보 및 성능 → 비정상 종료 로그, 진단 | 예 | 예 | 분석 | AdMob SDK |

- 수집이 필수인가요? 광고 ID·앱 상호작용은 "필수"(광고가 앱에 기본 포함), 점수·이름은 "선택"(순위표를 안 쓰면 보내지 않음) 으로 두면 됩니다.
- 결제는 Google Play 결제가 처리하므로 "구매 기록"은 적지 않아도 됩니다.

### 2-7. 광고 ID
- 앱이 광고 ID 를 사용하나요? **예** → 용도: **광고 또는 마케팅**, **분석** (매니페스트에 `AD_ID` 권한이 들어 있음)

### 2-8. 나머지
- 정부 앱: 아니요 / 금융 기능: 해당 없음 / 건강: 해당 없음 / 뉴스 앱: 아니요

### 2-9. 앱 카테고리 · 연락처
- 앱 유형: 게임 / 카테고리: **퍼즐**
- 태그 (최대 5개): 퍼즐, 블록 퍼즐, 캐주얼, 싱글 플레이어, 오프라인
- 이메일 주소: `copycats0324@gmail.com`
- 웹사이트: `https://magnet-blast-fp.vercel.app`

## 3. 기본 스토어 등록정보

### 영어 (en-US, 기본)

**앱 이름 (30자)**
```
Magnet Blast
```

**간단한 설명 (80자)**
```
Block puzzle with magnets: opposite poles explode, same poles push blocks away.
```

**자세한 설명 (4000자)**
```
Drop blocks, clear lines, and let the magnets do the rest.

Magnet Blast is an 8x8 block puzzle where some blocks are magnets. Put a north pole next to a south pole and they snap together and explode. Put two equal poles side by side and they shove each other, sometimes pushing blocks right off the board. One move can clear a line, start a push, finish another line and set off a bomb, all in one chain.

HOW TO PLAY
• Drag blocks onto the board. Fill a row or column to clear it
• N + S = BOOM. N + N or S + S = push
• Compass needles spin when they land and follow a fixed pole within two cells
• Clear lines and set off chains to earn cards, then play them when you are stuck

WHAT'S INSIDE
• 19 power cards, from Hammer and Cross to Laser, Vortex and Tunneling. Each card levels up as you use it
• 100 hand-made stages in five chapters, with ice, stone, chains, time bombs, paint, lightning and four boss stages
• Normal mode with online rankings, plus Daily Board, Weekly, Time Attack and a relaxed Zen mode
• Fever Time: fill the gauge and score double for 10 seconds
• Treasure chests and prism blocks for surprise rewards
• 12 skins that change the blocks, screen colors and sound effects, many with their own music
• Daily missions, 37 trophies, titles and a 7-day check-in
• Left-handed layout, color-blind mode and a low effects mode for older phones
• 14 languages
• No sign-up. Your progress stays on your phone

Fair play: the Daily Board gives everyone the same blocks in the same order, so the daily leaderboard is about skill, not luck.

Short sessions, big chain reactions. How far can your magnets take you?
```

### 한국어 (ko-KR)

**앱 이름 (30자)**
```
Magnet Blast
```

**간단한 설명 (80자)**
```
자석 블록 퍼즐! 다른 극은 붙어서 펑, 같은 극은 블록을 밀어내요
```

**자세한 설명 (4000자)**
```
블록을 놓고, 줄을 지우고, 나머지는 자석에게 맡기세요.

마그넷 블라스트는 블록 일부가 자석인 8x8 블록 퍼즐입니다. N과 S를 붙이면 끌어당기며 터지고, 같은 극끼리 붙이면 서로 밀어내 블록을 판 밖으로 밀어내기도 합니다. 블록 하나로 줄을 지우고, 밀어내고, 또 줄을 채우고, 폭탄까지 터지는 연쇄가 한 번에 일어납니다.

플레이 방법
• 블록을 끌어서 판에 놓기. 가로줄이나 세로줄을 채우면 사라져요
• N + S = 펑! N + N, S + S = 밀어내기
• 나침반 바늘은 놓으면 돌다가 2칸 안의 고정 극을 따라 멈춰요
• 줄을 지우고 연쇄를 터뜨리면 카드를 얻고, 막혔을 때 꺼내 쓰세요

들어 있는 것
• 망치·십자 폭탄부터 레이저·소용돌이·양자 터널링까지 카드 19종. 쓸수록 레벨이 올라요
• 챕터 5개, 손으로 짠 스테이지 100개. 얼음·돌·사슬·시한폭탄·페인트·번개와 보스 스테이지 4개
• 온라인 순위표가 있는 일반 모드, 일일 도전·주간 도전·타임어택·무한 모드
• 피버 타임: 게이지를 채우면 10초 동안 점수 2배
• 보물상자·프리즘 블록
• 블록·화면 색·효과음이 바뀌는 스킨 12종 (여럿은 전용 음악까지)
• 오늘의 미션, 업적 37개, 칭호, 7일 출석 체크
• 왼손 배치, 색약 모드, 오래된 폰을 위한 효과 줄이기
• 14개 언어 지원
• 가입 없이 바로 시작, 기록은 내 폰에 저장

공정한 경쟁: 일일 도전은 모두에게 같은 블록을 같은 순서로 줘서, 운이 아니라 실력으로 순위를 겨룹니다.

짧게 즐기고 크게 터뜨리는 퍼즐. 내 자석으로 어디까지 갈 수 있을까요?
```

### 그래픽 (2026-12-02 새로 만듦, 1.9.2 화면)
- 앱 아이콘: `release/store/icon-512.png` (512×512)
- 그래픽 이미지: `release/store/feature-graphic-en.png`, `feature-graphic-ko.png` (1024×500, 언어별)
- 휴대폰 스크린샷 8장씩 (1080×1920): 영어 등록정보에 `release/store/screenshots/en`, 한국어에 `screenshots/ko`
  1 자석 폭발(N+S) · 2 같은 극 밀어내기 · 3 카드 · 4 피버 타임 · 5 스테이지 목록 · 6 보스 스테이지 · 7 스킨 상점 · 8 모드
- 동영상 (선택): `release/store/video/` 의 트레일러를 YouTube 에 올리고 주소 입력. 등록정보 동영상은 가로 영상을 권장
  - 가로 1920×1080: `magnet-blast-trailer-en-landscape.mp4`, `-ko-landscape.mp4`
  - 세로 1080×1920 (쇼츠·SNS용): `magnet-blast-trailer-en-portrait.mp4`, `-ko-portrait.mp4`
- 태블릿 스크린샷: 선택 (없어도 출시 가능)

다른 12개 언어 등록정보는 "번역 추가"에서 Google 번역으로 채우거나, 필요하면 따로 써 드립니다.

## 4. 인앱 상품 (수익 창출 → 제품 → 인앱 상품)

판매자 계정(결제 프로필)을 먼저 만들어야 합니다. AAB 를 한 번 올린 뒤에 상품을 만들 수 있습니다.

| 제품 ID | 이름 | 유형 | 가격 (기준) |
| --- | --- | --- | --- |
| `remove_ads` | 광고 제거 / Remove Ads | 일회성 (소비 안 됨) | US$2.99 |
| `coins_5000` | 코인 5,000개 / 5,000 Coins | 일회성 (소비됨) | US$1.99 |

제품 ID 는 게임 코드와 **정확히 같아야** 합니다. 만든 뒤 "활성화"를 눌러야 앱에 가격이 뜹니다.

## 5. 테스트 → 프로덕션

1. **내부 테스트**: 테스트 → 내부 테스트 → 새 버전 만들기
   - "Play 앱 서명" 사용 (Google 이 앱 서명 키 관리, 업로드 키로 서명된 `.aab`만 업로드 가능)
   - AAB 업로드, 출시 이름 `1.0.0 (55)`, 출시 노트는 `docs/release-notes-1.0.0.txt` 그대로 붙여넣기
   - 테스터 이메일을 넣고 링크로 설치해 광고·결제·뒤로가기·순위표를 확인
2. **비공개 테스트 (개인 개발자 계정이면 필수)**: 2023년 11월 13일 이후 만든 개인 계정은 **테스터 12명 이상이 14일 연속** 참여한 비공개 테스트를 거쳐야 프로덕션 액세스를 신청할 수 있습니다. 조직 계정은 해당 없음.
3. **프로덕션**: 국가/지역 선택 → 새 버전 만들기 (같은 AAB 또는 테스트 버전 승격) → 검토 전송. 첫 검토는 보통 며칠 걸립니다.

### 프로덕션 검토 전송 전 최종 체크리스트
- [ ] **서명 키 확인**: GitHub 저장소 Secrets (`ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`) 또는 로컬 `android/keystore.properties`에 실제 업로드 키가 들어 있어 `-unsigned.aab`가 아닌 서명된 `.aab`가 생성되었는지 확인
- [ ] **인앱 상품 활성화**: Play Console → 수익 창출 → 제품 → 인앱 상품에서 `remove_ads`·`coins_5000` 두 상품 모두 **활성** 상태인지 확인
- [ ] **광고 ID·데이터 보안**: 광고 ID 사용 **예**(광고·분석), 매니페스트 `AD_ID` 포함, 데이터 보안 표 일치 확인
- [ ] **AdMob GDPR(UMP) 메시지**: 유럽·영국 배포 시 AdMob 콘솔 → 개인 정보 보호 및 메시지에서 유럽 규정 메시지를 게시했는지 확인 (앱 설정의 "광고 개인정보" 버튼이 자동으로 연동됨)
- [ ] **스토어 연락처 웹사이트**: Play Console 스토어 설정 웹사이트에 `https://magnet-blast-fp.vercel.app` 입력 (`app-ads.txt` 확인용)
- [ ] **실기기 최종 스모크 테스트**: 보상형 광고(코인 2배·이어하기·힌트), 출석 보상형 전면 광고, 전면 광고(4판째부터 전환 직전에만 노출), 인앱 결제 테스트 카드, 시스템 뒤로가기(창 닫기 → 일시정지 → 두 번 눌러 종료), 온라인 순위표 점수 제출 확인

### 업로드할 때 나오는 경고
- **ReTrace 매핑 파일(.txt/.map)**: 이 앱은 코드 난독화(R8/ProGuard, `minifyEnabled false`)를 쓰지 않아 매핑 파일이 없습니다. **올리지 않고 넘어가면 됩니다.** 경고일 뿐 출시는 막지 않습니다.
- **네이티브 디버그 기호**: 마찬가지로 경고만 뜨며 무시해도 됩니다.
- 같은 앱을 다시 올릴 때는 versionCode 를 3, 4… 로 올려서 새로 빌드해야 합니다.

## 6. 출시 후 AdMob 연결

1. AdMob → 앱 → Magnet Blast → 앱 설정 → **앱 스토어 연결**에서 Play 스토어 앱을 찾아 연결
2. **app-ads.txt**: Play 등록정보의 웹사이트 주소 루트에 있어야 합니다. 이 저장소의 `public/app-ads.txt` 가 `https://magnet-blast-fp.vercel.app/app-ads.txt` 로 배포되어 있으니, 웹사이트 칸에 `https://magnet-blast-fp.vercel.app` 를 넣으면 AdMob 이 하루쯤 뒤 확인합니다.
3. 개인정보처리방침 주소가 정해지면 게임 설정 화면에도 버튼이 생기게 `src/config.ts` 의 `PRIVACY_URL` 에 넣습니다.
