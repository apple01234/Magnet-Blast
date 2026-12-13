// 첫 플레이: 보드에서 한 번에 한 동작을 보여 주고, 실제 효과가 끝나면 다음 판을 연다.
import type Phaser from 'phaser';
import type { GameScene } from './scenes/GameScene';
import { profile, save } from './save';
import { audio } from './audio';
import { ads } from './monetization';
import { BODY, button, C, drawTapRipple, DW, guideHand, inkBox, reduced, roundRect, text } from './ui';
import type { PieceCell, Pole } from './logic';
import { ensureCellAtlas } from './textures';
import { t, lang, type Key } from './i18n';

type Area = readonly [x: number, y: number, width: number, height: number];
type Tile = { x: number; y: number; color: number; pole: Pole | null; angle: number | null; added?: boolean };
interface Frame {
  tiles: Tile[];
  impact?: Area;
  hammer?: boolean;
  spun?: boolean;
}

interface Step {
  id: number;
  board: string[];
  target: [number, number];
  piece?: string;
  cell?: Partial<PieceCell>;
  rule: 'line' | 'pull' | 'push' | 'chain' | 'spin' | 'hammer';
  extra?: boolean;
  view?: Area;
  push?: ReadonlyArray<readonly [number, number, number, number]>;
  spinTo?: number;
}

const E = '........';
const STEPS: Step[] = [
  { id: 0, board: [E, E, E, E, E, E, E, '#######.'], target: [7, 7], piece: 'dot0', rule: 'line' },
  { id: 1, board: [E, E, E, E, E, E, '##.#####', '##.#####'], target: [2, 6], piece: 'i21', rule: 'line' },
  { id: 2, board: [E, E, E, E, E, '##.#####', '###.####', '####.###'], target: [2, 5], piece: 'diag30', rule: 'line', extra: true },
  { id: 3, board: [E, E, E, '..#.#...', '...n....', '..##....', E, E], target: [4, 4], piece: 'dot0', cell: { fixed: 'S' }, rule: 'pull', view: [2, 3, 4, 3] },
  { id: 4, board: [E, E, E, '.#n.....', '.#......', '..##....', E, E], target: [2, 4], piece: 'dot0', cell: { fixed: 'S' }, rule: 'pull', view: [1, 3, 3, 3], extra: true },
  { id: 5, board: [E, E, E, '...n....', E, E, E, E], target: [2, 3], piece: 'dot0', cell: { fixed: 'N' },
    rule: 'push', view: [1, 3, 4, 1], push: [[2, 3, 1, 3], [3, 3, 4, 3]] },
  { id: 6, board: [E, E, E, '....s.n.', E, E, E, E], target: [7, 3], piece: 'dot0', cell: { fixed: 'N' },
    rule: 'chain', view: [3, 2, 6, 3], push: [[6, 3, 5, 3], [7, 3, 8, 3]] },
  // 바늘 자석: 놓으면 돌다가 멈추고, 빨간 바늘 끝(N)이 가리킨 S 와 붙어 터진다. spinTo = 연습판에서 멈출 방향(그림과 같음)
  { id: 7, board: [E, E, E, E, '....s...', E, E, E], target: [3, 4], piece: 'dot0', cell: { d: 0 }, rule: 'spin', view: [2, 3, 3, 3], spinTo: 2 },
  { id: 8, board: [E, E, E, '...##...', '...##...', E, E, E], target: [3, 3], rule: 'hammer', view: [3, 3, 2, 2] },
];

export class Tutorial {
  private i = 0;
  private readonly steps: Step[];
  private retryUntil = 0;
  private panel: Phaser.GameObjects.Container;
  private guide: Phaser.GameObjects.Graphics;
  private hand: Phaser.GameObjects.Image;
  private progress: Phaser.GameObjects.Graphics;
  private check: Phaser.GameObjects.Image;
  private diagram: Phaser.GameObjects.Container;
  private infoCard: Phaser.GameObjects.Container;
  private stepCountTxt: Phaser.GameObjects.Text;
  private titleTxt: Phaser.GameObjects.Text;
  private bodyTxt: Phaser.GameObjects.Text;
  private entering: { block: Phaser.GameObjects.Container; y: number; size: number }[] = [];
  private cueSince = 0;
  private next: number | null = null;
  private finishing = false;

  constructor(private s: GameScene, private full: boolean) {
    this.steps = full ? STEPS : STEPS.filter((step) => !step.extra);
    this.panel = s.add.container();
    this.guide = s.add.graphics();
    this.hand = guideHand(s).setVisible(false);
    this.handScale = this.hand.scaleX;
    this.progress = s.add.graphics();
    this.check = s.add.image(0, 0, 'k-checkmark').setDisplaySize(46, 46).setVisible(false);
    this.diagram = s.add.container();
    // 상단 여유 공간(y=72..232)에 초보자용 단계별 설명 카드 배치
    this.infoCard = s.add.container(DW / 2, 152);
    const cardW = 640, cardH = 156;
    if (s.textures.exists('kn-panel-grey')) {
      const sh = s.add.graphics();
      roundRect(sh, -cardW / 2 + 4, -cardH / 2 + 5, cardW, cardH, 14, 0x0f172a, 0.16);
      const bg = s.add.nineslice(0, 0, 'kn-panel-grey', undefined, cardW, cardH, 14, 14, 14, 14).setTint(C.card);
      this.infoCard.add([sh, bg]);
    } else {
      this.infoCard.add(inkBox(s.add.graphics(), -cardW / 2, -cardH / 2, cardW, cardH, C.card, { r: 14, shadow: 5, line: 4 }));
    }
    this.stepCountTxt = text(s, DW / 2 + 286, 40, '', 18, C.dim, { font: BODY, bold: true, origin: [1, 0.5] });
    this.titleTxt = text(s, 0, -42, '', 26, C.text, { maxW: 590 });
    this.bodyTxt = text(s, 0, 22, '', 20, C.dim, { font: BODY, bold: true, wrap: 590, maxW: 590, lineSpacing: 6 });
    this.infoCard.add([this.titleTxt, this.bodyTxt]);

    const skip = button(s, lang().rtl ? 112 : DW - 112, 1232, 142, 60, t('tut.skip'), () => {
      this.finish();
    }, {
      color: C.paper2, size: 23, sound: 'back',
    }).setName('tutSkip');
    const help = button(s, lang().rtl ? 222 : DW - 222, 1232, 60, 60, '', () => s.openTutorialHelp(), {
      color: C.blue, icon: 'k-question', iconOnly: true,
    }).setName('tutHelp');
    this.panel.add([this.progress, this.stepCountTxt, this.infoCard, this.diagram, this.check, this.guide, this.hand, skip, help]);
    s.root.add(this.panel);
    this.loadStep();
  }

  private get step() { return this.steps[this.i]; }

  private loadStep() {
    const { board, piece, cell } = this.step;
    this.retryUntil = 0;
    this.s.setBoardRows(board);
    this.s.setTrayKeys([piece ?? null, null, null], cell ? [[cell]] : []);
    this.s.g.spinTo = this.step.spinTo ?? null;
    this.s.g.hand = piece ? [] : ['hammer'];
    this.s.handChanged();
    this.drawRule();
    this.showProgress(false);
  }

  private showProgress(cleared: boolean) {
    this.check.setVisible(cleared);
    this.stepCountTxt.setText(`${this.i + 1} / ${this.steps.length}`);
    this.progress.clear();
    this.steps.forEach((_, i) => {
      const x = DW / 2 + (i - (this.steps.length - 1) / 2) * 32;
      this.progress.fillStyle(i < this.i || (i === this.i && cleared) ? C.green : i === this.i ? C.yellow : C.paper2);
      this.progress.lineStyle(3, C.ink).fillCircle(x, 40, 7).strokeCircle(x, 40, 7);
    });
  }

  private drawRule() {
    this.diagram.removeAll(true);
    this.entering.length = 0;
    this.cueSince = performance.now();
    const { id, rule, target: [gx, gy], view, push } = this.step;
    this.titleTxt.setText(t(`tut.s${id}.t` as Key));
    this.bodyTxt.setText(t(`tut.s${id}.b` as Key));
    const { board, tray } = this.s.g;
    const piece = tray[0];
    const area: Area = view ?? [0, gy, 8, piece?.h ?? 1];
    const [left, top, width, height] = area;
    const original: Tile[] = [];
    board.forEach((row, y) => row.forEach((b, x) => {
      if (b && x >= left && x < left + width && y >= top && y < top + height) {
        original.push({ x, y, color: b.color, pole: b.fixed, angle: b.mag?.angle ?? null });
      }
    }));
    const placed = piece?.cells.map((cell): Tile => ({
      x: gx + cell.x, y: gy + cell.y, color: piece.color, pole: cell.fixed,
      angle: cell.d === null ? null : cell.d * Math.PI / 4, added: true,
    })) ?? [];
    const before = [...original, ...placed];
    const frames: Frame[] = [{ tiles: before, hammer: rule === 'hammer' }];
    const frameWithout = (tiles: Tile[], impact: Area): Frame => {
      const [x, y, w, h] = impact;
      return { tiles: tiles.filter((tile) => tile.x < x || tile.x >= x + w || tile.y < y || tile.y >= y + h), impact };
    };
    if (rule === 'line' || rule === 'hammer') frames.push(frameWithout(before, area));
    if (rule === 'pull') frames.push(frameWithout(before, [gx - 1, gy - 1, 3, 3]));
    if (push) {
      const moved = before.map((tile) => {
        const shift = push.find(([x, y]) => tile.x === x && tile.y === y);
        return { ...tile, x: shift?.[2] ?? tile.x, y: shift?.[3] ?? tile.y, added: false };
      });
      frames.push({ tiles: moved });
      if (rule === 'chain') {
        const [, , x, y] = push[0];
        frames.push(frameWithout(moved.filter((tile) => tile.x < 8), [x - 1, y - 1, 3, 3]));
      }
    }
    if (rule === 'spin') {
      const angle = (this.step.spinTo ?? 1) * Math.PI / 4;
      const spun = before.map((tile) => (tile.added ? { ...tile, angle, added: false } : tile));
      frames.push({ tiles: spun, spun: true }, frameWithout(spun, [gx - 1, gy - 1, 3, 3]));
    }

    const dx = frames.length === 3 ? 205 : 288;
    const isCardStep = !piece;
    const maxH = isCardStep ? 104 : 74;
    const size = Math.min(32, Math.floor((frames.length === 3 ? 155 : 230) / width), Math.floor(maxH / height));
    // 카드 단계는 빈 트레이 중앙(y=976), 일반 단계는 트레이 아래 여백(y=1132)에 전후 미니 그림 배치
    const y = isCardStep ? 976 : 1132, direction = lang().rtl ? -1 : 1;
    for (const [i, frame] of frames.entries()) {
      const x = DW / 2 + (i - (frames.length - 1) / 2) * dx * direction;
      if (i > 0) {
        const arrow = this.s.add.graphics();
        this.drawArrow(arrow, x - dx * direction / 2, y, direction < 0 ? Math.PI : 0);
        this.diagram.add(arrow);
      }
      this.drawFrame(frame, area, x, y, size).setName(`lessonFrame${i}`);
      if (i === frames.length - 1) this.check.setPosition(x + width * size * direction / 2, y - height * size / 2);
    }
  }

  private drawFrame(frame: Frame, [left, top, w, h]: Area, x: number, y: number, size: number) {
    const s = this.s;
    const panel = s.add.container(x - w * size / 2, y - h * size / 2);
    const bg = s.add.graphics();
    panel.add(bg);
    this.diagram.add(panel);
    const width = w * size, height = h * size;
    // Same field markings in every panel make the movement and missing blocks visible.
    bg.fillStyle(C.plate).fillRoundedRect(-6, -6, width + 12, height + 12, 8);
    for (let row = 0; row < h; row++) for (let col = 0; col < w; col++) {
      if (left + col >= 8) {
        bg.fillStyle(C.paper2).fillRect(col * size, row * size, size + 3, size + 3);
      } else {
        bg.fillStyle(C.cellA).fillRoundedRect(col * size + 1, row * size + 1, size - 2, size - 2, 3);
      }
    }
    for (const tile of frame.tiles) {
      const tx = (tile.x - left + 0.5) * size, ty = (tile.y - top + 0.5) * size;
      const dim = size * 1.06;
      if (tile.added) {
        bg.fillStyle(C.yellow).fillRoundedRect(tx - size / 2, ty - size / 2, size, size, 4);
      }
      const block = s.add.container(tx, ty), cells = ensureCellAtlas(s, profile.skin);
      block.add(s.add.image(0, 0, cells, String(tile.color)).setDisplaySize(dim, dim));
      if (tile.pole) block.add(s.add.image(0, 0, cells, `pole-${tile.pole}`).setDisplaySize(dim, dim));
      if (tile.angle !== null) block.add(s.add.image(0, 0, cells, 'needle').setDisplaySize(dim, dim).setRotation(tile.angle));
      panel.add(block);
      if (frame.spun && tile.angle !== null) this.drawSpin(bg, tx, ty, size);
      if (tile.added) this.entering.push({ block, y: ty, size });
    }
    if (frame.hammer) {
      panel.add(s.add.image(width * 0.68, height * 0.35, 'gi-flat-hammer').setDisplaySize(66, 66));
    }
    if (frame.impact) {
      const [bx, by, bw, bh] = frame.impact;
      const px = (bx - left) * size, py = (by - top) * size, pw = bw * size, ph = bh * size;
      bg.lineStyle(3, C.yellow, 0.9).strokeRoundedRect(px + 2, py + 2, pw - 4, ph - 4, 4);
      bg.fillStyle(C.yellow);
      for (const [fx, fy] of [[0.27, 0.33], [0.48, 0.72], [0.66, 0.32], [0.79, 0.64]]) {
        bg.fillRect(px + pw * fx, py + ph * fy, 5, 5);
      }
    }
    return panel;
  }

  // 바늘이 돌았다는 표시: 블록 왼쪽을 감싸는 시계 방향 화살표
  private drawSpin(g: Phaser.GameObjects.Graphics, x: number, y: number, size: number) {
    const r = size * 0.72, from = Math.PI * 0.55, to = Math.PI * 1.45;
    g.lineStyle(4, C.ink).beginPath().arc(x, y, r, from, to).strokePath();
    const ex = x + Math.cos(to) * r, ey = y + Math.sin(to) * r, tx = -Math.sin(to), ty = Math.cos(to);
    const nx = Math.cos(to), ny = Math.sin(to), k = size * 0.2;
    g.fillStyle(C.ink).fillTriangle(ex + tx * k * 1.3, ey + ty * k * 1.3, ex + nx * k - tx * k * 0.3, ey + ny * k - ty * k * 0.3,
      ex - nx * k - tx * k * 0.3, ey - ny * k - ty * k * 0.3);
  }

  onTurnEnded() {
    if (this.finishing) { this.finish(); return; }
    this.showProgress(true);
    audio.sample('jingle_reward', 0.6);
    // 저사양 화면에서도 확인 표시가 실제 시간 기준으로 지나간다.
    this.next = window.setTimeout(() => {
      this.next = null;
      if (this.i === this.steps.length - 1) this.finish();
      else { this.i++; this.loadStep(); }
    }, 850);
  }

  private get ready() { return !this.finishing && !this.next && !this.s.g.busy; }
  allowSlot(slot: number) { return this.ready && !!this.step.piece && slot === 0; }
  allowDrop(gx: number, gy: number) {
    return this.ready && this.step.target[0] === gx && this.step.target[1] === gy;
  }
  snapDrop(x: number, y: number) {
    const [gx, gy] = this.step.target;
    return this.allowSlot(0) && Math.abs(x - gx) <= 0.72 && Math.abs(y - gy) <= 0.72 ? { gx, gy } : null;
  }

  retry() {
    if (this.ready) this.retryUntil = performance.now() + 420;
  }

  tapTarget(gx: number, gy: number) {
    if (!this.allowSlot(0)) return null;
    const [x, y] = this.step.target;
    return this.s.g.tray[0]?.cells.some((cell) => gx === x + cell.x && gy === y + cell.y) ? { gx: x, gy: y } : null;
  }
  allowCard() { return this.ready && !this.step.piece; }
  cardTarget(gx: number, gy: number) {
    const [x, y] = this.step.target;
    return this.allowCard() && gx >= x && gx <= x + 1 && gy >= y && gy <= y + 1 ? { gx: x, gy: y } : null;
  }

  drawHint(clock: number, dragging: boolean) {
    const g = this.guide.clear();
    this.hand.setVisible(false);
    const ready = this.ready, motion = !reduced();
    const elapsed = (performance.now() - this.cueSince) % 2400;
    const landing = ready && motion ? Math.max(0, Math.min(1, (elapsed - 250) / 520)) : 1;
    for (const { block, y, size } of this.entering) {
      block.y = y - size * 0.65 * (1 - landing);
      block.setAlpha(0.78 + 0.22 * landing);
    }
    if (!ready) return;
    const [gx, gy] = this.step.target;
    const card = !this.step.piece;
    const selecting = !!this.s.g.selectMode;
    const piece = this.s.g.tray[0];
    const w = card ? 2 : piece?.w ?? 1, h = card ? 2 : piece?.h ?? 1;
    const { x, y, pad, cs } = this.s.boardRect;
    const left = x + pad + gx * cs, top = y + pad + gy * cs;
    const pulse = motion ? 0.5 + 0.5 * Math.sin(clock / 180) : 0.8;
    const retrying = performance.now() < this.retryUntil;
    const stronger = (card && selecting) || retrying;
    const outline = (x: number, y: number, width: number, height: number) => {
      g.fillStyle(C.yellow, stronger ? 0.32 : 0.16 + 0.12 * pulse).fillRoundedRect(x + 3, y + 3, width - 6, height - 6, 10);
      g.lineStyle(6, C.ink, 0.95).strokeRoundedRect(x + 3, y + 3, width - 6, height - 6, 10);
      g.lineStyle(retrying ? 7 : 4, C.yellow).strokeRoundedRect(x + 5, y + 5, width - 10, height - 10, 8);
    };
    if (card) outline(left, top, 2 * cs, 2 * cs);
    else for (const tile of piece?.cells ?? []) outline(left + tile.x * cs, top + tile.y * cs, cs, cs);
    for (const [fromX, fromY, toX, toY] of this.step.push ?? []) {
      const cx = x + pad + (fromX + 0.5) * cs, cy = y + pad + (fromY + 0.5) * cs;
      const dx = (toX - fromX) * cs, dy = (toY - fromY) * cs;
      this.drawArrow(g, cx + dx * 0.45, cy + dy * 0.45, Math.atan2(dy, dx));
    }
    if (dragging || selecting) return;

    const from = card ? this.s.cardPosition() : this.s.slotPosition(0);
    const to = { x: left + (card ? 0.5 : w / 2) * cs, y: top + (card ? 0.5 : h / 2) * cs };
    const phase = (clock % 1700) / 1700;
    const heading = Math.atan2(to.y - from.y, to.x - from.x);
    const dx = Math.cos(heading), dy = Math.sin(heading);
    const arrowX = to.x - dx * 53, arrowY = to.y - dy * 53;
    if (card || this.i > 0) this.drawArrow(g, arrowX, arrowY, heading);
    const cellSize = piece ? this.s.pieceCellSize(piece) : 0;
    const frameW = Math.max(112, w * cellSize + 22);
    const frameH = Math.max(138, h * cellSize + 22);
    const frameX = from.x - frameW / 2, frameY = from.y - frameH / 2;
    g.lineStyle(5, C.ink).strokeRoundedRect(frameX, frameY, frameW, frameH, 17);
    g.lineStyle(3, C.yellow, 0.7 + 0.3 * pulse).strokeRoundedRect(frameX + 1, frameY + 1, frameW - 2, frameH - 2, 16);

    if (!card && !motion) {
      // 멀리서도 탭할 위치를 알 수 있도록 화살표 끝을 첫 목표 칸에 둔다.
      const first = piece?.cells[0];
      if (first) this.pointAt(g, left + (first.x + 0.5) * cs, top + (first.y + 0.5) * cs, 1, null);
      return;
    }
    // 손가락이 블록(카드)을 누르고, 누른 채 목표까지 끌고 가서 뗀다.
    const fraction = motion ? Math.max(0, Math.min(1, (phase - 0.15) / 0.65)) : 1;
    const k = fraction * fraction * (3 - 2 * fraction);
    const down = !motion ? 1 : phase < 0.1 ? phase / 0.1 : phase < 0.82 ? 1 : Math.max(0, 1 - (phase - 0.82) / 0.1);
    const ripple = !motion ? null : phase < 0.35 ? { x: from.x, y: from.y, k: phase / 0.35 }
      : phase >= 0.8 ? { x: to.x, y: to.y, k: (phase - 0.8) / 0.2 } : null;
    this.pointAt(g, from.x + (to.x - from.x) * k, from.y + (to.y - from.y) * k, down, ripple);
  }

  private pointAt(g: Phaser.GameObjects.Graphics, x: number, y: number, down: number, ripple: { x: number; y: number; k: number } | null) {
    if (ripple) drawTapRipple(g, ripple.x, ripple.y, ripple.k);
    const lift = 1 - down;
    this.hand.setVisible(true).setPosition(x + 6 * lift, y - 14 * lift).setScale(this.handScale * (1 - 0.08 * down));
  }
  private handScale = 1;

  private drawArrow(g: Phaser.GameObjects.Graphics, x: number, y: number, heading: number) {
    const dx = Math.cos(heading), dy = Math.sin(heading);
    const a = [x + dx * 20, y + dy * 20, x - dx * 13 - dy * 14, y - dy * 13 + dx * 14,
      x - dx * 13 + dy * 14, y - dy * 13 - dx * 14] as const;
    g.lineStyle(6, C.ink).strokeTriangle(...a).fillStyle(C.yellow).fillTriangle(...a);
  }

  finish() {
    this.finishing = true;
    if (this.s.g.busy) return;
    profile.tutorialDone = true;
    profile.menuTourStep = -1;
    save();
    if (!this.full) {
      // 첫 튜토리얼 완료·건너뛰기 시 메뉴 투어 팝업 없이 바로 본 게임으로 진입
      this.s.startRun('normal');
      ads.init();
    } else {
      this.s.scene.start('Title');
    }
  }

  destroy() {
    if (this.next !== null) window.clearTimeout(this.next);
    this.panel.destroy();
  }
}
