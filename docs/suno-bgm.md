# 마그넷 블라스트 Suno 프롬프트

디코딩 후 최대 피크가 기존 기준인 −1 dBTP를 넘는 곡은 수묵, 마법소녀, 8비트의 타이틀·플레이곡입니다. 공통 문장 뒤에 해당 곡의 문장을 붙이세요.

> Instrumental background music for a casual mobile block puzzle. No vocals, lyrics, or spoken words. Clean transients and moderate dynamics with space for game sound effects. Start immediately and end on a bar that flows naturally into the opening. Avoid cinematic intros, big drops, and long reverb tails.

| 곡 | 대상 파일 | Suno에 붙일 문장 |
|---|---|---|
| 수묵 타이틀 | `bgm_ink_title.mp3` | 82 BPM, around 60 seconds. Gentle gayageum-inspired plucks, a soft bamboo flute motif, sparse wooden percussion. Calm and warm. |
| 수묵 플레이 | `bgm_ink_game.mp3` | 104 BPM, around 90 seconds. Playful pentatonic plucks, dry woodblocks, soft bass pulse. Steady, spacious rhythm for concentration. |
| 마법소녀 타이틀 | `bgm_magical_title.mp3` | 88 BPM, around 60 seconds. Celesta, soft pizzicato strings, delicate brushed percussion. A warm, quietly sparkling melody. |
| 마법소녀 플레이 | `bgm_magical_game.mp3` | 112 BPM, around 90 seconds. Bouncy mallet melody, light synth bass, crisp soft claps. Bright arcade pop with restrained highs. |
| 8비트 타이틀 | `bgm_pixel_title.mp3` | 94 BPM, around 60 seconds. Rounded square-wave melody, triangle bass, sparse noise-channel percussion. Cozy handheld-console chiptune. |
| 8비트 플레이 | `bgm_pixel_game.mp3` | 118 BPM, around 90 seconds. Short pulse-wave motifs, even triangle bassline, soft noise percussion. Energetic without shrill leads. |

교체할 원본을 받으면 마디 경계에서 반복이 자연스러운지 확인하고 −16 LUFS, −1 dBTP 이하로 맞춥니다. 인코딩한 MP3를 다시 측정한 뒤 이름에 맞춰 `public/assets/audio/`에 넣습니다.
