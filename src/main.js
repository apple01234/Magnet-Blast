import { FIXED_DT, MAX_FRAME_TIME, WORLD_W, WORLD_H } from './config.js';
import { Sound } from './audio.js';
import { Feel } from './feel.js';
import { Game } from './game.js';
import { Hud } from './hud.js';
import { LEVELS } from './levels.js';
import { Renderer3D } from './three/renderer3d.js';
import { loadModels } from './three/assets.js';

const canvas = document.getElementById('game');
const hudCanvas = document.getElementById('hud-canvas');
const stage = document.getElementById('stage');
const ui = {
  mode: document.getElementById('mode'),
  level: document.getElementById('level'),
  tool: document.getElementById('tool'),
  rule: document.getElementById('rule'),
  reset: document.getElementById('reset'),
  reduced: document.getElementById('reducedMotion'),
  sound: document.getElementById('sound'),
};

const sound = new Sound();
const feel = new Feel();
const game = new Game(sound, feel);
const { models, count: modelCount } = await loadModels();
const renderer = new Renderer3D(canvas, models);
const hud = new Hud(hudCanvas, renderer);

// ---------- 리사이즈 ----------
// #stage 좌우 16px, 상하 8px 여백을 제외한 영역에 540:960 비율로 맞춘다
function resize() {
  const scale = Math.min((stage.clientWidth - 32) / WORLD_W, (stage.clientHeight - 16) / WORLD_H);
  const cssW = Math.max(1, Math.floor(WORLD_W * scale));
  const cssH = Math.max(1, Math.round(cssW * WORLD_H / WORLD_W));
  canvas.style.width = cssW + 'px';
  canvas.style.height = cssH + 'px';
  renderer.resize(cssW, cssH);
  hud.resize(cssW, cssH);
}
window.addEventListener('resize', resize);
new ResizeObserver(resize).observe(stage);
resize();

// ---------- UI ----------
LEVELS.forEach((L, i) => ui.level.add(new Option(L.name, String(i))));

function syncUi() {
  ui.mode.value = game.mode;
  ui.level.hidden = game.mode !== 'puzzle';
  ui.level.value = String(game.levelIndex);
  ui.tool.textContent = game.tool === 'fire' ? '🎯 발사' : '✳ 펄스';
  ui.tool.setAttribute('aria-pressed', String(game.tool === 'pulse'));
  ui.rule.textContent = game.rule === 'color' ? '극성: 동색 인력' : '극성: 정통 물리';
}

ui.mode.addEventListener('change', () => { game.setMode(ui.mode.value); syncUi(); });
ui.level.addEventListener('change', () => { game.setLevel(Number(ui.level.value)); syncUi(); });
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

// 화면 좌표 → 시뮬레이션 좌표 (3D 바닥 평면 레이캐스트)
const toWorld = (e) => renderer.screenToWorld(e.clientX, e.clientY);

let activePointer = null;
let pressKind = null; // 'aim' | 'pulse' | 'tap'

canvas.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  if (activePointer !== null) return;
  activePointer = e.pointerId;
  canvas.setPointerCapture(e.pointerId);
  const p = toWorld(e);
  if (game.status !== 'playing') pressKind = 'tap';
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
  if (pressKind === 'tap') { game.advance(); syncUi(); }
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
  const alpha = acc / FIXED_DT;
  renderer.draw(game, alpha, feel);
  hud.draw(game, alpha);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// E2E 테스트용 훅
window.__game = {
  state: () => game.state(),
  worldToClient: (x, y) => renderer.worldToClient(x, y),
  models: modelCount,
};
