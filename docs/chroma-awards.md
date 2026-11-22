# Chroma Awards 제출 자료 (Game · Puzzle & Strategy)

제출 페이지: https://submit.chromaawards.com/ · 제출 기간 2026-10-19 ~ **2027-01-07 23:45 (미국 태평양 시간)** = 한국 시간 2027-01-08 16:45
심사 2027-01-07 ~ 02-10, 발표 2027-02-11 무렵. 카테고리는 **Puzzle & Strategy** 로 냅니다.
1차 심사(통과/탈락 + 점수)가 끝나면 제출물을 고칠 수 없습니다. 먼저 초안으로 저장해 두고 다 채운 뒤 제출하세요.

## 체크리스트 (2026-11-22 공식 규칙 기준)

- [x] 웹에서 설치 없이 플레이: https://magnet-blast-pi.vercel.app (공개, 로그인·비밀번호 없음, 검색 엔진 차단(noindex) 없음)
- [x] 게임 안 글자 영어 (기본 언어가 영어, 12개 언어 추가 지원)
- [ ] 게임플레이 영상: `release/chroma/magnet-blast-gameplay.mp4`(2026-11-22 다시 녹화, 바뀐 문구 반영)를 YouTube 에 **공개(Public)** 로 올리고 링크를 넣기. 규칙상 링크는 갤러리에 퍼 올 수(embed) 있어야 하고 비공개·일부 공개(Unlisted)·비밀번호 링크는 안 됩니다. Google Drive 공유 링크도 쓰지 않기
- [ ] **다운로드 링크 (필수)**: Google Play 공개 주소, 또는 GitHub 릴리즈의 서명된 APK 주소
- [ ] 길이 제한: 카테고리마다 다르니 제출 페이지의 Puzzle & Strategy 안내 확인 (영상은 66초)
- [ ] **썸네일 (필수)**: `public/og.png` (1200×630) 또는 `release/store/keyart-1920x1080.png`
- [ ] 제출자 만 18세 이상, 제재 국가 거주자 아님, 공무원(국가·지방 기관 직원)이나 그 가족 아님
- [ ] 회사 이름이 아니라 **개인** 자격으로 제출 (팀이면 대표 1명이 제출)
- [ ] 다른 회사 작품(캐릭터·명대사 등) 쓰지 않기: 아래 「규칙상 고칠 것」 참고
- [ ] AI 도구 사용을 숨기지 않고 정확히 적기: 음악은 ElevenLabs 만이 아니라 Google Lyria 3 Pro 곡과 사용자 제공 퐁크 노래도 있음
- [ ] (선택) 트리거 경고: 폭발 섬광·화면 흔들림이 있음 → 설명 끝에 한 줄 (아래 문구에 넣어 둠)
- [ ] (선택) 도구 태그 **ElevenLabs** + 증빙(간단한 설명, 생성 기록 화면 캡처, 대략적인 비율) → ElevenLabs 상 후보
- [ ] (선택) SNS 공유 + @Chroma Awards 태그 → Submission of the Day

## 다른 작품·상표 문구 정리 (1.3.5 에서 고침)

규칙 3.8.3.4: 다른 회사 작품(브랜드·캐릭터·영상 등)은 "공정 이용이라도" 허락 없이 쓰지 말 것. 게임 문구에서 아래를 바꿨습니다.

| 언어 | 전 | 후 | 출처 |
| --- | --- | --- | --- |
| 영어 | IT'S OVER 9000! / Over 9000 | OFF THE CHARTS! / Off the Charts | 드래곤볼 |
| 영어 | NOT TODAY! | NOT DONE YET! | 왕좌의 게임 대사와 겹침 |
| 영어 외 9개 | Taste the Rainbow (무지개 맛) | Rainbow Burst (무지개 폭발) | 스키틀즈 광고 문구 |
| 일본어 | まだだ、まだ終わらんよ！ | まだまだいける！ | 기동전사 건담 |
| 중국어 | 芜湖起飞 / 真香 / 降维打击 | 燃爆全场 / 好看 / 碾压全场 | 방송인 유행어, 예능 장면, 소설 「삼체」 |
| 힌디어·우르두어 | पिक्चर अभी बाकी है | खेल अभी बाकी है | 영화 「Om Shanti Om」 대사 |
| 힌디어 | झक्कास | शानदार | 배우 유행어 |
| 포르투갈어 | TÁ PEGANDO FOGO, BICHO! | SOBRECARGA TOTAL! | 방송인 유행어 |
| 러시아어 | Стильно, модно, молодёжно | Выглядит круто | 광고 문구 |

남은 말투(yyds, 神回キタ, ШОК КОНТЕНТ 등)는 특정 작품·사람의 것이 아닌 흔한 인터넷 말입니다.

## 붙여 넣을 문구 (영어)

**Title**
Magnet Blast

**One-liner**
A block puzzle where every block is a magnet: opposite poles explode, same poles shove whole rows off the board.

**Description**
Magnet Blast takes the familiar "drag blocks onto an 8×8 board, fill a line to clear it" puzzle and adds one rule: some blocks are magnets.

Put a north pole next to a south pole and they snap together and blow up everything in a 3×3 area. Put two like poles together and they repel, pushing every block behind them one cell over — anything pushed off the edge shatters for points. Spinning magnets pick a random direction each time they land, while fixed N and S blocks always show the same pole, so you can plan around them.

Every move is a small plan: clear a line now, or set up a pair of magnets so the next block sets off a chain? Magnet reactions in the same turn chain together, and each step multiplies the score (×1, ×1.5, ×2, ×2.5…). Four blasts in one turn trigger a Magnetic Overload.

- Learn it in one minute: an interactive 5-step tutorial you can skip
- 30 hand-made stages with 3-star goals, plus endless, Daily Board and Time Attack modes
- 13 power cards (bombs, hammer, gravity, polarity flip, laser…) earned by clearing lines; level them up to Lv10 with coins once you've used them enough
- Fever time, treasure chests and prism blocks, 3 daily missions
- Online rankings: daily, weekly, all-time and Time Attack, no sign-up needed
- 10 skins, each changing the whole look, the sound effects and the music
- 24 trophies, 13 languages, works with mouse and touch

Note: contains bright explosion flashes and screen shake. "Reduce motion" in Settings turns the shake off.

**How to play**
Drag a block from the tray onto the board. Fill a full row or column to clear it. Opposite poles touching = 3×3 explosion. Same poles touching = push. The game ends when no block fits and you have no cards left.

**Made with**
Phaser 4, TypeScript, Vite; Capacitor for the Android build; Vercel Functions + Neon Postgres for the online rankings. Built with Claude Code (Anthropic) as the coding partner.
Music: 12 tracks generated with ElevenLabs Music v2.5 and 6 tracks with Google Lyria 3 Pro (all instrumental); the Phonk skin plays 13 original phonk songs, one per language, made by the developer. All 16 sound effects were generated with ElevenLabs Sound Effects v3, and the key art with ElevenLabs image generation; prompts are in scripts/elevenlabs-prompts.mjs. Particles and UI icons: Kenney (CC0). Card icons: Lorc and Delapouite, game-icons.net (CC BY 3.0). Font: Black Han Sans (OFL). Blocks, cards, logo and app icon are drawn in code. Full list in the in-game credits.

## 참고

- 심사 기준 (각 25%): 주제·부문 목적(규칙 준수, 게임성) / 창의성·AI 활용(억지스럽지 않은 쓰임) / 완성도·기술(버그 없음, 깔끔한 화면) / 소리·감정(오디오 믹스, 음악이 장면과 맞는지)
- 음악 규칙: 직접 만든 곡, 라이선스 있는 곡, 허락받은 곡, AI 로 전부 만든 곡만 됩니다. ElevenLabs·Lyria 곡은 AI 생성이라 해당합니다. **퐁크 13곡**은 직접 만들었거나 권리가 있는 곡이어야 하고, 실제 가수 목소리를 흉내 냈으면 안 됩니다(딥페이크 금지)
- 에셋 권리: 파티클·아이콘은 CC0, 카드 아이콘은 CC BY 3.0 (게임 안 크레딧에 출처 표기)
- 도구 상: ElevenLabs 로 효과음 16개 전부·배경음악 12곡·키 아트를 만들었으므로 **ElevenLabs** 를 태그하고, 증빙으로 `scripts/elevenlabs-prompts.mjs`(프롬프트)와 ElevenLabs 생성 기록 화면 캡처, 대략적인 비율(예: 효과음 100%, 인스트루멘털 배경음악 18곡 중 12곡)을 적으세요
- 상을 받으면 본인 확인 서류와 세금 서류(한국 거주자는 W-8BEN)를 내야 합니다
- 제출하면 ElevenLabs 와 후원사가 홍보에 쓸 수 있는 비독점 사용권을 줍니다(저작권은 그대로 본인). 스트리밍 배포 동의는 선택입니다
