// 첫 실행 튜토리얼. 정해 둔 판에서 한 단계씩 직접 해 본다
import Phaser from 'phaser';
import type { GameScene } from './scenes/GameScene';
import { profile, save } from './save';
import { audio } from './audio';
import { text, button, inkBox, C, BODY, DW } from './ui';
import type { PieceCell } from './logic';

interface Step {
  title: string;
  body: string;
  board?: string[];
  tray?: (string | null)[];
  specs?: Partial<PieceCell>[][];
  target?: [number, number]; // 트레이 0번 블록을 놓을 칸 (좌상단)
  card?: boolean;
  done?: (s: GameScene) => boolean;
}

const E = '........';
const STEPS: Step[] = [
  { title: '줄을 채우면 사라져요', body: '아래 블록을 반짝이는 칸으로 끌어 놓아 보세요.',
    board: [E, E, E, E, E, E, E, '#######.'], tray: ['dot0', null, null], target: [7, 7], done: (s) => s.g.evlog.includes('clear') },
  { title: 'N + S = 펑', body: '빨간 N 옆에 파란 S를 붙이면 둘레 3x3이 터져요.',
    board: [E, E, E, '..#.#...', '...n....', '..##....', E, E], tray: ['dot0', null, null], specs: [[{ fixed: 'S' }]], target: [4, 4], done: (s) => s.g.runStats.bombs >= 1 },
  { title: '같은 극은 밀어내요', body: 'N 옆에 N을 두면 서로 한 칸씩 밀려요.\n판 밖으로 떨어진 블록은 보너스 점수.',
    board: [E, E, E, '.......n', E, E, E, E], tray: ['dot0', null, null], specs: [[{ fixed: 'N' }]], target: [6, 3], done: (s) => s.g.runStats.shatter >= 1 },
  { title: '바늘 자석은 돌아요', body: '바늘이 그려진 칸은 놓는 순간 빙글 돌아요.\n어디를 가리킬지는 운! 아무 데나 놓아 보세요.',
    board: [E, E, E, E, E, E, E, E], tray: ['i20', null, null], specs: [[{ d: 2 }, { d: 6 }]], done: (s) => s.g.runStats.turns >= 4 },
  { title: '카드', body: '줄을 지우다 보면 카드가 생겨요.\n망치를 눌러 보고, 부술 블록을 찍으세요.',
    board: [E, E, '...#....', '..###...', '...#....', E, E, E], tray: [null, null, null], card: true, done: (s) => s.g.runStats.cards >= 1 },
  { title: '끝!', body: '놓을 데도 없고 카드도 없으면 게임 오버예요.\n자석끼리 연달아 터뜨리면 점수가 확 뛰어요.' },
];

export class Tutorial {
  private i = -1;
  private panel: Phaser.GameObjects.Container;
  private title: Phaser.GameObjects.Text;
  private body: Phaser.GameObjects.Text;
  private next: ReturnType<typeof button>;
  private waitingNext = false;

  constructor(private s: GameScene) {
    const c = s.add.container(DW / 2, 190);
    const g = inkBox(s.add.graphics(), -330, -100, 660, 196, C.card, { r: 12 });
    c.add(s.add.zone(0, 0, 660, 200).setInteractive());
    c.add(g);
    this.title = text(s, -300, -62, '', 32, C.redS, { origin: [0, 0.5] });
    this.body = text(s, -300, 10, '', 21, C.text, { origin: [0, 0.5], font: BODY, bold: true, wrap: 600, align: 'left', lineSpacing: 6 });
    const skip = button(s, 250, -64, 130, 46, '건너뛰기', () => this.finish(), { color: C.paper2, size: 18, sound: 'back' }).setName('tutSkip');
    this.next = button(s, 230, 62, 170, 54, '다음', () => this.advance(), { color: C.red, size: 24 }).setName('tutNext');
    c.add([this.title, this.body, skip, this.next]);
    s.root.add(c);
    this.panel = c;
    this.advance();
  }

  private get step() { return STEPS[this.i]; }

  private advance() {
    this.i++;
    if (this.i >= STEPS.length) { this.finish(); return; }
    const st = this.step, s = this.s;
    this.title.setText(st.title);
    this.body.setText(st.body);
    const last = this.i === STEPS.length - 1;
    this.waitingNext = !st.done;
    this.next.setVisible(this.waitingNext).setLabel(last ? '시작' : '다음');
    if (st.board) s.setBoardRows(st.board);
    if (st.tray) s.setTrayKeys(st.tray, st.specs);
    if (st.card) { s.g.hand = []; s.g.addCard('hammer'); }
    s.handChanged();
    if (this.i > 0) audio.sample('jingle_reward', 0.6);
    this.panel.setScale(0.9);
    s.tweens.add({ targets: this.panel, scale: 1, duration: 300, ease: 'Back.Out' });
  }

  onTurnEnded() {
    const st = this.step;
    if (!st?.done) return;
    // 회전 자석 단계: 블록이 다 떨어지면 다시 채워 준다
    if (st.tray && this.s.g.tray.every((p) => !p) && !st.done(this.s)) this.s.setTrayKeys(st.tray, st.specs);
    if (st.done(this.s)) this.s.time.delayedCall(700, () => this.advance());
  }

  allowSlot(slot: number) { return !this.waitingNext && slot === 0; }
  allowDrop(_slot: number, gx: number, gy: number) {
    const t = this.step?.target;
    return !t || (t[0] === gx && t[1] === gy);
  }
  allowCard() { return !!this.step?.card; }

  // 목표 칸을 깜빡여 알려 준다
  drawHint(g: Phaser.GameObjects.Graphics, clock: number) {
    const t = this.step?.target;
    if (!t || this.s.g.busy) return;
    const p = this.s.g.tray[0];
    if (!p) return;
    const a = 0.25 + 0.2 * Math.sin(clock / 160);
    g.fillStyle(0xffc83d, a);
    for (const c of p.cells) g.fillRoundedRect(this.s.cellX(t[0] + c.x) + 3, this.s.cellY(t[1] + c.y) + 3, this.s.boardRect.cs - 6, this.s.boardRect.cs - 6, 10);
  }

  finish() {
    profile.tutorialDone = true;
    save();
    this.destroy();
    this.s.startRun('normal');
  }

  destroy() { if (this.panel.scene) this.panel.destroy(); }
}
