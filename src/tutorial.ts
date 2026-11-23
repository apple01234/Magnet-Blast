// 첫 플레이: 보드에서 한 번에 한 동작을 보여 주고, 실제 효과가 끝나면 다음 판을 연다.
import type Phaser from 'phaser';
import type { GameScene } from './scenes/GameScene';
import { profile, save } from './save';
import { audio } from './audio';
import { ads } from './monetization';
import { button, C, drawGuideCursor, DW, reduced } from './ui';
import type { PieceCell } from './logic';
import { t, lang } from './i18n';

interface Step {
  board: string[];
  target: [number, number];
  piece?: string;
  cell?: Partial<PieceCell>;
  rule: 'line' | 'pull' | 'push' | 'chain' | 'spin' | 'hammer';
  extra?: boolean;
  push?: ReadonlyArray<readonly [number, number, number, number]>;
}

const E = '........';
const STEPS: Step[] = [
  { board: [E, E, E, E, E, E, E, '#######.'], target: [7, 7], piece: 'dot0', rule: 'line' },
  { board: [E, E, E, E, E, E, '##.#####', '##.#####'], target: [2, 6], piece: 'i21', rule: 'line' },
  { board: [E, E, E, E, E, '##.#####', '###.####', '####.###'], target: [2, 5], piece: 'diag30', rule: 'line', extra: true },
  { board: [E, E, E, '..#.#...', '...n....', '..##....', E, E], target: [4, 4], piece: 'dot0', cell: { fixed: 'S' }, rule: 'pull' },
  { board: [E, E, E, '.#n.....', '.#......', '..##....', E, E], target: [2, 4], piece: 'dot0', cell: { fixed: 'S' }, rule: 'pull', extra: true },
  { board: [E, E, E, '...n....', E, E, E, E], target: [2, 3], piece: 'dot0', cell: { fixed: 'N' },
    rule: 'push', push: [[2, 3, 1, 3], [3, 3, 4, 3]] },
  { board: [E, E, E, '....s.n.', E, E, E, E], target: [7, 3], piece: 'dot0', cell: { fixed: 'N' },
    rule: 'chain', push: [[6, 3, 5, 3], [7, 3, 8, 3]] },
  { board: [E, E, E, E, E, E, E, E], target: [3, 5], piece: 'dot0', cell: { d: 0 }, rule: 'spin', extra: true },
  { board: [E, E, E, '...##...', '...##...', E, E, E], target: [3, 3], rule: 'hammer' },
];

export class Tutorial {
  private i = 0;
  private readonly steps: Step[];
  private retryUntil = 0;
  private panel: Phaser.GameObjects.Container;
  private guide: Phaser.GameObjects.Graphics;
  private progress: Phaser.GameObjects.Graphics;
  private check: Phaser.GameObjects.Image;
  private diagram: Phaser.GameObjects.Graphics;
  private hammer: Phaser.GameObjects.Image;
  private next: number | null = null;
  private finishing = false;
  private skipped = false;

  constructor(private s: GameScene, private full: boolean) {
    this.steps = full ? STEPS : STEPS.filter((step) => !step.extra);
    this.panel = s.add.container();
    this.guide = s.add.graphics();
    this.progress = s.add.graphics();
    this.check = s.add.image(DW / 2, 171, 'k-checkmark').setDisplaySize(64, 64).setVisible(false);
    this.diagram = s.add.graphics();
    this.hammer = s.add.image(DW / 2 + 65, 163, 'gi-flat-hammer').setDisplaySize(90, 84).setVisible(false);
    const skip = button(s, lang().rtl ? 112 : DW - 112, 1232, 142, 60, t('tut.skip'), () => {
      this.skipped = true;
      this.finish();
    }, {
      color: C.paper2, size: 23, sound: 'back',
    }).setName('tutSkip');
    this.panel.add([this.progress, this.diagram, this.hammer, this.check, this.guide, skip]);
    s.root.add(this.panel);
    this.loadStep();
  }

  private get step() { return this.steps[this.i]; }

  private loadStep() {
    const { board, piece, cell } = this.step;
    this.retryUntil = 0;
    this.s.setBoardRows(board);
    this.s.setTrayKeys([piece ?? null, null, null], cell ? [[cell]] : []);
    this.s.g.hand = piece ? [] : ['hammer'];
    this.s.handChanged();
    this.showProgress(false);
  }

  private showProgress(cleared: boolean) {
    this.check.setVisible(cleared);
    this.drawRule(cleared);
    this.progress.clear();
    this.steps.forEach((_, i) => {
      const x = DW / 2 + (i - (this.steps.length - 1) / 2) * 32;
      this.progress.fillStyle(i < this.i || (i === this.i && cleared) ? C.green : i === this.i ? C.yellow : C.paper2);
      this.progress.lineStyle(3, C.ink).fillCircle(x, 102, 7).strokeCircle(x, 102, 7);
    });
  }

  private drawRule(cleared: boolean) {
    const g = this.diagram.clear();
    const rule = this.step.rule;
    this.hammer.setVisible(!cleared && rule === 'hammer');
    if (cleared) return;
    const x = rule === 'line' ? DW / 2 - 20 : DW / 2, y = 173;
    const tile = (dx: number, dy: number, fill: number) => {
      const px = x + dx - 19, py = y + dy - 19;
      g.fillStyle(fill).fillRoundedRect(px, py, 38, 38, 5);
      g.lineStyle(4, C.ink).strokeRoundedRect(px, py, 38, 38, 5);
    };
    const spark = (dx: number) => {
      g.fillStyle(C.yellow).fillRect(x + dx - 4, y - 24, 8, 48).fillRect(x + dx - 24, y - 4, 48, 8);
      g.fillRect(x + dx - 12, y - 12, 24, 24);
      g.fillStyle(C.red).fillRect(x + dx - 5, y - 5, 10, 10);
    };
    switch (rule) {
      case 'line':
        for (const dx of [-154, -111, -68]) tile(dx, 0, C.green);
        tile(-25, 0, C.yellow);
        this.drawArrow(g, x + 20, y, 0);
        for (const dx of [66, 109, 152, 195]) tile(dx, 0, C.paper2);
        break;
      case 'pull':
        tile(-97, 0, C.red); tile(97, 0, C.blue);
        this.drawArrow(g, x - 49, y, 0); this.drawArrow(g, x + 49, y, Math.PI);
        spark(0);
        break;
      case 'push':
        tile(-23, 0, C.red); tile(23, 0, C.red);
        this.drawArrow(g, x - 76, y, Math.PI); this.drawArrow(g, x + 76, y, 0);
        break;
      case 'chain':
        tile(-137, 0, C.red); tile(-94, 0, C.red); tile(31, 0, C.blue);
        this.drawArrow(g, x - 42, y, 0); this.drawArrow(g, x + 82, y, 0);
        spark(134);
        break;
      case 'spin':
        tile(-72, 0, C.red); tile(72, 0, C.blue);
        this.drawArrow(g, x, y, -Math.PI / 4);
        break;
      case 'hammer':
        for (const dx of [-74, -31]) for (const dy of [-20, 23]) tile(dx, dy, C.yellow);
        this.drawArrow(g, x + 5, y, Math.PI);
        break;
    }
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
    }, 500);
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
    if (!this.ready) return;
    const [gx, gy] = this.step.target;
    const card = !this.step.piece;
    const selecting = !!this.s.g.selectMode;
    const piece = this.s.g.tray[0];
    const w = card ? 2 : piece?.w ?? 1, h = card ? 2 : piece?.h ?? 1;
    const { x, y, pad, cs } = this.s.boardRect;
    const left = x + pad + gx * cs, top = y + pad + gy * cs;
    const motion = !reduced();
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
    g.lineStyle(5, C.ink).strokeRoundedRect(from.x - 56, from.y - 69, 112, 138, 17);
    g.lineStyle(3, C.yellow, 0.7 + 0.3 * pulse).strokeRoundedRect(from.x - 55, from.y - 68, 110, 136, 16);

    if (!card && (this.i === 0 || !motion)) {
      // 멀리서도 탭할 위치를 알 수 있도록 화살표 끝을 첫 목표 칸에 둔다.
      const first = piece?.cells[0];
      if (first) drawGuideCursor(g, left + (first.x + 0.52) * cs, top + (first.y + 0.52) * cs);
      return;
    }
    const fraction = motion ? Math.max(0, Math.min(1, (phase - 0.15) / 0.65)) : 1;
    const k = fraction * fraction * (3 - 2 * fraction);
    drawGuideCursor(g, from.x + (to.x - from.x) * k, from.y + (to.y - from.y) * k);
  }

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
    save();
    if (this.skipped && !this.full) {
      this.s.startRun('normal');
      ads.init();
    } else {
      this.s.scene.start('Title', { menuTour: !this.skipped });
    }
  }

  destroy() {
    if (this.next !== null) window.clearTimeout(this.next);
    this.panel.destroy();
  }
}
