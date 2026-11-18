// 첫 실행 튜토리얼: 정해진 판에서 줄 클리어 → 인력 폭탄 → 척력·판 밖 파괴 → 회전 자석 → 카드 순서로 직접 해 본다
import Phaser from 'phaser';
import type { GameScene } from './scenes/GameScene';
import { profile, save } from './save';
import { audio } from './audio';
import { text, button, roundRect, C, BODY, DW } from './ui';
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
  { title: '1. 줄 채우기', body: '아래 블록을 끌어다 빛나는 칸에 놓으세요.\n가로나 세로 한 줄이 꽉 차면 사라져요!',
    board: [E, E, E, E, E, E, E, '#######.'], tray: ['dot0', null, null], target: [7, 7], done: (s) => s.g.evlog.includes('clear') },
  { title: '2. N과 S는 끌어당긴다', body: '빨간 N극 옆에 파란 S극을 붙여 보세요.\n철컥! 3x3 슈퍼 자석 폭탄이 터집니다.',
    board: [E, E, E, '..#.#...', '...n....', '..##....', E, E], tray: ['dot0', null, null], specs: [[{ fixed: 'S' }]], target: [4, 4], done: (s) => s.g.runStats.bombs >= 1 },
  { title: '3. 같은 극은 밀어낸다', body: 'N극 옆에 N극을 놓으면 서로 밀려나요.\n판 밖으로 밀린 블록은 산산조각 + 보너스!',
    board: [E, E, E, '.......n', E, E, E, E], tray: ['dot0', null, null], specs: [[{ fixed: 'N' }]], target: [6, 3], done: (s) => s.g.runStats.shatter >= 1 },
  { title: '4. 회전 자석', body: '나침반 바늘이 그려진 칸은 회전 자석이에요.\n놓는 순간 룰렛처럼 돌아 N(빨강)이 가리킬 방향이 정해져요. 아무 데나 놓아 보세요.',
    board: [E, E, E, E, E, E, E, E], tray: ['i20', null, null], specs: [[{ d: 2 }, { d: 6 }]], done: (s) => s.g.runStats.turns >= 4 },
  { title: '5. 파워 카드', body: '줄을 지우면 파워 카드를 얻어요.\n망치 카드를 누르고 부술 블록을 탭하세요.',
    board: [E, E, '...#....', '..###...', '...#....', E, E, E], tray: [null, null, null], card: true, done: (s) => s.g.runStats.cards >= 1 },
  { title: '준비 완료!', body: '블록을 놓을 곳이 없고 카드도 없으면 게임 오버.\n자석을 이용해 연쇄 폭발을 노려 보세요!' },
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
    const g = s.add.graphics();
    roundRect(g, -330, -100, 660, 200, 20, 0x231a4f);
    g.lineStyle(3, C.gold).strokeRoundedRect(-330, -100, 660, 200, 20);
    c.add(s.add.zone(0, 0, 660, 200).setInteractive());
    c.add(g);
    this.title = text(s, -300, -64, '', 30, '#ffc83d', { origin: [0, 0.5] });
    this.body = text(s, -300, 10, '', 21, C.text, { origin: [0, 0.5], font: BODY, bold: true, wrap: 600, align: 'left', lineSpacing: 6 });
    const skip = button(s, 250, -64, 130, 46, '건너뛰기', () => this.finish(), { color: C.line, textColor: '#ffffff', size: 18, sound: 'back' }).setName('tutSkip');
    this.next = button(s, 230, 66, 170, 54, '다음', () => this.advance(), { size: 24 }).setName('tutNext');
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
    this.next.setVisible(this.waitingNext).setLabel(last ? '시작하기' : '다음');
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
