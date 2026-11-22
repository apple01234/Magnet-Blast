// 마그넷 블라스트 규칙 + 턴 진행 (렌더링과 분리).
// 연출은 Fx 인터페이스로 요청만 하고, 화면 쪽(GameScene)이 그린다. 좌표는 모두 '칸' 단위.
import {
  N, DIRS, COLOR_COUNT, MAG, FIXED_SHARE, SCORE, CHAIN_STEP, HAND_MAX, MAX_CASCADE, MAX_PASSES, OVERLOAD_AT, DAILY_PIECES,
  CARD_INFO, SHAPES, SHAPE_LIST, RAMP, CARD_PTS_PER_LV, BOMB_LINES, HAMMER_SHAPE, JOKER_TURNS, perkTier, keepChance, type CardType,
  FEVER, SPECIAL, TIME_ATTACK, STORM_MAKE, VORTEX_R, LASER_BLOCK,
} from './data';
import { mulberry32 } from './rng';
import { t } from './i18n';
import { goalValue, type StageDef } from './stages';

export type Pole = 'N' | 'S';
export interface Mag { d: number; angle: number }
export type Special = 'chest' | 'prism'; // 보물상자 · 프리즘 블록
export interface Block {
  id: number; color: number; gold: boolean; fixed: Pole | null; mag: Mag | null; special: Special | null;
  ox: number; oy: number; scale: number; flash: number; sx: number; sy: number; rot: number; dying?: boolean;
}
export interface PieceCell { x: number; y: number; d: number | null; fixed: Pole | null; special: Special | null }
export interface Piece { key: string; w: number; h: number; gold: boolean; color: number; cells: PieceCell[] }
export type Mode = 'normal' | 'daily' | 'tutorial' | 'time' | 'stage';
export interface RunStats { lines: number; bombs: number; shatter: number; maxCombo: number; maxChain: number; cards: number; overloads: number; turns: number; fevers: number; chests: number; prisms: number; allClears: number }
export interface SelectMode { cardIndex: number; type: CardType; kind: 'lines' | 'cell'; axis: 'row' | 'col'; lines: { axis: 'row' | 'col'; idx: number }[] }
interface TurnStats { clears: number; attracts: number; oob: number; chain: number; overloaded?: boolean }

export type SoundName = 'pick' | 'drop' | 'back' | 'tick' | 'snap' | 'boom' | 'push' | 'shatter' | 'chime' | 'card' | 'pluck' | 'land' | 'whoosh' | 'over';
export type BannerKind = '' | 'overload' | 'combo' | 'red' | 'info';

export interface Fx {
  tween(ms: number, fn: (p: number) => void): Promise<void>;
  play(name: SoundName, a?: number, b?: number): void;
  burst(cx: number, cy: number, colors: number[], count: number, speed?: number): void;
  ring(cx: number, cy: number, r: number, color: number): void;
  explosion(cx: number, cy: number): void;
  floatText(cx: number, cy: number, text: string, color: number, size: number): void;
  banner(text: string, kind?: BannerKind): void;
  shake(a: number): void;
  hitstop(ms: number): void;
  flash(a: number): void;
  punch(a: number): void;
  pulse(color: number, a: number): void;
  buzz(heavy?: boolean): void;
  tally(base: number, mul: number, label: string): void;
  blockColor(color: number, gold: boolean): number;
  handChanged(newIndex?: number): void;
  statsChanged(): void;
  flyCard(i: number): void;
  turnEnded(): void;
  gameOver(): void;
  cardUsed(type: CardType): void; // 카드를 쓸 때마다 (경험치)
  feverChanged(on: boolean): void; // 피버 타임 시작·끝
  chestOpened(coins: number): void; // 보물상자를 열어 코인을 얻음 (저장은 화면 쪽)
  allClear(): void; // 판을 모두 비움 (화면 전체 연출)
}

export const GOLD_HEX = 0xffc83d;
const N_COL = 0xef5a68, S_COL = 0x5b8fe0;
const easeOut = (p: number) => 1 - Math.pow(1 - p, 3);
const inb = (x: number, y: number) => x >= 0 && y >= 0 && x < N && y < N;

export class MagnetGame {
  board: (Block | null)[][] = [];
  tray: (Piece | null)[] = [];
  hand: CardType[] = [];
  score = 0; best = 0; combo = 0; mult = 1; multTurns = 0;
  busy = false; over = false; selectMode: SelectMode | null = null;
  mode: Mode = 'normal';
  piecesLeft = Infinity;
  stage: StageDef | null = null; // 스테이지 모드의 스테이지
  stageWon = false; // 스테이지 목표를 채워서 끝났는지
  revived = false;
  fever = 0; // 피버 게이지 0~FEVER.max
  feverMs = 0; // 남은 피버 시간 (0 이면 피버 아님)
  timeLeft = 0; // 타임어택 남은 시간
  timeUp = false; // 타임어택 시간이 다 됨 (진행 중인 턴이 끝나면 게임 오버)
  runStats: RunStats = MagnetGame.emptyStats();
  evlog: string[] = []; // 테스트용 사건 기록 ('spin', 'clear')
  private uid = 0;
  private spinning = 0; // 지금 돌고 있는 자석 룰렛 수
  private queue: (() => Promise<void>)[] = []; // 진행 중인 턴 뒤에 이어서 처리할 턴
  private specialQ: { special: Special; x: number; y: number }[] = []; // 부서진 특수 블록 (연쇄 중간에 차례로 연다)
  private rng: () => number = mulberry32(Date.now());
  // 카드 레벨 (화면 쪽이 저장 데이터로 채운다). 레벨 효과의 확률은 Math.random 을 쓴다:
  // 판 난수를 쓰면 레벨에 따라 일일 도전의 블록 순서가 달라지기 때문
  cardLevel: (type: CardType) => number = () => 1;
  keepRoll: () => number = Math.random; // 카드가 남을지 굴리는 난수 (테스트에서 바꿔 끼움)
  private boost = 1; // 카드 턴 동안 그 카드 레벨만큼 점수 배율

  constructor(private fx: Fx) {}

  static emptyStats(): RunStats { return { lines: 0, bombs: 0, shatter: 0, maxCombo: 0, maxChain: 0, cards: 0, overloads: 0, turns: 0, fevers: 0, chests: 0, prisms: 0, allClears: 0 }; }

  // 난수
  seed(n: number) { this.rng = mulberry32(n); }
  private rand() { return this.rng(); }
  private randInt(n: number) { return Math.floor(this.rand() * n); }
  private pickWeighted<T extends { weight: number }>(list: T[]): T {
    let r = this.rand() * list.reduce((s, it) => s + it.weight, 0);
    for (const it of list) { if ((r -= it.weight) < 0) return it; }
    return list[list.length - 1];
  }

  // 생성
  newGame(mode: Mode, best: number, seed?: number, stage?: StageDef | null) {
    this.mode = mode;
    this.stage = mode === 'stage' ? stage ?? null : null;
    this.stageWon = false;
    this.board = Array.from({ length: N }, () => Array(N).fill(null));
    this.hand = [];
    this.score = 0; this.combo = 0; this.mult = 1; this.multTurns = 0;
    this.busy = false; this.over = false; this.selectMode = null; this.uid = 0; this.revived = false;
    this.spinning = 0; this.queue = []; this.specialQ = [];
    this.fever = 0; this.feverMs = 0;
    this.timeLeft = mode === 'time' ? TIME_ATTACK.ms : 0; this.timeUp = false;
    this.best = best;
    this.piecesLeft = mode === 'daily' ? DAILY_PIECES : Infinity;
    this.runStats = MagnetGame.emptyStats();
    this.evlog.length = 0;
    this.rng = mulberry32(seed ?? Date.now());
    if (this.stage) {
      this.piecesLeft = this.stage.pieces;
      if (this.stage.board) this.loadRows(this.stage.board);
      this.hand = [...(this.stage.cards ?? [])];
    }
    this.refillTray();
  }

  // 스테이지 처음 판 (stages.ts 의 글자 형식)
  loadRows(rows: string[]) {
    const make = (ch: string): Block | null => {
      if (ch === '.') return null;
      if (ch === 'G') return this.newBlock(-1, true, null);
      if (ch === 'C' || ch === 'P') return this.newBlock(1, false, null, null, ch === 'C' ? 'chest' : 'prism');
      if (ch === '#') return this.newBlock(0, false, null);
      if (ch === 'B') return this.newBlock(4, false, null);
      if (ch === 'n' || ch === 's') return this.newBlock(2, false, null, ch.toUpperCase() as Pole);
      if (ch >= '0' && ch <= '7') return this.newBlock(4, false, Number(ch));
      return this.newBlock((ch.charCodeAt(0) - 97) % COLOR_COUNT, false, null);
    };
    this.board = Array.from({ length: N }, (_, y) => Array.from({ length: N }, (_, x) => make(rows[y]?.[x] ?? '.')));
  }

  // 스테이지 목표 진행도
  stageProgress() { return this.stage ? goalValue(this.stage.goal.kind, this.runStats, this.score) : 0; }
  stageGoalMet() { return !!this.stage && this.stageProgress() >= this.stage.goal.n; }

  // 난이도 단계 (0부터). 튜토리얼은 늘 0
  level() { return this.mode === 'tutorial' || this.mode === 'stage' ? 0 : Math.min(RAMP.max, Math.floor(this.runStats.turns / RAMP.every)); }
  private shapePool() {
    const L = this.level();
    if (!L) return SHAPE_LIST;
    const k = (n: number) => Math.min(RAMP.maxW, Math.max(RAMP.minW, 1 + RAMP.size * L * (n - 3)));
    return SHAPE_LIST.map((s) => ({ ...s, weight: s.weight * k(s.cells.length) }));
  }

  magnetChance() { if (this.stage?.mag != null) return this.stage.mag; return Math.min(MAG.max, MAG.base * Math.pow(2, this.score / MAG.scoreFor2x)); }

  newBlock(color: number, gold: boolean, d: number | null, fixed: Pole | null = null, special: Special | null = null): Block {
    return {
      id: ++this.uid, color, gold, fixed, special, mag: d == null ? null : { d, angle: d * Math.PI / 4 },
      ox: 0, oy: 0, scale: 1, flash: 0, sx: 1, sy: 1, rot: 0,
    };
  }

  makePiece(key?: string, opts: { gold?: boolean; magnets?: boolean } = {}): Piece {
    const shape = key ? SHAPES[key] : this.pickWeighted(this.shapePool());
    const gold = !!opts.gold, special = !gold && opts.magnets !== false;
    const p = this.magnetChance();
    const cells: PieceCell[] = shape.cells.map(([x, y]) => ({ x, y, d: null, fixed: null, special: null }));
    // 칸마다 확률 p 로 특수 칸이 되고, 그중 FIXED_SHARE 는 고정 극, 나머지는 회전 자석.
    // 한 블록의 고정 극은 모두 같은 극이고 서로 붙여 두지 않는다(대각선 포함). 놓자마자 저절로 밀리는 걸 막으려고.
    const pole: Pole = this.rand() < 0.5 ? 'N' : 'S';
    if (special) for (const c of cells) {
      if (this.rand() >= p) continue;
      if (this.rand() >= FIXED_SHARE) { c.d = this.randInt(8); continue; }
      if (!cells.some((o) => o.fixed && Math.abs(o.x - c.x) <= 1 && Math.abs(o.y - c.y) <= 1)) c.fixed = pole;
    }
    // 가끔 한 칸이 특수 블록이 된다 (자석 성질은 없앤다)
    if (special && this.mode !== 'tutorial' && this.rand() < (this.stage?.special ?? SPECIAL.chance)) {
      const c = cells[this.randInt(cells.length)];
      c.d = null; c.fixed = null;
      c.special = this.rand() < SPECIAL.chestShare ? 'chest' : 'prism';
    }
    return { key: shape.key, w: shape.w, h: shape.h, gold, color: gold ? -1 : this.randInt(COLOR_COUNT), cells };
  }

  // 트레이 블록을 시계 방향 90° 회전 (자석 방향도 함께 90°)
  rotatePiece(p: Piece): Piece {
    const cells = p.cells.map((c) => ({ ...c, x: p.h - 1 - c.y, y: c.x, d: c.d == null ? null : (c.d + 2) % 8 }));
    cells.sort((a, b) => a.y - b.y || a.x - b.x);
    const sig = JSON.stringify(cells.map((c) => [c.x, c.y]));
    const shape = SHAPE_LIST.find((s) => JSON.stringify(s.cells) === sig);
    return { ...p, key: shape ? shape.key : p.key, w: p.h, h: p.w, cells };
  }

  refillTray() { this.tray = [this.makePiece(), this.makePiece(), this.makePiece()]; }

  fits(piece: Piece, gx: number, gy: number) {
    for (const c of piece.cells) {
      const x = gx + c.x, y = gy + c.y;
      if (!inb(x, y) || this.board[y][x]) return false;
    }
    return true;
  }

  canPlaceAnywhere(piece: Piece) {
    for (let y = 0; y <= N - piece.h; y++) for (let x = 0; x <= N - piece.w; x++) if (this.fits(piece, x, y)) return true;
    return false;
  }

  // 점수
  // 득점: 기본 점수 × 배율(콤보 등 × 카드 배수). 화면 위 계산대가 이 두 숫자를 세어 올린 뒤 곱한다
  addScore(base: number, o: { mul?: number; x?: number; y?: number; color?: number; label?: string; tally?: boolean } = {}) {
    const mul = (o.mul || 1) * this.mult * this.boost * (this.feverMs > 0 ? FEVER.mul : 1);
    const pts = Math.round(base * mul);
    this.score += pts;
    if (o.x != null && o.y != null) this.fx.floatText(o.x, o.y, '+' + pts.toLocaleString(), o.color ?? 0xffffff, pts >= 1000 ? 56 : pts >= 300 ? 46 : 38);
    if (this.score > this.best) this.best = this.score;
    if (o.tally !== false) this.fx.tally(Math.round(base), mul, o.label || '');
    this.fx.statsChanged();
    return pts;
  }

  // 피버: 게이지가 가득 차면 잠시 점수 배율. 피버 중에는 게이지가 차지 않는다
  private addFever(n: number) {
    if (this.mode === 'tutorial' || this.feverMs > 0 || this.over) return;
    this.fever = Math.min(FEVER.max, this.fever + n);
    if (this.fever < FEVER.max) return;
    this.fever = 0;
    this.feverMs = FEVER.ms;
    this.runStats.fevers++;
    this.fx.banner(t('g.fever'), 'overload');
    this.fx.feverChanged(true);
  }

  // 화면이 매 프레임 게임 시간(일시정지·히트스톱 제외)을 넘겨준다: 피버 시간과 타임어택 시계
  tick(ms: number) {
    if (this.over) return;
    if (this.feverMs > 0) {
      this.feverMs -= ms;
      if (this.feverMs <= 0) { this.feverMs = 0; this.fx.banner(t('g.feverEnd'), 'info'); this.fx.feverChanged(false); }
    }
    if (this.mode === 'time' && !this.timeUp) {
      this.timeLeft = Math.max(0, this.timeLeft - ms);
      if (this.timeLeft > 0) return;
      this.timeUp = true;
      this.selectMode = null;
      if (this.busy) this.fx.handChanged(); else this.endGame();
    }
  }

  // 카드
  addCard(type: CardType) {
    if (this.hand.length >= HAND_MAX) { this.fx.banner(t('g.handFull'), 'info'); return; }
    this.hand.push(type);
    this.fx.play('card');
    this.fx.handChanged(this.hand.length - 1);
  }
  randomCard(): CardType {
    return this.pickWeighted(Object.entries(CARD_INFO).map(([type, c]) => ({ type: type as CardType, weight: c.weight }))).type;
  }

  // 자석: 8방향 룰렛 회전
  allMagnets() {
    const out: Block[] = [];
    for (const row of this.board) for (const b of row) if (b && b.mag) out.push(b);
    return out;
  }

  async spin(blocks: Block[]) {
    if (!blocks.length) return;
    this.evlog.push('spin');
    const TAU = Math.PI * 2;
    const items = blocks.map((b) => {
      const from = b.mag!.angle, d = this.randInt(8);
      const to = d * Math.PI / 4 + TAU * (Math.floor(from / TAU) + 2 + this.randInt(2));
      return { b, from, to, d, ms: 300 + this.rand() * 200 };
    });
    const total = Math.max(...items.map((it) => it.ms));
    const lead = items.reduce((a, b) => (b.ms > a.ms ? b : a));
    let lastStep: number | null = null;
    this.spinning++;
    await this.fx.tween(total, (p) => {
      const t = p * total;
      for (const it of items) {
        const q = Math.min(1, t / it.ms);
        it.b.mag!.angle = it.from + (it.to - it.from) * easeOut(q);
      }
      // 룰렛 틱: 가장 오래 도는 자석이 45°를 넘을 때마다
      const step = Math.floor(lead.b.mag!.angle / (Math.PI / 4));
      if (step !== lastStep) { lastStep = step; this.fx.play('tick'); }
    });
    this.spinning--;
    for (const it of items) { it.b.mag!.d = it.d; it.b.mag!.angle = it.d * Math.PI / 4; }
  }

  // 자석: 극 판정 (인력 → 3x3 폭탄, 척력 → 도미노)
  // 블록 b 에서 dirToward 방향을 향한 극 (N, S, 또는 옆면 null). 고정 극 블록은 8방향 모두 같은 극.
  private facingPole(b: Block | null, dirToward: number): Pole | null {
    if (!b) return null;
    if (b.fixed) return b.fixed;
    if (!b.mag) return null;
    if (b.mag.d === dirToward) return 'N';
    if ((b.mag.d + 4) % 8 === dirToward) return 'S';
    return null;
  }

  // 블록이 극을 내보내는 [극, 방향] 목록: 회전 자석은 양 끝 2개, 고정 극은 8방향
  private poleEnds(a: Block): [Pole, number][] {
    if (a.fixed) return DIRS.map((_, dir) => [a.fixed!, dir]);
    if (a.mag) return [['N', a.mag.d], ['S', (a.mag.d + 4) % 8]];
    return [];
  }

  private findInteractions() {
    const out: { type: 'repel' | 'attract'; a: Block; b: Block; ax: number; ay: number; bx: number; by: number; dir: number }[] = [];
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const a = this.board[y][x];
      if (!a) continue;
      for (const [pole, dir] of this.poleEnds(a)) {
        const bx = x + DIRS[dir][0], by = y + DIRS[dir][1];
        if (!inb(bx, by)) continue;
        if (by * N + bx < y * N + x) continue; // 쌍은 한 번만
        const b = this.board[by][bx];
        const bp = this.facingPole(b, (dir + 4) % 8);
        if (!bp || !b) continue;
        out.push({ type: bp === pole ? 'repel' : 'attract', a, b, ax: x, ay: y, bx, by, dir });
      }
    }
    return out;
  }

  private async resolveMagnets(stats: TurnStats) {
    for (let pass = 0; pass < MAX_PASSES; pass++) {
      const list = this.findInteractions();
      if (!list.length) return;
      const attracts = list.filter((it) => it.type === 'attract');
      if (attracts.length) { await this.superBombs(attracts, stats); continue; }
      for (const it of list) {
        const still = this.board[it.ay][it.ax] === it.a && this.board[it.by][it.bx] === it.b
          && this.facingPole(it.a, it.dir) && this.facingPole(it.b, (it.dir + 4) % 8);
        if (it.type !== 'repel' || !still) continue;
        await this.repel(it, stats);
      }
    }
  }

  private async superBombs(pairs: ReturnType<MagnetGame['findInteractions']>, stats: TurnStats) {
    this.fx.play('snap');
    // 두 자석이 '철컥' 붙는 연출
    await this.fx.tween(150, (p) => {
      const e = easeOut(p);
      for (const it of pairs) {
        const [dx, dy] = DIRS[it.dir];
        it.a.ox = dx * 0.5 * e; it.a.oy = dy * 0.5 * e;
        it.b.ox = -dx * 0.5 * e; it.b.oy = -dy * 0.5 * e;
        it.a.flash = it.b.flash = e;
      }
    });
    stats.attracts += pairs.length;
    await Promise.all(pairs.map((it) => this.explode(it.bx, it.by, 'SUPER BOMB', stats)));
  }

  // (cx, cy) 중심 3x3 폭발
  // stats 가 있으면 자석 연쇄로 친다 (조커 폭탄 카드는 없음)
  async explode(cx: number, cy: number, label: string, stats?: TurnStats) {
    const victims: [number, number, Block][] = [];
    for (let y = cy - 1; y <= cy + 1; y++) for (let x = cx - 1; x <= cx + 1; x++) {
      const b = inb(x, y) ? this.board[y][x] : null;
      if (b && !b.dying) { b.dying = true; victims.push([x, y, b]); this.noteSpecial(b, x, y); }
    }
    const px = cx + 0.5, py = cy + 0.5;
    const fx = this.fx;
    fx.play('boom');
    fx.buzz(true);
    fx.shake(14);
    fx.hitstop(80);
    fx.flash(0.55);
    fx.punch(0.05);
    fx.pulse(0xff503c, 0.55);
    if (label === 'SUPER BOMB') { this.runStats.bombs++; this.addFever(FEVER.bomb); }
    fx.explosion(px, py);
    fx.ring(px, py, 2.2, 0xffb020);
    fx.ring(px, py, 1.3, 0xffffff);
    fx.burst(px, py, [0xffb020, 0xff4d5e, 0x3d8bff, GOLD_HEX, 0xffffff], 80, 1.4);
    await fx.tween(260, (p) => {
      for (const [, , b] of victims) { b.flash = 1 - p; b.scale = 1 - easeOut(p); }
    });
    for (const [x, y, b] of victims) if (this.board[y][x] === b) this.board[y][x] = null;
    const link = this.chainStep(stats);
    this.addScore(SCORE.bomb + SCORE.bombBlock * victims.length,
      { x: px, y: py - 0.15, color: GOLD_HEX, mul: link.mul, label: link.tag(label === 'JOKER BOMB' ? t('g.jokerBomb') : victims.length ? t('g.bomb', { n: victims.length }) : t('g.superBomb')) });
    fx.floatText(px, py + 0.25, label === 'SUPER BOMB' ? t('g.superBomb') : t('g.jokerBomb'), 0xffb020, 28);
  }

  // 자석 연쇄: 한 턴 안에서 자력으로 난 득점(인력 폭탄·장외)마다 한 단계씩 오른다. 줄 지우기를 사이에 두어도 이어진다.
  // 줄 콤보(줄 수² × 콤보)와 달리 배율이 1 + 0.5·(단계−1) 로 완만하게 오른다: 1, 1.5, 2, 2.5 …
  private chainStep(stats?: TurnStats) {
    if (!stats) return { mul: 1, tag: (s: string) => s };
    const n = ++stats.chain;
    if (n < 2) return { mul: 1, tag: (s: string) => s };
    this.runStats.maxChain = Math.max(this.runStats.maxChain, n);
    this.fx.banner(t('g.chain', { n }), 'combo');
    return { mul: 1 + CHAIN_STEP * (n - 1), tag: (s: string) => t('g.chainTag', { label: s, n }) };
  }

  // 척력: 마주 본 두 블록이 서로 반대 방향으로 한 칸씩 밀린다 (뒤에 이어진 블록까지 도미노)
  private async repel(it: { ax: number; ay: number; bx: number; by: number; dir: number }, stats: TurnStats) {
    const chains = [this.planPush(it.bx, it.by, it.dir), this.planPush(it.ax, it.ay, (it.dir + 4) % 8)];
    this.fx.play('push');
    this.fx.shake(3);
    await this.fx.tween(150, (p) => {
      const e = easeOut(p);
      for (const ch of chains) for (const [x, y] of ch.cells) { const b = this.board[y][x]!; b.ox = ch.dx * e; b.oy = ch.dy * e; }
    });
    for (const ch of chains) await this.commitPush(ch, stats);
  }

  private planPush(x: number, y: number, dir: number) {
    const [dx, dy] = DIRS[dir];
    const cells: [number, number][] = [];
    let cx = x, cy = y;
    while (inb(cx, cy) && this.board[cy][cx]) { cells.push([cx, cy]); cx += dx; cy += dy; }
    return { cells, dx, dy };
  }

  private async commitPush(ch: { cells: [number, number][]; dx: number; dy: number }, stats: TurnStats) {
    const blocks = ch.cells.map(([x, y]) => this.board[y][x]!);
    for (const [x, y] of ch.cells) this.board[y][x] = null;
    for (let i = 0; i < blocks.length; i++) {
      const [x, y] = ch.cells[i], b = blocks[i];
      b.ox = b.oy = 0;
      const nx = x + ch.dx, ny = y + ch.dy;
      if (inb(nx, ny)) { this.board[ny][nx] = b; continue; }
      // 보드 밖으로 밀려난 블록 → 산산조각
      stats.oob++;
      const px = Math.max(-0.4, Math.min(N - 0.6, nx)) + 0.5, py = Math.max(-0.4, Math.min(N - 0.6, ny)) + 0.5;
      this.fx.play('shatter');
      this.fx.shake(8);
      this.fx.burst(px, py, [this.fx.blockColor(b.color, b.gold), 0xffffff, 0xcfd6ff], 34, 1.1);
      this.runStats.shatter++;
      this.noteSpecial(b, Math.max(0, Math.min(N - 1, nx)), Math.max(0, Math.min(N - 1, ny)));
      this.addFever(FEVER.oob);
      this.fx.hitstop(40);
      this.fx.pulse(0xff788c, 0.3);
      const link = this.chainStep(stats);
      this.addScore(SCORE.oob, { x: px, y: py, color: 0xff8a8a, mul: link.mul, label: link.tag(t('g.out')) });
      this.fx.floatText(px, py + 0.3, t('g.outFloat'), 0xff8a8a, 28);
    }
  }

  // 라인 클리어
  findLines() {
    const rows: number[] = [], cols: number[] = [];
    for (let y = 0; y < N; y++) if (this.board[y].every(Boolean)) rows.push(y);
    for (let x = 0; x < N; x++) if (this.board.every((r) => r[x])) cols.push(x);
    return { rows, cols };
  }

  async clearLines(rows: number[], cols: number[], { scoring = 'combo' }: { scoring?: 'combo' | 'flat' | 'none' } = {}) {
    const cells = new Map<number, [number, number]>();
    for (const y of rows) for (let x = 0; x < N; x++) if (this.board[y][x]) cells.set(y * N + x, [x, y]);
    for (const x of cols) for (let y = 0; y < N; y++) if (this.board[y][x]) cells.set(y * N + x, [x, y]);
    const lines = rows.length + cols.length;
    const order = [...cells.values()].sort((a, b) => (a[0] + a[1]) - (b[0] + b[1]));
    let gold = 0;
    for (const [x, y] of order) if (this.board[y][x]!.gold) gold++;
    const fx = this.fx;
    fx.play('chime', lines, this.combo);
    fx.shake(4 + lines * 3);
    if (lines >= 2) { fx.hitstop(60); fx.punch(0.035); }
    fx.pulse(0xffc83d, 0.25 + lines * 0.12);
    const GAP = 26, POP = 90, SHRINK = 150;
    const popped = new Set<number>();
    const total = order.length * GAP + POP + SHRINK;
    await fx.tween(total, (p) => {
      const t = p * total;
      order.forEach(([x, y], i) => {
        const b = this.board[y][x]!;
        const lt = t - i * GAP;
        if (lt < 0) return;
        if (!popped.has(i)) {
          popped.add(i);
          fx.play('pluck', i + this.combo * 2);
          fx.burst(x + 0.5, y + 0.5, [fx.blockColor(b.color, b.gold), 0xffffff, GOLD_HEX, b.mag ? N_COL : S_COL], 9, 0.9);
        }
        if (lt < POP) { b.flash = 1; b.scale = 1 + 0.28 * Math.sin((lt / POP) * Math.PI / 2); b.rot = 0; }
        else { const k = Math.min(1, (lt - POP) / SHRINK); b.flash = 1 - k; b.scale = 1.28 * (1 - easeOut(k)); b.rot = k * 0.8; }
      });
    });
    if (scoring !== 'none') for (const [x, y] of order) this.noteSpecial(this.board[y][x]!, x, y);
    for (const [x, y] of order) this.board[y][x] = null;
    if (scoring === 'none') return lines;
    this.runStats.lines += lines;
    const cy = (rows.length ? rows[0] : N / 2 - 0.5) + 0.5;
    const base = (scoring === 'combo' ? SCORE.line * lines * lines : SCORE.line * lines) + SCORE.gold * gold;
    this.addScore(base, { x: N / 2, y: cy, color: 0xffffff, mul: scoring === 'combo' ? Math.max(1, this.combo) : 1, label: scoring === 'combo' && this.combo > 1 ? t('g.linesCombo', { n: lines, c: this.combo }) : t('g.lines', { n: lines }) });
    this.addFever(FEVER.line * lines + FEVER.combo * Math.max(0, this.combo - 1));
    return lines;
  }

  // 특수 블록
  private noteSpecial(b: Block, x: number, y: number) {
    if (b.special) this.specialQ.push({ special: b.special, x, y });
  }

  // 부서진 특수 블록을 차례로 연다. 보물상자: 코인 + 카드 한 장. 프리즘: 판에 가장 많은 색 블록을 모두 부순다
  private async openSpecials() {
    while (this.specialQ.length) {
      const s = this.specialQ.shift()!;
      const px = s.x + 0.5, py = s.y + 0.5;
      if (s.special === 'chest') {
        const [lo, hi] = SPECIAL.chestCoins;
        const coins = lo + this.randInt(hi - lo + 1);
        this.runStats.chests++;
        this.fx.banner(t('g.chest', { n: coins }), 'combo');
        this.fx.burst(px, py, [GOLD_HEX, 0xffffff, 0xffe9a0], 40, 1.1);
        this.fx.ring(px, py, 1.6, GOLD_HEX);
        this.fx.chestOpened(coins);
        this.fx.floatText(px, py, '+' + coins, GOLD_HEX, 40);
        if (this.mode !== 'tutorial') this.addCard(this.randomCard());
        continue;
      }
      const counts = new Map<number, number>();
      for (const row of this.board) for (const b of row) if (b && !b.gold && !b.dying) counts.set(b.color, (counts.get(b.color) ?? 0) + 1);
      this.fx.ring(px, py, 3, 0xffffff);
      if (!counts.size) continue;
      const color = [...counts].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0][0];
      const cells: [number, number][] = [];
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        const b = this.board[y][x];
        if (b && !b.gold && !b.dying && b.color === color) cells.push([x, y]);
      }
      this.runStats.prisms++;
      this.fx.banner(t('g.prism', { n: cells.length }), 'overload');
      this.fx.pulse(this.fx.blockColor(color, false), 0.6);
      await this.smash(cells, SPECIAL.prismBlock * cells.length, t('g.prismLabel', { n: cells.length }));
    }
  }

  // 가득 찬 줄이 있으면 지우고(콤보·카드), 남은 자석을 모두 재회전. 지웠으면 true
  private async clearFullLines(stats: TurnStats) {
    const { rows, cols } = this.findLines();
    if (!rows.length && !cols.length) return false;
    this.combo++;
    stats.clears++;
    this.evlog.push('clear');
    const lines = await this.clearLines(rows, cols);
    this.runStats.maxCombo = Math.max(this.runStats.maxCombo, this.combo);
    if (this.combo >= 2) { this.fx.banner(t('g.combo', { n: this.combo }), 'combo'); this.fx.buzz(); }
    this.awardCards(lines);
    this.fx.statsChanged();
    await this.spin(this.allMagnets());
    return true;
  }

  // 자력 판정 → 라인 클리어 → 남은 자석 재회전 → … (연쇄)
  async cascade(stats: TurnStats = { clears: 0, attracts: 0, oob: 0, chain: 0 }) {
    for (let i = 0; i < MAX_CASCADE; i++) {
      await this.resolveMagnets(stats);
      await this.openSpecials();
      if (!(await this.clearFullLines(stats))) break;
      await this.openSpecials();
    }
    if (stats.attracts >= OVERLOAD_AT && !stats.overloaded) {
      stats.overloaded = true;
      this.runStats.overloads++;
      this.fx.banner(t('g.overload'), 'overload');
      this.fx.buzz(true);
      this.fx.hitstop(120);
      this.fx.pulse(0xffc83d, 0.9);
      this.addScore(SCORE.overload, { x: N / 2, y: N / 2, color: GOLD_HEX, label: 'MAGNETIC OVERLOAD' });
    }
  }

  private awardCards(lines: number) {
    if (this.mode === 'tutorial') return;
    let n = 0;
    if (lines >= 2) n++;
    if (this.combo === 2 || (this.combo >= 4 && this.combo % 4 === 0)) n++;
    if (!n && this.rand() < 0.3 * Math.max(0, 1 - RAMP.card * this.level())) n++;
    for (let i = 0; i < n; i++) this.addCard(this.randomCard());
  }

  // 턴 진행
  // 지금 블록을 놓을 수 있나: 턴 처리 중이 아니거나, 자석이 돌고만 있을 때(블록이 칸을 옮기지 않는 구간)
  canPlaceNow() { return !this.over && !this.timeUp && !this.selectMode && (!this.busy || this.spinning > 0) && (this.mode !== 'stage' || this.piecesLeft > 0); }

  async runBusy(fn: () => Promise<void>) {
    // 이미 턴을 처리 중이면(자석 회전 중에 놓은 블록) 그 턴이 끝난 뒤 이어서 처리한다
    if (this.busy) { this.queue.push(fn); return; }
    this.busy = true;
    this.fx.handChanged();
    try {
      await fn();
      while (this.queue.length) await this.queue.shift()!();
    } finally {
      this.busy = false;
      this.fx.statsChanged();
      this.fx.handChanged();
      if (!this.over) { if (this.timeUp) this.endGame(); else this.checkStuck(); }
      this.fx.turnEnded();
    }
  }

  // 블록은 바로 판에 올리고 착지 연출을 시작한다. 이어지는 처리(줄 지우기·회전·연쇄)는
  // 다른 턴이 진행 중이면(자석 회전 중에 놓은 경우) 그 턴이 끝난 뒤에 한다
  placePiece(slot: number, gx: number, gy: number) {
    const piece = this.tray[slot]!;
    this.tray[slot] = null;
    const placed: Block[] = [];
    for (const c of piece.cells) {
      const b = this.newBlock(piece.color, piece.gold, c.d, c.fixed, c.special);
      this.board[gy + c.y][gx + c.x] = b;
      placed.push(b);
      b.oy = -0.6;
    }
    this.fx.play('drop');
    const lv = this.level();
    this.runStats.turns++;
    if (this.level() > lv) { this.fx.banner(t('g.levelUp', { n: this.level() + 1 }), 'red'); this.fx.buzz(); }
    if (this.mode === 'daily' || this.mode === 'stage') this.piecesLeft--;
    this.addScore(SCORE.cell * piece.cells.length, { x: gx + piece.w / 2, y: gy, color: 0xcfd6ff, tally: false });
    const landed = this.landPiece(placed, gx, gy, piece);
    return this.runBusy(async () => {
      await landed;
      const had = !this.boardEmpty();
      // 앞 턴의 폭발 등으로 이미 사라진 블록은 빼고 돌린다
      const alive = new Set(this.board.flat());
      const placedMagnets = placed.filter((b) => b.mag && alive.has(b));
      const stats: TurnStats = { clears: 0, attracts: 0, oob: 0, chain: 0 };
      // 놓아서 줄이 완성되면 자석이 돌기 전에 줄부터 지운다 (지운 뒤에는 남은 자석이 모두 회전)
      if (!(await this.clearFullLines(stats))) await this.spin(placedMagnets);
      await this.cascade(stats);
      if (had) this.checkAllClear();
      if (stats.clears === 0) this.combo = 0;
      if (this.multTurns > 0 && --this.multTurns === 0) { this.mult = 1; this.fx.banner(t('g.x2End'), 'info'); }
      if (this.tray.every((p) => !p)) this.refillTray();
    });
  }

  // 착지 연출: 칸마다 살짝 시차를 두고 떨어진 뒤 납작해졌다가 튕겨 오른다 (스쿼시·스트레치)
  private async landPiece(blocks: Block[], gx: number, gy: number, piece: Piece) {
    const LAG = 22, FALL = 90, SQUASH = 170;
    const total = blocks.length * LAG + FALL + SQUASH;
    let landed = false;
    await this.fx.tween(total, (p) => {
      const t = p * total;
      blocks.forEach((b, i) => {
        const lt = t - i * LAG;
        if (lt <= 0) { b.oy = -0.6; b.sx = 0.9; b.sy = 1.12; return; }
        if (lt < FALL) { const k = lt / FALL; b.oy = -0.6 * (1 - k * k); b.sx = 0.92; b.sy = 1.1; return; }
        if (!landed) {
          landed = true;
          this.fx.play('land');
          this.fx.shake(1.5);
          const col = this.fx.blockColor(piece.color, piece.gold);
          for (const c of piece.cells) this.fx.burst(gx + c.x + 0.5, gy + c.y + 0.9, [0xffffff, col], 3, 0.35);
        }
        const k = Math.min(1, (lt - FALL) / SQUASH), w = Math.sin(k * Math.PI) * (1 - k * 0.5);
        b.oy = 0; b.sx = 1 + 0.16 * w; b.sy = 1 - 0.2 * w;
      });
    });
    for (const b of blocks) { b.oy = 0; b.sx = 1; b.sy = 1; }
  }

  // 놓을 자리가 없을 때: 카드가 있으면 안내, 없으면 게임 오버. 데일리는 블록을 다 쓰면 끝
  checkStuck() {
    if (this.mode === 'tutorial') return;
    if (this.mode === 'daily' && this.piecesLeft <= 0) { this.endGame(); return; }
    // 스테이지: 목표를 채우면 바로 성공, 블록을 다 쓰면 실패
    if (this.mode === 'stage') {
      if (this.stageGoalMet()) { this.stageWon = true; this.endGame(); return; }
      if (this.piecesLeft <= 0) { this.endGame(); return; }
    }
    const left = this.tray.filter(Boolean) as Piece[];
    if (!left.length || left.some((p) => this.canPlaceAnywhere(p))) return;
    if (this.hand.length) { this.fx.banner(t('g.stuck'), 'info'); return; }
    if (this.mode === 'time') { this.unjam(); return; }
    this.endGame();
  }

  boardEmpty() { return this.board.every((r) => r.every((b) => !b)); }

  // 올 클리어: 블록이 있던 판을 이번 턴에 모두 비우면 보너스 (이어하기·타임어택 막힘 정리는 제외: 그 턴에서는 부르지 않는다)
  private checkAllClear() {
    if (this.mode === 'tutorial' || this.over || !this.boardEmpty()) return;
    this.runStats.allClears++;
    this.fx.allClear();
    this.fx.banner(t('g.allClear'), 'overload');
    this.addScore(SCORE.allClear, { x: N / 2, y: N / 2 + 1.4, color: GOLD_HEX, label: t('g.allClearLabel') }); // 숫자는 배너 아래에
  }

  // 가장 꽉 찬 가로 2줄 + 세로 2줄
  private fullestLines() {
    const count = (cells: (Block | null)[]) => cells.filter(Boolean).length;
    const rows = [...Array(N).keys()].sort((a, b) => count(this.board[b]) - count(this.board[a])).slice(0, 2);
    const cols = [...Array(N).keys()].sort((a, b) => count(this.board.map((r) => r[b])) - count(this.board.map((r) => r[a]))).slice(0, 2);
    return { rows, cols };
  }

  // 타임어택에서 막히면 판을 끝내지 않고, 시간을 깎는 대신 가장 꽉 찬 줄을 비우고 트레이를 새로 준다
  private unjam() {
    this.timeLeft = Math.max(1, this.timeLeft - TIME_ATTACK.jamMs);
    return this.runBusy(async () => {
      this.fx.banner(t('g.jam', { n: TIME_ATTACK.jamMs / 1000 }), 'red');
      this.fx.play('boom');
      this.fx.shake(10);
      const { rows, cols } = this.fullestLines();
      await this.clearLines(rows, cols, { scoring: 'none' });
      this.refillTray();
      await this.cascade();
    });
  }

  endGame() {
    this.over = true;
    if (!this.stageWon) this.fx.play('over');
    this.fx.handChanged();
    this.fx.pulse(this.stageWon ? GOLD_HEX : 0xff3d55, 0.7);
    this.fx.gameOver();
  }

  // 이어하기(광고 시청·코인): 가장 꽉 찬 가로 2줄 + 세로 2줄을 비우고 트레이를 새로 받는다
  revive() {
    if (!this.over || this.revived) return Promise.resolve();
    this.revived = true;
    this.over = false;
    const { rows, cols } = this.fullestLines();
    if (this.mode === 'daily') this.piecesLeft += 6;
    return this.runBusy(async () => {
      this.fx.banner(t('g.revive'), 'overload');
      this.fx.play('boom');
      this.fx.shake(10);
      await this.clearLines(rows, cols, { scoring: 'none' });
      this.refillTray();
      await this.cascade();
    });
  }

  // 파워 카드 13종
  useCard(i: number) {
    if (this.busy || this.over || this.timeUp || this.selectMode) return;
    const type = this.hand[i];
    if (!type) return;
    this.fx.play('card');
    const pick = CARD_INFO[type].pick;
    if (pick) { this.selectMode = { cardIndex: i, type, kind: pick, axis: 'row', lines: [] }; this.fx.handChanged(); return; }
    this.cardTurn(i, () => this.cardEffect(type));
  }

  // 카드 한 장을 쓰는 턴: 손에서 빼고, 레벨만큼 점수를 올려 효과를 내고, 운이 좋으면 카드가 다시 손으로
  private cardTurn(i: number, effect: () => Promise<void>) {
    const type = this.hand[i];
    const lv = this.cardLevel(type);
    const keep = this.keepRoll() < keepChance(type, lv);
    this.consumeCard(i);
    this.runBusy(async () => {
      const had = !this.boardEmpty();
      this.boost = 1 + CARD_PTS_PER_LV * (lv - 1);
      try { await effect(); } finally { this.boost = 1; }
      if (had) this.checkAllClear();
      if (keep && !this.over) { this.fx.banner(t('g.cardKept'), 'info'); this.addCard(type); }
    });
  }
  bombLines() { return BOMB_LINES[perkTier(this.cardLevel('bomb'))]; }

  cancelSelect() { this.selectMode = null; this.fx.handChanged(); }

  private consumeCard(i: number) {
    this.runStats.cards++;
    this.fx.cardUsed(this.hand[i]);
    this.fx.flyCard(i);
    this.hand.splice(i, 1);
    this.fx.handChanged();
  }

  private async cardEffect(type: CardType) {
    const fx = this.fx;
    switch (type) {
      case 'joker': return this.joker();
      case 'magnet': return this.magnetizer();
      case 'storm': return this.storm();
      case 'gravity': {
        fx.banner(t('g.gravity'), 'combo');
        fx.play('push');
        const moved: [Block, number][] = [];
        for (let x = 0; x < N; x++) {
          let ty = N - 1;
          for (let y = N - 1; y >= 0; y--) {
            const b = this.board[y][x];
            if (!b) continue;
            if (y !== ty) { this.board[ty][x] = b; this.board[y][x] = null; moved.push([b, y - ty]); }
            ty--;
          }
        }
        await fx.tween(280, (p) => { for (const [b, d] of moved) b.oy = d * (1 - p * p); });
        for (const [b] of moved) b.oy = 0;
        if (moved.length) fx.shake(5);
        await this.cascade();
        return;
      }
      case 'reroll':
        fx.banner(t('g.reroll'), 'combo');
        this.refillTray();
        return;
      case 'rotate':
        fx.banner(t('g.rotate'), 'combo');
        this.tray = this.tray.map((p) => (p ? this.rotatePiece(p) : null));
        return;
      case 'demag':
        fx.banner(t('g.demag'), 'combo');
        fx.play('snap');
        for (const row of this.board) for (const b of row) if (b) { b.mag = null; b.fixed = null; b.flash = 1; }
        await fx.tween(250, (p) => { for (const row of this.board) for (const b of row) if (b) b.flash = 1 - p; });
        return;
      default:
        return;
    }
  }

  private async joker() {
    const buff = this.randInt(4);
    await this.jokerBuff(buff);
    // Lv10: 버프 하나 더 (다른 것으로)
    if (perkTier(this.cardLevel('joker')) >= 3 && !this.over) await this.jokerBuff((buff + 1 + Math.floor(Math.random() * 3)) % 4);
  }

  private async jokerBuff(buff: number) {
    const fx = this.fx;
    const tier = perkTier(this.cardLevel('joker'));
    if (buff === 0) {
      fx.banner(t('g.jokerMag'), 'combo');
      const conv: Block[] = [];
      for (const row of this.board) for (const b of row) if (b && !b.mag && !b.gold && !b.fixed && !b.special) { b.mag = { d: 0, angle: 0 }; conv.push(b); }
      await this.spin(conv);
      await this.cascade();
    } else if (buff === 1) {
      fx.banner(t('g.jokerBoom'), 'combo');
      await this.explode(1 + this.randInt(N - 2), 1 + this.randInt(N - 2), 'JOKER BOMB');
      await this.cascade();
    } else if (buff === 2) {
      fx.banner(t('g.jokerGold'), 'combo');
      this.tray = [this.makePiece('dot0', { gold: true }), this.makePiece('dot0', { gold: true }), this.makePiece('dot0', { gold: true })];
    } else {
      // Lv4: 2배가 더 오래, Lv7: 3배
      fx.banner(t(tier >= 2 ? 'g.jokerX3' : 'g.jokerX2', { n: JOKER_TURNS[tier] }), 'overload');
      this.mult = tier >= 2 ? 3 : 2;
      this.multTurns = JOKER_TURNS[tier];
    }
  }

  // 자기 폭풍: 판의 바늘 자석을 모두 돌리고 바로 자력 판정 (줄을 지운 뒤처럼).
  // 바늘 자석이 하나도 없으면 일반 블록 몇 개를 먼저 바늘 자석으로 바꾼다
  private async storm() {
    const fx = this.fx;
    this.evlog.push('storm');
    fx.banner(t('g.storm'), 'overload');
    fx.play('whoosh');
    fx.pulse(0x5b8fe0, 0.5);
    fx.shake(5);
    let mags = this.allMagnets().filter((b) => !b.dying);
    if (!mags.length) {
      const plain: [number, number, Block][] = [];
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        const b = this.board[y][x];
        if (b && !b.mag && !b.gold && !b.fixed && !b.special && !b.dying) plain.push([x, y, b]);
      }
      for (let k = 0; k < STORM_MAKE && plain.length; k++) {
        const [x, y, b] = plain.splice(this.randInt(plain.length), 1)[0];
        b.mag = { d: 0, angle: 0 };
        b.flash = 1;
        mags.push(b);
        fx.ring(x + 0.5, y + 0.5, 1.2, 0x5b8fe0);
        fx.burst(x + 0.5, y + 0.5, [0x5b8fe0, 0xef5a68, 0xffffff], 16, 0.8);
      }
      if (mags.length) fx.play('snap');
    }
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const b = this.board[y][x];
      if (b && b.mag && mags.includes(b)) fx.burst(x + 0.5, y + 0.5, [0x9fc3ff, 0xffffff], 6, 0.6);
    }
    await this.spin(mags);
    for (const b of mags) b.flash = 0;
    await this.cascade();
  }

  // 소용돌이: 고른 칸 둘레 5x5 의 블록이 모두 가운데 쪽으로 한 칸씩 끌려온다 (가까운 블록부터, 빈 칸으로만)
  private async vortex(cx: number, cy: number) {
    const fx = this.fx;
    this.evlog.push('vortex');
    fx.banner(t('g.vortex'), 'overload');
    fx.play('whoosh');
    fx.pulse(0x26a345, 0.45);
    fx.ring(cx + 0.5, cy + 0.5, VORTEX_R + 0.8, 0x7dffb0);
    fx.ring(cx + 0.5, cy + 0.5, 1.1, 0xffffff);
    const area: [number, number][] = [];
    for (let y = cy - VORTEX_R; y <= cy + VORTEX_R; y++) for (let x = cx - VORTEX_R; x <= cx + VORTEX_R; x++) if (inb(x, y) && (x !== cx || y !== cy)) area.push([x, y]);
    const dist = ([x, y]: [number, number]) => Math.max(Math.abs(x - cx), Math.abs(y - cy)) * 10 + Math.abs(x - cx) + Math.abs(y - cy);
    area.sort((a, b) => dist(a) - dist(b));
    const moved: [Block, number, number][] = [];
    for (const [x, y] of area) {
      const b = this.board[y][x];
      if (!b || b.dying) continue;
      const nx = x + Math.sign(cx - x), ny = y + Math.sign(cy - y);
      if (this.board[ny][nx]) continue;
      this.board[ny][nx] = b; this.board[y][x] = null;
      moved.push([b, x - nx, y - ny]);
    }
    await fx.tween(320, (p) => {
      const e = easeOut(p);
      for (const [b, dx, dy] of moved) { b.ox = dx * (1 - e); b.oy = dy * (1 - e); b.rot = Math.sin(p * Math.PI) * 0.7; }
    });
    for (const [b] of moved) { b.ox = b.oy = 0; b.rot = 0; }
    if (moved.length) { fx.play('land'); fx.shake(5); fx.burst(cx + 0.5, cy + 0.5, [0x7dffb0, 0xffffff, 0x26a345], 30, 1); }
    await this.cascade();
  }

  // 레이저: 고른 칸을 지나는 대각선 두 줄을 모두 부순다 (십자 폭탄의 X 자 판)
  laserCells(x: number, y: number): [number, number][] {
    const out: [number, number][] = [];
    for (let k = -N; k <= N; k++) for (const [xx, yy] of [[x + k, y + k], [x + k, y - k]] as [number, number][]) {
      if (!inb(xx, yy) || !this.board[yy][xx] || this.board[yy][xx]!.dying) continue;
      if (!out.some(([a, b]) => a === xx && b === yy)) out.push([xx, yy]);
    }
    return out.sort((a, b) => Math.abs(a[0] - x) - Math.abs(b[0] - x));
  }

  private async laser(x: number, y: number) {
    const fx = this.fx;
    this.evlog.push('laser');
    fx.banner(t('card.laser') + '!', 'overload');
    fx.play('boom');
    fx.buzz(true);
    fx.flash(0.4);
    fx.shake(8);
    // 빛줄기: 가운데에서 네 방향 대각선으로 불꽃이 뻗어 나간다
    let reach = -1;
    await fx.tween(200, (p) => {
      const r = Math.floor(p * N);
      for (; reach < r; reach++) {
        const k = reach + 1;
        for (const [sx, sy] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
          const xx = x + sx * k, yy = y + sy * k;
          if (inb(xx, yy)) fx.burst(xx + 0.5, yy + 0.5, [0xff4d5e, 0xffffff, 0xffb020], k ? 5 : 14, 0.5);
        }
      }
    });
    const cells = this.laserCells(x, y);
    if (cells.length) await this.smash(cells, LASER_BLOCK * cells.length, t('g.laser', { n: cells.length }));
  }

  // 자력 전환: 모든 회전 자석·고정 극의 N/S를 뒤집고 보드 전체를 다시 판정 (룰렛 재회전 포함)
  private async magnetizer() {
    const mags = this.allMagnets();
    this.fx.banner(t('g.flip'), 'combo');
    this.fx.play('snap');
    for (const row of this.board) for (const b of row) if (b && b.fixed) b.fixed = b.fixed === 'N' ? 'S' : 'N';
    const from = mags.map((b) => b.mag!.angle);
    await this.fx.tween(220, (p) => mags.forEach((b, k) => { b.mag!.angle = from[k] + Math.PI * easeOut(p); }));
    for (const b of mags) { b.mag!.d = (b.mag!.d + 4) % 8; b.mag!.angle = b.mag!.d * Math.PI / 4; }
    await this.spin(mags);
    await this.cascade();
  }

  // 블록 몇 개를 부수는 연출 (망치·컬러 폭탄)
  private async smash(cells: [number, number][], pts: number, label: string) {
    const blocks = cells.map(([x, y]) => [x, y, this.board[y][x]!] as const);
    for (const [x, y, b] of blocks) { b.dying = true; this.noteSpecial(b, x, y); }
    this.fx.play('shatter');
    this.fx.shake(6);
    for (const [x, y, b] of blocks) this.fx.burst(x + 0.5, y + 0.5, [this.fx.blockColor(b.color, b.gold), 0xffffff, GOLD_HEX], 14);
    await this.fx.tween(240, (p) => { for (const [, , b] of blocks) { b.flash = 1 - p; b.scale = 1 - easeOut(p); } });
    for (const [x, y, b] of blocks) if (this.board[y][x] === b) this.board[y][x] = null;
    const [x0, y0] = cells[0];
    this.addScore(pts, { x: x0 + 0.5, y: y0, color: 0xffffff, label });
  }

  // 망치가 부수는 칸 (레벨에 따라 넓어진다). 고른 칸이 맨 앞
  hammerCells(x: number, y: number): [number, number][] {
    const shape = HAMMER_SHAPE[perkTier(this.cardLevel('hammer'))];
    const out: [number, number][] = [[x, y]];
    const r = shape === 'diamond' ? 2 : shape === 'one' ? 0 : 1;
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (!dx && !dy) continue;
      const d = Math.abs(dx) + Math.abs(dy);
      if (shape === 'plus' && d > 1) continue;
      if (shape === 'diamond' && d > 2) continue;
      const xx = x + dx, yy = y + dy;
      if (inb(xx, yy) && this.board[yy][xx]) out.push([xx, yy]);
    }
    return out;
  }

  // 칸·줄을 고르는 카드: 보드 정리 폭탄(줄 2개), 십자 폭탄·망치·컬러 폭탄·소용돌이·레이저(칸 1개)
  setSelectAxis(axis: 'row' | 'col') { if (this.selectMode) { this.selectMode.axis = axis; this.fx.handChanged(); } }

  selectAt(x: number, y: number) {
    const s = this.selectMode;
    if (!s || this.busy || !inb(x, y)) return;
    if (s.kind === 'lines') this.selectLineAt(s, x, y); else this.selectCellAt(s, x, y);
  }

  private selectLineAt(s: SelectMode, x: number, y: number) {
    const idx = s.axis === 'row' ? y : x;
    const k = s.lines.findIndex((l) => l.axis === s.axis && l.idx === idx);
    if (k >= 0) s.lines.splice(k, 1); else s.lines.push({ axis: s.axis, idx });
    this.fx.play('tick');
    this.fx.handChanged();
    if (s.lines.length < this.bombLines()) return;
    const { cardIndex, lines } = s;
    this.selectMode = null;
    this.cardTurn(cardIndex, async () => {
      this.fx.banner(t('g.bombAll'), 'overload');
      this.fx.play('boom');
      this.fx.buzz(true);
      this.fx.shake(10);
      await this.clearLines(lines.filter((l) => l.axis === 'row').map((l) => l.idx), lines.filter((l) => l.axis === 'col').map((l) => l.idx), { scoring: 'flat' });
      await this.spin(this.allMagnets());
      await this.cascade();
    });
  }

  private selectCellAt(s: SelectMode, x: number, y: number) {
    const { cardIndex, type } = s;
    const target = this.board[y][x];
    if ((type === 'hammer' || type === 'color') && !target) { this.fx.banner(t('g.empty'), 'info'); return; }
    this.selectMode = null;
    this.cardTurn(cardIndex, async () => {
      if (type === 'cross') {
        this.fx.banner(t('card.cross') + '!', 'overload');
        this.fx.play('boom');
        this.fx.buzz(true);
        this.fx.shake(10);
        await this.clearLines([y], [x], { scoring: 'flat' });
        await this.spin(this.allMagnets());
      } else if (type === 'vortex') {
        await this.vortex(x, y);
        return;
      } else if (type === 'laser') {
        await this.laser(x, y);
      } else if (type === 'hammer') {
        this.fx.banner(t('g.hammerHit'), 'combo');
        const cells = this.hammerCells(x, y);
        await this.smash(cells, SCORE.hammer * cells.length, t('g.hammer'));
      } else {
        const same: [number, number][] = [];
        for (let yy = 0; yy < N; yy++) for (let xx = 0; xx < N; xx++) {
          const b = this.board[yy][xx];
          if (b && target && b.color === target.color && b.gold === target.gold) same.push([xx, yy]);
        }
        this.fx.banner(t('g.colorBomb', { n: same.length }), 'overload');
        await this.smash(same, SCORE.colorBlock * same.length, t('g.colorLabel', { n: same.length }));
      }
      await this.cascade();
    });
  }
}
