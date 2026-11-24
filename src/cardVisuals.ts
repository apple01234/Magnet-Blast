import type Phaser from 'phaser';
import type { CardType } from './data';
import type { BoardCell, CardPreview } from './logic';

type Graphics = Phaser.GameObjects.Graphics;
type Point = { x: number; y: number };
type Grid = { x: number; y: number; size: number };

// 각 카드의 핵심 동작을 나타내는 원본 픽셀 그림. +는 밝은 안쪽 픽셀.
const PIXELS: Record<CardType, { color: number; rows: string[] }> = {
  bomb: { color: 0xffb33e, rows: ['....#....', '..#.+.#..', '...#+#...', '#..#+#..#', '.##+++##.', '#..#+#..#', '...#+#...', '..#.+.#..', '....#....'] },
  cross: { color: 0xff7860, rows: ['...###...', '...#+#...', '...#+#...', '####+####', '#+++++++#', '####+####', '...#+#...', '...#+#...', '...###...'] },
  hammer: { color: 0xffcd58, rows: ['.#####...', '.#+++#...', '.#####...', '...#.....', '...#.....', '...#..#..', '..##..+#.', '.#..#..#.', '#....#...'] },
  color: { color: 0xff8ee3, rows: ['.###.....', '#++##....', '#+#++#...', '.##++++..', '..####+..', '.....+.#.', '......##.', '....##..#', '....##...'] },
  joker: { color: 0xd2a5ff, rows: ['....#....', '...#+#...', '..#+++#..', '#.#+#++#.', '.#+#++#+#', '.#+++#.#.', '..#+#....', '..#+#....', '...#.....'] },
  gravity: { color: 0x9dff81, rows: ['...###...', '...#+#...', '...#+#...', '.###+###.', '.#+++++#.', '..#+++#..', '...#+#...', '....#....', '.#######.'] },
  reroll: { color: 0x6df4e3, rows: ['..####...', '.#++++#..', '#+#..##..', '#+#..###.', '...###...', '.###..#+#', '..##..#+#', '..#++++#.', '...####..'] },
  rotate: { color: 0xc6fa6b, rows: ['...###...', '..#+++...', '.#+......', '##..###..', '#+..#+#..', '.#..###..', '.+#...#..', '..#+++#..', '...###...'] },
  magnet: { color: 0x82c8ff, rows: ['##.....##', '#+.....+#', '#+.....+#', '#+#...#+#', '#+#...#+#', '#+##.##+#', '.#+++++#.', '..#####..', '.........'] },
  storm: { color: 0x74b2ff, rows: ['....####.', '...#++#..', '..#++#...', '.#++#....', '.#++++##.', '..##++#..', '...#+#...', '..#+#....', '.###.....'] },
  vortex: { color: 0x8ef2b1, rows: ['...####..', '..#++++#.', '.#+.##+#.', '.#+#..#+#', '.#+#.##+#', '#+#.#++#.', '#+.#++#..', '.##++#...', '..###....'] },
  laser: { color: 0xff6da2, rows: ['##.....##', '#+#...#+#', '.#+#.#+#.', '..#+++.#.', '...+++...', '.#+++##..', '.#+#.#+#.', '#+#...#+#', '##.....##'] },
  thaw: { color: 0x8fe7ff, rows: ['...##....', '..#++#...', '.#++#+#..', '#++#.++#.', '#+.##.+#.', '.#++#++..', '..###..#.', '.##...#+#', '..#...##.'] },
  copy: { color: 0xdcaaff, rows: ['.#####...', '.#+++#...', '.#+#####.', '.#+#+++#.', '.###+++#.', '...#+++#.', '...#####.', '.........', '.........'] },
  freeze: { color: 0x9cfaff, rows: ['..#####..', '.#+++++#.', '#+##.##+#', '#+#+.#+#.', '#+#+.#+#.', '#+##.##+#', '.#+++++#.', '..#####..', '.........'] },
  magnetize: { color: 0x7fb6ff, rows: ['+.......+', '.#.###.#.', '..#+++#..', '.#+#.#+#.', '.#+#.#+#.', '.##...##.', '.##...##.', '.........', '+..+.+..+'] },
  electro: { color: 0xffe066, rows: ['..#####..', '.#+++++#.', '..#####..', '.#+++++#.', '..#####..', '.#+++++#.', '..#####..', '...#.#...', '..##.##..'] },
  fission: { color: 0x9dff81, rows: ['.##...##.', '#++#.#++#', '#++#.#++#', '.##...##.', '....+....', '..#+++#..', '.#+++++#.', '..#+++#..', '....#....'] },
  tunnel: { color: 0xb9a6ff, rows: ['....#....', '....#....', '##..#..##', '#+#.#.#+#', '#++.+.++#', '#+#.#.#+#', '##..#..##', '....#....', '....#....'] },
};

const INK = 0x201b2b, LIGHT = 0xfffaf2;

function center(grid: Grid, [x, y]: BoardCell): Point {
  return { x: grid.x + (x + 0.5) * grid.size, y: grid.y + (y + 0.5) * grid.size };
}

function edge(g: Graphics, x: number, y: number, w: number, h: number, color: number, alpha: number) {
  g.fillStyle(INK, alpha).fillRect(x - 3, y - 3, w + 6, h + 6);
  g.fillStyle(color, alpha).fillRect(x, y, w, h);
}

function arrow(g: Graphics, from: Point, to: Point, color: number, alpha: number) {
  const angle = Math.atan2(to.y - from.y, to.x - from.x);
  const tip = { x: to.x - Math.cos(angle) * 9, y: to.y - Math.sin(angle) * 9 };
  const tail = { x: from.x + Math.cos(angle) * 10, y: from.y + Math.sin(angle) * 10 };
  for (const [stroke, width] of [[INK, 10], [color, 4]]) {
    g.lineStyle(width, stroke, alpha);
    g.lineBetween(tail.x, tail.y, tip.x, tip.y);
    for (const s of [-1, 1]) g.lineBetween(tip.x, tip.y, tip.x - Math.cos(angle + s * 0.60) * 16, tip.y - Math.sin(angle + s * 0.60) * 16);
  }
}

export function drawCardScope(g: Graphics, type: CardType, preview: CardPreview, grid: Grid, alpha = 1) {
  const color = preview.valid ? PIXELS[type].color : 0xff6b70;
  const { size } = grid;
  const area = new Map(preview.cells.map((cell) => [cell.join(','), cell]));
  for (const [x, y] of area.values()) {
    const left = grid.x + x * size, top = grid.y + y * size;
    g.fillStyle(color, (preview.valid ? 0.18 : 0.1) * alpha).fillRect(left + 2, top + 2, size - 4, size - 4);
    g.fillStyle(color, 0.75 * alpha).fillRect(left + 6, top + 6, 5, 5);
    if (!area.has([x - 1, y].join(','))) edge(g, left + 2, top + 2, 4, size - 4, color, alpha);
    if (!area.has([x + 1, y].join(','))) edge(g, left + size - 6, top + 2, 4, size - 4, color, alpha);
    if (!area.has([x, y - 1].join(','))) edge(g, left + 2, top + 2, size - 4, 4, color, alpha);
    if (!area.has([x, y + 1].join(','))) edge(g, left + 2, top + size - 6, size - 4, 4, color, alpha);
  }
  for (const [bx, by] of preview.bombs ?? []) {
    const left = grid.x + bx * size, top = grid.y + by * size;
    g.fillStyle(0xffc83d, 0.28 * alpha).fillRect(left + 2, top + 2, size - 4, size - 4);
    g.lineStyle(5, INK, alpha).strokeRect(left + 3, top + 3, size - 6, size - 6);
    g.lineStyle(3, 0xffc83d, alpha).strokeRect(left + 3, top + 3, size - 6, size - 6);
  }
  const moves = preview.moves ?? [];
  const stride = Math.max(1, Math.ceil(moves.length / 12));
  for (let i = 0; i < moves.length; i += stride) {
    const { from, to } = moves[i];
    arrow(g, center(grid, from), center(grid, to), LIGHT, alpha * 0.85);
  }
  if (preview.anchor) {
    const { x, y } = center(grid, preview.anchor);
    const r = size * 0.32, length = 15;
    for (const dx of [-1, 1]) for (const dy of [-1, 1]) {
      const sx = x + r * dx, sy = y + r * dy;
      edge(g, dx < 0 ? sx : sx - length + 4, sy, length, 4, preview.valid ? LIGHT : color, alpha);
      edge(g, sx, dy < 0 ? sy : sy - length + 4, 4, length, preview.valid ? LIGHT : color, alpha);
    }
  }
}

function sprite(g: Graphics, type: CardType, x: number, y: number, step: number, alpha: number) {
  const { rows, color } = PIXELS[type];
  const left = Math.round(x - rows[0].length * step / 2), top = Math.round(y - rows.length * step / 2);
  for (let j = 0; j < rows.length; j++) for (let i = 0; i < rows[j].length; i++) {
    if (rows[j][i] === '.') continue;
    g.fillStyle(INK, alpha).fillRect(left + i * step - 1, top + j * step - 1, step + 2, step + 2);
  }
  for (let j = 0; j < rows.length; j++) for (let i = 0; i < rows[j].length; i++) {
    const px = rows[j][i];
    if (px === '#' || px === '+') g.fillStyle(px === '#' ? color : LIGHT, alpha).fillRect(left + i * step, top + j * step, step, step);
  }
}

export function drawCardPixels(g: Graphics, type: CardType, focus: Point, spots: Point[], elapsed: number, calm: boolean, low: boolean) {
  const progress = Math.min(1, elapsed / 720);
  const alpha = Math.min(1, (1 - progress) * 2.6);
  const color = PIXELS[type].color;
  if (alpha <= 0) return;
  const stride = Math.max(1, Math.ceil(spots.length / (low ? 6 : 14)));
  for (let i = 0; i < spots.length; i += stride) {
    const at = spots[i];
    const phase = Math.max(0, progress - Math.min(0.26, Math.hypot(at.x - focus.x, at.y - focus.y) / 1300));
    if (calm) {
      g.fillStyle(color, alpha * 0.9).fillRect(Math.round(at.x) - 4, Math.round(at.y) - 4, 8, 8);
      continue;
    }
    const reach = Math.floor((phase * 34 + 10) / 4) * 4;
    for (const dir of [-1, 1]) {
      g.fillStyle(color, alpha).fillRect(Math.round(at.x + dir * reach) - 3, Math.round(at.y - reach / 2), 7, 7);
      g.fillStyle(LIGHT, alpha).fillRect(Math.round(at.x - dir * reach / 2), Math.round(at.y + reach), 4, 4);
    }
  }
  const step = calm ? 7 : Math.max(4, Math.round(9 - progress * 4));
  const rise = calm ? 0 : Math.floor(progress * 32 / 4) * 4;
  sprite(g, type, focus.x, focus.y - rise, step, alpha);
}

export function drawCardSlot(g: Graphics, type: CardType, at: Point, width: number, height: number, alpha: number) {
  const color = PIXELS[type].color, x = at.x - width / 2, y = at.y - height / 2;
  g.fillStyle(color, 0.15 * alpha).fillRect(x, y, width, height);
  g.lineStyle(9, INK, alpha).strokeRect(x, y, width, height);
  g.lineStyle(4, color, alpha).strokeRect(x, y, width, height);
  sprite(g, type, at.x + width / 2 - 22, at.y - height / 2 + 23, 3, alpha);
}

export function cardCellCenter(grid: Grid, cell: BoardCell) { return center(grid, cell); }
