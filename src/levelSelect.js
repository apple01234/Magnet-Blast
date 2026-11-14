import { WORLD_W } from './config.js';
import { LEVELS } from './levels.js';

// 레벨 선택 화면 배치 (렌더러와 입력 판정이 함께 쓴다). 월드 좌표 540x960.
const COLS = 3;
const W = 140;
const H = 104;
const GAP = 20;
const X0 = (WORLD_W - (COLS * W + (COLS - 1) * GAP)) / 2;
const Y0 = 190;

export function tileRect(i) {
  const c = i % COLS, r = Math.floor(i / COLS);
  return { x: X0 + c * (W + GAP), y: Y0 + r * (H + GAP), w: W, h: H };
}

// 아케이드 보너스 모드 버튼: 타일 아래
export function arcadeRect() {
  const last = tileRect(LEVELS.length - 1);
  return { x: X0, y: last.y + H + 28, w: WORLD_W - 2 * X0, h: 56 };
}

const inside = (p, r) => p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;

// 탭한 지점 → 레벨 번호, 'arcade', 또는 null
export function hitSelect(p) {
  for (let i = 0; i < LEVELS.length; i++) if (inside(p, tileRect(i))) return i;
  if (inside(p, arcadeRect())) return 'arcade';
  return null;
}
