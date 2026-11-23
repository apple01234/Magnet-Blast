// 첫 플레이: 보드에서 한 번에 한 동작을 보여 주고, 실제 효과가 끝나면 다음 판을 연다.
import type Phaser from 'phaser';
import type { GameScene } from './scenes/GameScene';
import { profile, save } from './save';
import { audio } from './audio';
import { ads } from './monetization';
import { button, C, DW, reduced } from './ui';
import type { PieceCell } from './logic';
import { t, lang } from './i18n';

interface Step {
  board: string[];
  target: [number, number];
  piece?: string;
  cell?: Partial<PieceCell>;
}

const E = '........';
const STEPS: Step[] = [
  { board: [E, E, E, E, E, E, E, '#######.'], target: [7, 7], piece: 'dot0' },
  { board: [E, E, E, E, E, E, '##.#####', '##.#####'], target: [2, 6], piece: 'i21' },
  { board: [E, E, E, '..#.#...', '...n....', '..##....', E, E], target: [4, 4], piece: 'dot0', cell: { fixed: 'S' } },
  { board: [E, E, E, '.#n.....', '.#......', '..##....', E, E], target: [2, 4], piece: 'dot0', cell: { fixed: 'S' } },
  { board: [E, E, E, '.......n', E, E, E, E], target: [6, 3], piece: 'dot0', cell: { fixed: 'N' } },
  { board: ['..n.....', E, E, E, E, E, E, E], target: [2, 1], piece: 'dot0', cell: { fixed: 'N' } },
  { board: [E, E, E, E, E, E, E, E], target: [3, 5], piece: 'dot0', cell: { d: 0 } },
  { board: [E, E, E, '...##...', '...##...', E, E, E], target: [3, 3] },
];

export class Tutorial {
  private i = 0;
  private panel: Phaser.GameObjects.Container;
  private guide: Phaser.GameObjects.Graphics;
  private progress: Phaser.GameObjects.Graphics;
  private check: Phaser.GameObjects.Image;
  private next: number | null = null;
  private finishing = false;

  constructor(private s: GameScene) {
    this.panel = s.add.container();
    this.guide = s.add.graphics();
    this.progress = s.add.graphics();
    this.check = s.add.image(DW / 2, 222, 'k-checkmark').setDisplaySize(72, 72).setVisible(false);
    const skip = button(s, lang().rtl ? 112 : DW - 112, 58, 142, 60, t('tut.skip'), () => this.finish(), {
      color: C.paper2, size: 23, sound: 'back',
    }).setName('tutSkip');
    this.panel.add([this.progress, this.check, this.guide, skip]);
    s.root.add(this.panel);
    this.loadStep();
  }

  private get step() { return STEPS[this.i]; }

  private loadStep() {
    const { board, piece, cell } = this.step;
    this.s.setBoardRows(board);
    this.s.setTrayKeys([piece ?? null, null, null], cell ? [[cell]] : []);
    this.s.g.hand = piece ? [] : ['hammer'];
    this.s.handChanged();
    this.showProgress(false);
  }

  private showProgress(cleared: boolean) {
    this.check.setVisible(cleared);
    this.progress.clear();
    STEPS.forEach((_, i) => {
      const x = DW / 2 + (i - (STEPS.length - 1) / 2) * 32;
      this.progress.fillStyle(i < this.i || (i === this.i && cleared) ? C.green : i === this.i ? C.yellow : C.paper2);
      this.progress.lineStyle(3, C.ink).fillCircle(x, 148, 8).strokeCircle(x, 148, 8);
    });
  }

  onTurnEnded() {
    if (this.finishing) { this.finish(); return; }
    this.showProgress(true);
    audio.sample('jingle_reward', 0.6);
    // 저사양 화면에서도 확인 표시가 실제 시간 기준으로 지나간다.
    this.next = window.setTimeout(() => {
      this.next = null;
      if (this.i === STEPS.length - 1) this.finish();
      else { this.i++; this.loadStep(); }
    }, 800);
  }

  private get ready() { return !this.finishing && !this.next && !this.s.g.busy; }
  allowSlot(slot: number) { return this.ready && !!this.step.piece && slot === 0; }
  allowDrop(gx: number, gy: number) {
    return this.ready && this.step.target[0] === gx && this.step.target[1] === gy;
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
    const stronger = card && selecting;
    g.fillStyle(C.yellow, stronger ? 0.32 : 0.16 + 0.12 * pulse).fillRoundedRect(left + 3, top + 3, w * cs - 6, h * cs - 6, 10);
    g.lineStyle(5, C.ink, 0.85).strokeRoundedRect(left + 3, top + 3, w * cs - 6, h * cs - 6, 10);
    g.lineStyle(3, C.yellow).strokeRoundedRect(left + 5, top + 5, w * cs - 10, h * cs - 10, 8);
    if (dragging || selecting) return;

    const from = card ? this.s.cardPosition() : this.s.slotPosition(0);
    const to = { x: left + (card ? 0.5 : w / 2) * cs, y: top + (card ? 0.5 : h / 2) * cs };
    const phase = (clock % 1700) / 1700;
    const heading = Math.atan2(to.y - from.y, to.x - from.x);
    const dx = Math.cos(heading), dy = Math.sin(heading);
    // 점선과 화살표는 움직임을 줄인 설정에서도 방향을 보여 준다.
    const distance = Math.hypot(to.x - from.x, to.y - from.y);
    for (let d = 82; d < distance - 68; d += 33) {
      g.fillStyle(C.ink, 0.65).fillCircle(from.x + d * dx, from.y + d * dy, 5);
      g.fillStyle(C.yellow, 0.85).fillCircle(from.x + d * dx, from.y + d * dy, 3);
    }
    const arrowX = to.x - dx * 53, arrowY = to.y - dy * 53;
    const tipX = arrowX + dx * 20, tipY = arrowY + dy * 20;
    const a = [tipX, tipY, arrowX - dx * 13 - dy * 14, arrowY - dy * 13 + dx * 14, arrowX - dx * 13 + dy * 14, arrowY - dy * 13 - dx * 14] as const;
    g.lineStyle(6, C.ink).strokeTriangle(...a).fillStyle(C.yellow).fillTriangle(...a);
    g.lineStyle(5, C.ink).strokeRoundedRect(from.x - 56, from.y - 69, 112, 138, 17);
    g.lineStyle(3, C.yellow, 0.7 + 0.3 * pulse).strokeRoundedRect(from.x - 55, from.y - 68, 110, 136, 16);

    const fraction = motion ? Math.max(0, Math.min(1, (phase - 0.15) / 0.65)) : 0;
    const k = fraction * fraction * (3 - 2 * fraction);
    this.drawHand(g, from.x + (to.x - from.x) * k, from.y + (to.y - from.y) * k);
  }

  private drawHand(g: Phaser.GameObjects.Graphics, x: number, y: number) {
    g.fillStyle(C.ink).fillRoundedRect(x + 2, y + 15, 47, 37, 14).fillRoundedRect(x - 6, y - 4, 23, 48, 10);
    g.fillStyle(0xffffff).fillRoundedRect(x + 6, y + 19, 39, 29, 10).fillRoundedRect(x - 2, y, 15, 39, 7);
    g.lineStyle(3, C.ink, 0.7).lineBetween(x + 23, y + 21, x + 23, y + 30).lineBetween(x + 33, y + 21, x + 33, y + 29);
  }

  finish() {
    this.finishing = true;
    if (this.s.g.busy) return;
    profile.tutorialDone = true;
    save();
    this.s.startRun('normal');
    ads.init();
  }

  destroy() {
    if (this.next !== null) window.clearTimeout(this.next);
    this.panel.destroy();
  }
}
