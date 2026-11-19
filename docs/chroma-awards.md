# Chroma Awards 제출 자료 (Game · Puzzle & Strategy)

제출 페이지: https://submit.chromaawards.com/ · 마감 2027-01-07 (시간대는 제출 페이지에서 확인)
카테고리는 한 곳에만 낼 수 있습니다. **Puzzle & Strategy** 로 냅니다.

## 체크리스트

- [x] 웹에서 설치 없이 플레이: https://magnet-blast-pi.vercel.app (공개, 로그인·비밀번호 없음, 검색 엔진 차단(noindex) 없음)
- [x] 게임 안 글자 영어 (기본 언어가 영어, 12개 언어 추가 지원)
- [ ] 게임플레이 영상: `magnet-blast-gameplay.mp4` 를 YouTube 에 **공개(Public)** 로 올리고 링크를 넣기. 규칙상 일부 공개(Unlisted)·비공개·비밀번호 링크는 실격이라 Google Drive 공유 링크나 YouTube 일부 공개는 쓰지 않기
- [ ] 제출자 만 18세 이상, 제재 국가 아님
- [ ] (선택) 사용한 도구 태그 + 증빙 → 도구 상 자동 후보
- [ ] (선택) SNS 공유 + @Chroma Awards 태그 → Submission of the Day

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
- 10 power cards (bombs, hammer, gravity, polarity flip…) earned by clearing lines, each leveling up to Lv10 the more you use it (bigger hammer, more bomb lines, triple-score joker)
- Daily Board: everyone gets the same 40 blocks each day, with a worldwide daily ranking
- Online rankings: daily, weekly and all-time, no sign-up needed
- 6 skins, each changing the whole look, the sound effects and the music
- 14 trophies, 13 languages, works with mouse and touch

**How to play**
Drag a block from the tray onto the board. Fill a full row or column to clear it. Opposite poles touching = 3×3 explosion. Same poles touching = push. The game ends when no block fits and you have no cards left.

**Made with**
Phaser 4, TypeScript, Vite; Capacitor for the Android build; Supabase (Postgres) for the online rankings. Built with Claude Code (Anthropic) as the coding partner.
All music (12 tracks, one title and one in-game track per skin) and all 16 sound effects were generated with ElevenLabs (Music v2.5 and Sound Effects v3), and the key art with ElevenLabs image generation; prompts are in scripts/elevenlabs-prompts.mjs. Particles and UI icons: Kenney (CC0). Card icons: Lorc and Delapouite, game-icons.net (CC BY 3.0). Font: Black Han Sans (OFL). Blocks, cards, logo and app icon are drawn in code. Full list in the in-game credits.

## 참고

- 심사 기준: Clever Systems(배우기 쉽고 파고들 맛), Clear Rules(긴 튜토리얼 없이 이해), Craft & Technical Execution(손맛, 메커닉, 아트, 오디오, 완성도)
- 에셋 권리: 대회 규칙은 "명시적 허락을 받은 에셋만" 입니다. 음악·효과음은 CC0, 카드 아이콘은 CC BY 3.0 (게임 안 크레딧에 출처 표기) 이라 해당합니다
- 도구 상: ElevenLabs 로 배경음악 12곡·효과음 16개·키 아트를 만들었으므로 제출할 때 **ElevenLabs** 를 태그하고, 증빙으로 `scripts/elevenlabs-prompts.mjs`(프롬프트)와 ElevenLabs 생성 기록 화면 캡처를 첨부하세요
