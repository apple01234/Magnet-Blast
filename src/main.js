import { FIXED_DT, MAX_FRAME_TIME, WORLD_W, WORLD_H } from './config.js';
import { Sound } from './audio.js';
import { Feel } from './feel.js';
import { Game } from './game.js';
import { Renderer } from './renderer.js';
import { LEVELS } from './levels.js';
import { hitSelect } from './levelSelect.js';

const canvas = document.getElementById('game');
const stage = document.getElementById('stage');
const ui = {
  mode: document.getElementById('mode'),
  levels: document.getElementById('levels'),
  tool: document.getElementById('tool'),
  rule: document.getElementById('rule'),
  reset: document.getElementById('reset'),
  reduced: document.getElementById('reducedMotion'),
  sound: document.getElementById('sound'),
};

const sound = new Sound();
const feel = new Feel();
const game = new Game(sound, feel);
const renderer = new Renderer(canvas);

// EmacEArt 모델을 구운 행성·바위 스프라이트 (scripts/bake-sprites.cjs). 저장소에는 없으며,
// 없으면 404 한 번 뒤 도형으로 그린다. 게임 시작은 기다리지 않는다.
const SPRITE_DIR = 'assets/emaceart/sprites/';
let spriteCount = 0;
fetch(SPRITE_DIR + 'sprites.json')
  .then((res) => (res.ok ? res.json() : []))
  .then((keys) => Promise.all(keys.map((k) => {
    const img = new Image();
    img.src = SPRITE_DIR + k + '.png';
    return img.decode().then(() => { renderer.sprites[k] = img; spriteCount++; });
  })))
  .catch(() => {});

// ---------- 리사이즈 ----------
// #stage 좌우 16px, 상하 8px 여백을 제외한 영역에 맞춘다
const resize = () => renderer.resize(stage.clientWidth - 32, stage.clientHeight - 16);
window.addEventListener('resize', resize);
new ResizeObserver(resize).observe(stage);
resize();

// ---------- 진행 저장 (레벨별 최고 별점) ----------
// 저장소가 막힌 환경(시크릿 창 등)에서도 게임은 그대로 돌아가야 하므로 모든 접근을 감싼다.
const SAVE_KEY = 'magnet-blast:progress';
try {
  const saved = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null');
  if (saved && Array.isArray(saved.stars)) game.progress.stars = saved.stars.slice(0, LEVELS.length);
} catch { /* 저장소 없음: 새 진행으로 시작 */ }
game.onProgress = (progress) => {
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(progress)); } catch { /* 저장 실패는 무시 */ }
};

// ---------- UI ----------
function syncUi() {
  ui.mode.value = game.mode;
  ui.levels.hidden = game.mode !== 'puzzle';
  ui.tool.textContent = game.tool === 'fire' ? '🎯 발사' : '✳ 펄스';
  ui.tool.setAttribute('aria-pressed', String(game.tool === 'pulse'));
  ui.rule.textContent = game.rule === 'color' ? '극성: 동색 인력' : '극성: 정통 물리';
}

ui.mode.addEventListener('change', () => { game.setMode(ui.mode.value); syncUi(); });
ui.levels.addEventListener('click', () => { game.openSelect(); syncUi(); });
ui.tool.addEventListener('click', () => { game.tool = game.tool === 'fire' ? 'pulse' : 'fire'; syncUi(); });
ui.rule.addEventListener('click', () => { game.rule = game.rule === 'color' ? 'physical' : 'color'; syncUi(); });
ui.reset.addEventListener('click', () => { game.reset(); syncUi(); });
ui.reduced.checked = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
feel.reduced = ui.reduced.checked;
ui.reduced.addEventListener('change', () => { feel.reduced = ui.reduced.checked; });
ui.sound.addEventListener('change', () => { sound.enabled = ui.sound.checked; });
syncUi();

// ---------- 입력 (Pointer Events 통합) ----------
// 자동재생 정책: 첫 사용자 제스처 핸들러 안에서 AudioContext 생성·재개
window.addEventListener('pointerdown', () => sound.unlock(), true);
window.addEventListener('keydown', () => sound.unlock(), true);

function toWorld(e) {
  const r = canvas.getBoundingClientRect();
  return { x: (e.clientX - r.left) / r.width * WORLD_W, y: (e.clientY - r.top) / r.height * WORLD_H };
}

let activePointer = null;
let pressKind = null; // 'aim' | 'pulse' | 'tap' | 'select'
const inSelect = () => game.mode === 'puzzle' && game.screen === 'select';

canvas.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  if (activePointer !== null) return;
  activePointer = e.pointerId;
  canvas.setPointerCapture(e.pointerId);
  const p = toWorld(e);
  if (inSelect()) pressKind = 'select';
  else if (game.status !== 'playing') pressKind = 'tap';
  else if (e.button === 2 || game.tool === 'pulse') pressKind = 'pulse';
  else { pressKind = 'aim'; game.startAim(p.x, p.y); }
});

canvas.addEventListener('pointermove', (e) => {
  if (e.pointerId !== activePointer) return;
  e.preventDefault();
  if (pressKind === 'aim') {
    const p = toWorld(e);
    game.moveAim(p.x, p.y);
  }
});

canvas.addEventListener('pointerup', (e) => {
  if (e.pointerId !== activePointer) return;
  e.preventDefault();
  activePointer = null;
  const p = toWorld(e);
  if (pressKind === 'select') {
    const hit = hitSelect(p);
    if (hit === 'arcade') game.setMode('arcade');
    else if (hit !== null && game.unlocked(hit)) game.setLevel(hit);
    syncUi();
  } else if (pressKind === 'tap') { game.advance(); syncUi(); }
  else if (pressKind === 'pulse') game.pulseAt(p.x, p.y);
  else game.releaseAim(p.x, p.y);
  pressKind = null;
});

canvas.addEventListener('pointercancel', (e) => {
  if (e.pointerId !== activePointer) return;
  activePointer = null;
  pressKind = null;
  game.cancelAim();
});

canvas.addEventListener('contextmenu', (e) => e.preventDefault());

window.addEventListener('keydown', (e) => {
  if (e.target instanceof HTMLSelectElement) return;
  if (inSelect()) return;
  if (e.key === 'r' || e.key === 'R') { game.reset(); syncUi(); }
  else if (e.key === 'p' || e.key === 'P') { game.tool = game.tool === 'fire' ? 'pulse' : 'fire'; syncUi(); }
});

// ---------- 고정 타임스텝 루프 ----------
let last = performance.now();
let acc = 0;

function frame() {
  const now = performance.now();
  let ft = (now - last) / 1000;
  last = now;
  if (ft > MAX_FRAME_TIME) ft = MAX_FRAME_TIME; // Spiral of Death 차단
  sound.beginFrame();
  if (!feel.inHitstop(now)) {
    acc += ft;
    while (acc >= FIXED_DT) {
      game.step(FIXED_DT);
      acc -= FIXED_DT;
    }
  }
  feel.endFrame(now, ft);
  renderer.draw(game, acc / FIXED_DT, feel);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// E2E 테스트용 훅
window.__game = {
  state: () => game.state(),
  world: { w: WORLD_W, h: WORLD_H },
  sprites: () => spriteCount,
};
