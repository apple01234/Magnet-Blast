// ElevenLabs 로 만든 소리의 프롬프트 목록. key = public/assets/audio/<key>.mp3
// 게임 톤: 밝고 손맛 있는 자석 블록 퍼즐. 효과음은 짧고 깔끔하게, 음악은 가사 없는 반복용

export const SFX = [
  { key: 'ui_click', seconds: 0.5, prompt: 'Short crisp UI button click, soft rounded plastic tap, clean bright mobile puzzle game interface sound' },
  { key: 'ui_back', seconds: 0.5, prompt: 'Short soft UI back button tap, lower pitched gentle click with a tiny downward swish, mobile game menu' },
  { key: 'ui_toggle', seconds: 0.5, prompt: 'Crisp plastic toggle switch being flicked, two quick clear clicks, bright and clearly audible, clean mobile game settings UI sound' },
  { key: 'ui_error', seconds: 0.6, prompt: 'Short soft error sound, two quick low descending muted blips, friendly mobile game UI, not harsh' },
  { key: 'ui_buy', seconds: 1.2, prompt: 'Cheerful purchase confirmation, coin clink followed by a bright sparkle chime, mobile game shop' },
  { key: 'drop', seconds: 0.5, prompt: 'Chunky plastic block landing on a puzzle board, soft thud with a satisfying click, tactile and clean' },
  { key: 'snap', seconds: 0.7, prompt: 'Two strong magnets snapping together, sharp metallic clack with a short electric zap, punchy' },
  { key: 'crush', seconds: 1.6, prompt: 'Punchy cartoon magnetic explosion, deep round boom with sparkly debris and a short electric crackle, arcade puzzle game' },
  { key: 'shatter', seconds: 1.0, prompt: 'Bright glassy block shattering into small pieces, crunchy crisp break with tinkling shards, arcade puzzle game' },
  { key: 'card_use', seconds: 0.9, prompt: 'Playing card flick and whoosh followed by a magical activation shimmer, short and snappy' },
  { key: 'card_get', seconds: 0.9, prompt: 'Magical card reward pickup, soft paper flip with a bright rising sparkle chime' },
  { key: 'coin', seconds: 0.5, prompt: 'Single bright coin pickup ding, clean metallic arcade game sound' },
  { key: 'jingle_achieve', seconds: 2.0, prompt: 'Short triumphant achievement unlocked jingle, bright bells and synth pluck rising arpeggio, game trophy sound' },
  { key: 'jingle_best', seconds: 2.5, prompt: 'Short celebratory new high score fanfare, upbeat brass stab with sparkles and a small cheer, mobile game' },
  { key: 'jingle_over', seconds: 2.0, prompt: 'Short game over jingle, gentle descending marimba melody, playful and soft, not sad' },
  { key: 'jingle_reward', seconds: 1.5, prompt: 'Short reward collected jingle, cascade of coins with cheerful chimes, mobile game' },
];

// 스킨마다 타이틀(차분)·게임(경쾌) 한 곡씩. 가사 없음, 반복 재생
const BASE = 'instrumental background music for a casual mobile puzzle game, steady groove, no vocals, loop-friendly ending';
export const MUSIC = [
  { key: 'bgm_classic_title', seconds: 60, prompt: `Warm cozy title theme, marimba melody, soft acoustic guitar, light shaker, relaxed 92 BPM, ${BASE}` },
  { key: 'bgm_classic_game', seconds: 90, prompt: `Upbeat focused puzzle music, plucky marimba and pizzicato strings, bouncy bass, light drums, cheerful 112 BPM, ${BASE}` },
  { key: 'bgm_pastel_title', seconds: 60, prompt: `Dreamy soft title theme, music box and glockenspiel over warm pads, gentle and cute, 84 BPM, ${BASE}` },
  { key: 'bgm_pastel_game', seconds: 90, prompt: `Cute light puzzle music, kalimba, glockenspiel, soft synth pads, lo-fi drums, sweet and calm, 100 BPM, ${BASE}` },
  { key: 'bgm_neon_title', seconds: 60, prompt: `Chill retro synthwave title theme, slow arpeggiated synths, warm analog pads, night city mood, 90 BPM, ${BASE}` },
  { key: 'bgm_neon_game', seconds: 90, prompt: `Driving synthwave arcade music, pulsing arpeggios, punchy drum machine, bright lead synth, energetic 120 BPM, ${BASE}` },
  { key: 'bgm_candy_title', seconds: 60, prompt: `Sweet bubbly title theme, playful synth plucks, ukulele, soft claps, candy-pop mood, 96 BPM, ${BASE}` },
  { key: 'bgm_candy_game', seconds: 90, prompt: `Bouncy candy-pop puzzle music, bubbly synth bass, claps, toy piano hooks, very cheerful, 124 BPM, ${BASE}` },
  { key: 'bgm_metal_title', seconds: 60, prompt: `Cool industrial title theme, muted electric guitar, metallic percussion, deep synth bass, steady and confident, 90 BPM, ${BASE}` },
  { key: 'bgm_metal_game', seconds: 90, prompt: `Energetic electro-rock puzzle music, chugging guitar riffs, punchy drums, mechanical clank percussion, driving but not aggressive, 128 BPM, ${BASE}` },
  { key: 'bgm_gem_title', seconds: 60, prompt: `Mystical crystal title theme, harp and celesta, shimmering pads, soft hand percussion, elegant and magical, 80 BPM, ${BASE}` },
  { key: 'bgm_gem_game', seconds: 90, prompt: `Shimmering fantasy puzzle music, celesta and plucked harp melodies, sparkling synth bells, light tribal percussion, 108 BPM, ${BASE}` },
  { key: 'bgm_pixel_title', seconds: 60, prompt: 'Original instrumental title theme for an 8-bit fantasy RPG puzzle. 96 BPM, 4/4, rounded pulse-wave lead, triangle bass, gentle arpeggios and quiet noise-channel drums. Write an original four-bar melody with a curious question and a warm, slightly bittersweet answer. Begin with the hook, briefly vary it, then return to the opening harmony for a clean loop. No vocals, long intro, or fade-out.' },
  { key: 'bgm_pixel_game', seconds: 90, prompt: 'Original instrumental 8-bit RPG puzzle gameplay loop. 122 BPM, 4/4, two pulse-wave voices trading an original syncopated melody, warm triangle bass, and restrained noise-channel percussion. Playful mischief and a hint of melancholy, with short sections that return to the opening groove. Soft treble and space for block clicks. End on a clear bar line for looping. No vocals, big drops, or fade-out.' },
];

// 이미지: ElevenLabs Creative(이미지 생성, gpt-image-2.6-sunburst, 16:9 2K, 품질 xhigh)에서 만든 키 아트. 4장 중 3번째를 골랐다
// 원본 assets-src/elevenlabs/keyart.png → 제목은 게임 글꼴로 따로 얹어 release/store/, release/chroma/thumbnail.png
export const IMAGES = [
  {
    key: 'keyart',
    model: 'gpt-image-2.6-sunburst',
    settings: { aspect_ratio: '16:9', resolution: '2K', quality: 'xhigh' },
    prompt: 'Key art for a casual mobile puzzle game, wide 16:9 banner. Scene: warm cream paper background (#f2ead8) with a faint dark grid. '
      + 'Subject: a chunky glossy red horseshoe magnet on the left; its north pole cap is red with a white letter N, its south pole cap is blue '
      + 'with a white letter S. Curved electric field lines flow from the magnet toward an 8x8 dark charcoal game board on the right, pulling '
      + 'glossy rounded square puzzle blocks through the air. In the middle of the board an orange block and a yellow block collide in a bright '
      + 'starburst explosion with confetti-like square sparks; a few blocks fly off the board edge. Style: flat 2D vector illustration with thick '
      + 'dark outlines (#1f1d1a), bold saturated block colours (red, orange, yellow, green, blue, purple, pink, teal), soft drop shadows, playful, '
      + 'crisp and clean like a polished sticker. Keep the upper-left third calm and empty for a title added later. Constraints: no other text or '
      + 'letters, no characters or faces, no watermark.',
  },
];
