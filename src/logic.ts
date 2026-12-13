// 마그넷 블라스트 규칙 + 턴 진행 (렌더링과 분리).
// 연출은 Fx 인터페이스로 요청만 하고, 화면 쪽(GameScene)이 그린다. 좌표는 모두 '칸' 단위.
import {
  N, DIRS, COLOR_COUNT, MAG, FIXED_SHARE, FIXED_SHARE_PLAY, SCORE, CHAIN_STEP, HAND_MAX, MAX_CASCADE, MAX_PASSES, OVERLOAD_AT, DAILY_PIECES,
  CARD_INFO, CARD_TYPES, CARD_PROGRESSION, CARD_RARITY, cardDropChance, cardRarityWeights, CARD_BAG, SHAPES, SHAPE_LIST, RANKED_SHAPES, SHAPE_LIST_V1, DEAL, CLUTCH, RAMP, LATE, CARD_PTS_PER_LV, BOMB_LINES, HAMMER_SHAPE, JOKER_TURNS, JOKER_CLEAR_CHANCE, perkTier, keepChance, type CardType, type JokerOutcome,
  FEVER, SPECIAL, TIME_ATTACK, STORM_MAKE, VORTEX_R, LASER_BLOCK, HAZARD, ZEN, SITUATIONAL, FREEZE, THAW_PTS, COMPASS, FISSION, MAGNETIZE_R,
} from './data';
import { mulberry32, nextMulberry32 } from './rng';
import { t } from './i18n';
import { goalValue, type StageDef, type BossAct } from './stages';
import type { WeeklyRule } from './weekly';

export type Pole = 'N' | 'S';
export interface Mag { d: number; angle: number }
export type Special = 'chest' | 'prism' | 'paint' | 'bolt';
export interface Block {
  id: number; color: number; gold: boolean; fixed: Pole | null; mag: Mag | null; special: Special | null;
  ice: number; stone: boolean; chain: boolean; fuse: number; // 얼음 겹 수, 돌, 사슬, 시한폭탄 남은 턴
  strong?: boolean; // 전자석 카드로 만든 강한 고정 극
  ox: number; oy: number; scale: number; flash: number; sx: number; sy: number; rot: number; dying?: boolean;
}
export interface PieceCell { x: number; y: number; d: number | null; fixed: Pole | null; special: Special | null; ice?: boolean }
export interface Piece { key: string; w: number; h: number; gold: boolean; color: number; cells: PieceCell[]; spin?: boolean } // spin: 회전 카드로 돌릴 수 있게 된 블록
export type Mode = 'normal' | 'daily' | 'tutorial' | 'time' | 'stage' | 'zen' | 'weekly';
export interface RunStats {
  lines: number; bombs: number; shatter: number; maxCombo: number; maxChain: number; cards: number; overloads: number; turns: number;
  fevers: number; chests: number; prisms: number; allClears: number;
  ice: number; stones: number; defused: number; paints: number; bolts: number; marks: number; colorHits: number; bestHit: number;
}
export const HOLD = 3; // placePiece 의 slot 으로 넘기면 보관 칸의 블록
export interface Move { slot: number; gx: number; gy: number }
export type BoardCell = [number, number];
export interface PushPreview { cells: BoardCell[]; dx: number; dy: number; oob: boolean; pole: Pole }
interface CardMove { from: BoardCell; to: BoardCell }
export interface CardPreview {
  cells: BoardCell[];
  valid: boolean;
  anchor?: BoardCell;
  moves?: CardMove[];
  bombs?: BoardCell[];
  slots?: number[];
  timer?: boolean;
}
export interface SelectMode { cardIndex: number; type: CardType; kind: 'lines' | 'cell' | 'piece'; axis: 'row' | 'col'; lines: { axis: 'row' | 'col'; idx: number }[] }
interface TurnStats { clears: number; attracts: number; oob: number; chain: number; overloaded?: boolean }

export type SoundName = 'pick' | 'drop' | 'back' | 'tick' | 'snap' | 'boom' | 'push' | 'shatter' | 'chime' | 'card' | 'pluck' | 'land' | 'whoosh' | 'laugh' | 'over';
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
  showCard?(type: CardType, preview: CardPreview, applied: boolean): void;
  cardOutcome?(label: string): void;
  jokerClear?(): void;
  turnEnded(): void;
  gameOver(): void;
  cardUsed(type: CardType): void; // 카드를 쓸 때마다 (경험치)
  feverChanged(on: boolean): void; // 피버 타임 시작·끝
  chestOpened(coins: number): void; // 보물상자를 열어 코인을 얻음 (저장은 화면 쪽)
  allClear(): void; // 판을 모두 비움 (화면 전체 연출)
  bossActed?(act: BossAct): void;
}

export const GOLD_HEX = 0xffc83d;
const N_COL = 0xef5a68, S_COL = 0x5b8fe0;
const ICE_BITS = [0xbfe8ff, 0xffffff, 0x7cc7f2], STONE_BITS = [0x8a8378, 0xc9c1b3, 0x4a463f];
const easeOut = (p: number) => 1 - Math.pow(1 - p, 3);
const inb = (x: number, y: number) => x >= 0 && y >= 0 && x < N && y < N;

export function hammerArea(x: number, y: number, level: number): BoardCell[] {
  const shape = HAMMER_SHAPE[perkTier(level)];
  const cells: BoardCell[] = [[x, y]];
  const add = (xx: number, yy: number) => { if ((xx !== x || yy !== y) && inb(xx, yy)) cells.push([xx, yy]); };
  if (shape === 'sq2' || shape === 'sq4') {
    const size = shape === 'sq2' ? 2 : 4, back = shape === 'sq2' ? 0 : 1;
    const x0 = Math.min(Math.max(0, x - back), N - size), y0 = Math.min(Math.max(0, y - back), N - size);
    for (let yy = y0; yy < y0 + size; yy++) for (let xx = x0; xx < x0 + size; xx++) add(xx, yy);
  } else {
    const radius = shape === 'square' ? 1 : 2;
    for (let dy = -radius; dy <= radius; dy++) for (let dx = -radius; dx <= radius; dx++) {
      if (shape === 'square' || Math.abs(dx) + Math.abs(dy) <= radius) add(x + dx, y + dy);
    }
  }
  return cells;
}

function selectedLine(axis: 'row' | 'col', idx: number): BoardCell[] {
  return Array.from({ length: N }, (_, i) => axis === 'row' ? [i, idx] : [idx, i]);
}

function laserArea(x: number, y: number): BoardCell[] {
  const out: BoardCell[] = [];
  for (let k = -N; k <= N; k++) for (const [xx, yy] of [[x + k, y + k], [x + k, y - k]] as BoardCell[]) {
    if (inb(xx, yy) && !out.some(([a, b]) => a === xx && b === yy)) out.push([xx, yy]);
  }
  return out.sort((a, b) => Math.abs(a[0] - x) - Math.abs(b[0] - x));
}

type PoleCell = { fixed: Pole | null; strong?: boolean; dying?: boolean } | null;
// 나침반 (1.8.5): (x, y) 의 바늘이 가리킬 방향. COMPASS.reach 칸(대각선 포함) 안의 가장 가까운 고정 극(N/S)을 따른다.
// N 끝은 S 를 향하고 N 에서는 반대쪽을 본다. 거리가 같으면 힘을 더하고, 상쇄되거나 가까운 극이 없으면 cur(무작위로 멈춘 방향) 그대로.
// 다른 바늘은 이 바늘을 돌리지 않는다: 바늘끼리는 멈춘 방향의 끝이 서로 맞닿을 때만 끌거나(폭탄) 민다.
// 전자석(strong)이 COMPASS.strongReach 칸 안에 있으면 그쪽만 본다. src = 따라간 극(여럿이면 첫째), pole = 그 극
export function compassDir(board: PoleCell[][], x: number, y: number, cur: number): { d: number; src: BoardCell | null; pole: Pole | null } {
  let best = Infinity, strongNear = false;
  const near: [number, number, Pole][] = [];
  for (let yy = 0; yy < N; yy++) for (let xx = 0; xx < N; xx++) {
    const b = board[yy][xx];
    if (!b || b.dying || (xx === x && yy === y)) continue;
    const pole = b.fixed;
    if (!pole) continue;
    const cheb = Math.max(Math.abs(xx - x), Math.abs(yy - y));
    const strong = !!b.strong && !!b.fixed && cheb <= COMPASS.strongReach;
    if (strongNear && !strong) continue;
    if (!strong && cheb > COMPASS.reach) continue;
    const dist = (xx - x) ** 2 + (yy - y) ** 2;
    if (strong && !strongNear) { strongNear = true; best = Infinity; near.length = 0; }
    if (dist < best) { best = dist; near.length = 0; }
    if (dist === best) near.push([xx, yy, pole]);
  }
  if (!near.length) return { d: cur, src: null, pole: null };
  let vx = 0, vy = 0;
  for (const [xx, yy, pole] of near) {
    const len = Math.sqrt(best), k = pole === 'S' ? 1 : -1;
    vx += k * (xx - x) / len; vy += k * (yy - y) / len;
  }
  const src: BoardCell = [near[0][0], near[0][1]];
  if (Math.hypot(vx, vy) < 1e-6) return { d: cur, src, pole: near[0][2] };
  const d = ((Math.round(Math.atan2(vx, -vy) / (Math.PI / 4)) % 8) + 8) % 8;
  return { d, src, pole: near[0][2] };
}

function vortexArea(cx: number, cy: number, radius = VORTEX_R): BoardCell[] {
  const area: BoardCell[] = [];
  for (let y = cy - radius; y <= cy + radius; y++) for (let x = cx - radius; x <= cx + radius; x++) {
    if (inb(x, y) && (x !== cx || y !== cy)) area.push([x, y]);
  }
  const dist = ([x, y]: BoardCell) => Math.max(Math.abs(x - cx), Math.abs(y - cy)) * 10 + Math.abs(x - cx) + Math.abs(y - cy);
  return area.sort((a, b) => dist(a) - dist(b));
}

// 앞에서부터 비교해 처음 다른 값이 더 크면 a 가 낫다
function lexBetter(a: number[], b: number[]) {
  const i = a.findIndex((v, k) => v !== b[k]);
  return i >= 0 && a[i] > b[i];
}

export class MagnetGame {
  board: (Block | null)[][] = [];
  tray: (Piece | null)[] = [];
  hand: CardType[] = [];
  private cardBag: (CardType | null)[] = [];
  private reliefDrought = 0;
  private rewardState = 0;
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
  hold: Piece | null = null;
  marks: boolean[][] = [];
  marksTotal = 0;
  rule: WeeklyRule | null = null; // 주간 도전 규칙
  bossIn = 0; // 보스가 다음에 움직이기까지 남은 턴
  private bossStep = 0;
  fuseBlown = false; // 스테이지에서 시한폭탄이 터짐 (실패)
  undoLeft = 0;
  dry = 0; // 줄을 못 지우고 이어진 턴 수 (역전 도움)
  private snap: Snapshot | null = null;
  private uid = 0;
  private spinning = 0; // 지금 돌고 있는 자석 룰렛 수
  spinTo: number | null = null; // 튜토리얼: 다음 룰렛에서 바늘이 멈출 방향을 정해 둔다
  private queue: (() => Promise<void>)[] = []; // 진행 중인 턴 뒤에 이어서 처리할 턴
  private specialQ: { special: Special; x: number; y: number; color: number }[] = []; // 부서진 특수 블록 (연쇄 중간에 차례로 연다)
  private rngState = Date.now() >>> 0;
  // 카드 레벨 (화면 쪽이 저장 데이터로 채운다). 레벨 효과의 확률은 Math.random 을 쓴다:
  // 판 난수를 쓰면 레벨에 따라 일일 도전의 블록 순서가 달라지기 때문
  cardLevel: (type: CardType) => number = () => 1;
  keepRoll: () => number = Math.random; // 카드가 남을지 굴리는 난수 (테스트에서 바꿔 끼움)
  private boost = 1; // 카드 턴 동안 그 카드 레벨만큼 점수 배율

  constructor(private fx: Fx) {}

  static emptyStats(): RunStats {
    return { lines: 0, bombs: 0, shatter: 0, maxCombo: 0, maxChain: 0, cards: 0, overloads: 0, turns: 0, fevers: 0, chests: 0, prisms: 0, allClears: 0,
      ice: 0, stones: 0, defused: 0, paints: 0, bolts: 0, marks: 0, colorHits: 0, bestHit: 0 };
  }

  seed(n: number) {
    this.rngState = n >>> 0;
    this.rewardState = n ^ 0x6a09e667;
  }
  private rewardRoll() {
    const draw = mulberry32(this.rewardState)();
    this.rewardState = (this.rewardState + 0x6d2b79f5) >>> 0;
    return draw;
  }
  private rand() {
    const [next, v] = nextMulberry32(this.rngState);
    this.rngState = next;
    return v;
  }
  private randInt(n: number) { return Math.floor(this.rand() * n); }
  private pickWeighted<T extends { weight: number }>(list: T[], roll = this.rand()): T {
    let r = roll * list.reduce((s, it) => s + it.weight, 0);
    for (const it of list) { if ((r -= it.weight) < 0) return it; }
    return list[list.length - 1];
  }

  newGame(mode: Mode, best: number, seed?: number, stage?: StageDef | null, rule: WeeklyRule | null = null) {
    this.mode = mode;
    this.stage = mode === 'stage' ? stage ?? null : null;
    this.stageWon = false;
    this.board = Array.from({ length: N }, () => Array(N).fill(null));
    this.hand = [];
    this.cardBag = [];
    this.reliefDrought = CARD_BAG.length - 1;
    this.score = 0; this.combo = 0; this.mult = 1; this.multTurns = 0;
    this.busy = false; this.over = false; this.selectMode = null; this.uid = 0; this.revived = false;
    this.spinning = 0; this.spinTo = null; this.queue = []; this.specialQ = [];
    this.fever = 0; this.feverMs = 0; this.frozenMs = 0;
    this.timeLeft = mode === 'time' ? TIME_ATTACK.ms : 0; this.timeUp = false;
    this.best = best;
    this.piecesLeft = mode === 'daily' ? DAILY_PIECES : Infinity;
    this.runStats = MagnetGame.emptyStats();
    this.evlog.length = 0;
    this.seed(seed ?? Date.now());
    this.rule = mode === 'weekly' ? rule : null;
    if (this.rule?.pieces) this.piecesLeft = this.rule.pieces;
    this.hold = null;
    this.marks = Array.from({ length: N }, () => Array(N).fill(false));
    this.marksTotal = 0;
    this.bossIn = 0; this.bossStep = 0; this.fuseBlown = false;
    this.undoLeft = mode === 'stage' || mode === 'zen' || mode === 'weekly' ? 1 : 0;
    this.dry = 0;
    this.snap = null;
    if (this.stage) {
      this.piecesLeft = this.stage.pieces;
      if (this.stage.board) this.loadRows(this.stage.board, this.stage.layer);
      this.hand = [...(this.stage.cards ?? [])];
      if (this.stage.boss) this.bossIn = this.stage.boss.every;
    }
    // 일반 모드 첫 손은 자석 없는 블록 3개 (모양은 판마다 무작위. 빈 판이라 셋 다 놓을 수 있다)
    if (mode === 'normal') this.tray = [0, 1, 2].map(() => this.makePiece(undefined, { magnets: false }));
    else this.refillTray();
  }

  // 스테이지 처음 판 (stages.ts 의 글자 형식)
  loadRows(rows: string[], layer?: string[]) {
    const make = (ch: string): Block | null => {
      if (ch === '.') return null;
      if (ch === 'G') return this.newBlock(-1, true, null);
      if (ch === 'C' || ch === 'P') return this.newBlock(1, false, null, null, ch === 'C' ? 'chest' : 'prism');
      if (ch === 'W' || ch === 'Z') return this.newBlock(ch === 'W' ? 5 : 3, false, null, null, ch === 'W' ? 'paint' : 'bolt');
      if (ch === 'X') return this.stoneBlock();
      if (ch === '#') return this.newBlock(0, false, null);
      if (ch === 'B') return this.newBlock(4, false, null);
      if (ch === 'n' || ch === 's') return this.newBlock(2, false, null, ch.toUpperCase() as Pole);
      if (ch >= '0' && ch <= '7') return this.newBlock(4, false, Number(ch));
      return this.newBlock((ch.charCodeAt(0) - 97) % COLOR_COUNT, false, null);
    };
    this.board = Array.from({ length: N }, (_, y) => Array.from({ length: N }, (_, x) => make(rows[y]?.[x] ?? '.')));
    this.marks = Array.from({ length: N }, () => Array(N).fill(false));
    this.marksTotal = 0;
    layer?.forEach((row, y) => [...row].forEach((ch, x) => {
      const b = this.board[y]?.[x];
      if (ch === 'm') { this.marks[y][x] = true; this.marksTotal++; return; }
      if (!b) return;
      if (ch === 'i') b.ice = 1;
      else if (ch === 'k') b.chain = true;
      else if (ch >= '1' && ch <= '9') b.fuse = Number(ch);
    }));
  }

  stageProgress() { return this.stage ? goalValue(this.stage.goal.kind, this.runStats, this.score) : 0; }
  stageGoalMet() { return !!this.stage && this.stageProgress() >= this.stage.goal.n; }
  get goalColor() { return this.stage?.goal.kind === 'color' ? this.stage.goal.color ?? 0 : -9; }

  // 난이도 단계 (0부터). 튜토리얼·스테이지·무한 모드는 늘 0
  level() { return this.mode === 'tutorial' || this.mode === 'stage' || this.mode === 'zen' ? 0 : Math.min(RAMP.max, Math.floor(this.runStats.turns / RAMP.every)); }
  // 판 상태를 보고 블록을 고르는 모드 (일일·주간 도전은 모두 같은 블록 순서여야 해서, 스테이지·튜토리얼은 정해 둔 순서라서 뺀다)
  private dealsByBoard() { return this.mode === 'normal' || this.mode === 'time' || this.mode === 'zen'; }
  // 후반일수록 줄어드는 도움 몫 1 → LATE.floor (일반·타임어택만, 무한은 단계가 0 이라 늘 1)
  assist() {
    const over = this.level() - LATE.from;
    if (!this.dealsByBoard() || over <= 0) return 1;
    return Math.max(LATE.floor, 1 - (1 - LATE.floor) * over / LATE.span);
  }
  private fillRatio() { let n = 0; for (const r of this.board) for (const b of r) if (b) n++; return n / (N * N); }
  private availableShapes() { return this.mode === 'normal' || this.mode === 'zen' ? SHAPE_LIST : RANKED_SHAPES; }
  private shapePool() {
    if (this.mode === 'stage' || this.mode === 'tutorial') return SHAPE_LIST_V1;
    const L = this.level();
    const shapes = this.availableShapes();
    const pool = this.rule?.minCells ? shapes.filter((s) => s.cells.length >= this.rule!.minCells!) : shapes;
    const cap = RAMP.maxW + RAMP.capStep * Math.max(0, L - RAMP.capFrom);
    const k = (n: number) => (L ? Math.min(cap, Math.max(RAMP.minW, 1 + RAMP.size * L * (n - 3))) : 1);
    // 판이 많이 찰수록 작은 블록이 잦고 큰 블록이 드물다
    const fill = this.fillRatio(), by = this.dealsByBoard();
    const f = by ? Math.max(0, (fill - DEAL.fillFrom) / (1 - DEAL.fillFrom)) * this.assist() : 0;
    // 판이 많이 비었으면(잘 풀릴 때) 큰 블록을 조금 더 준다
    const e = by ? Math.max(0, (CLUTCH.emptyBelow - fill) / CLUTCH.emptyBelow) : 0;
    const crowd = (n: number) => (n <= 3 ? 1 + (DEAL.small - 1) * f : n >= 6 ? (1 - (1 - DEAL.big) * f) * (1 + (CLUTCH.emptyBig - 1) * e) : 1);
    if (!L && !f && !e) return pool;
    return pool.map((s) => ({ ...s, weight: s.weight * k(s.cells.length) * crowd(s.cells.length) }));
  }

  magnetChance() {
    if (this.stage?.mag != null) return this.stage.mag;
    if (this.rule?.mag != null) return this.rule.mag;
    return Math.min(MAG.max, MAG.base * Math.pow(2, this.score / MAG.scoreFor2x));
  }
  // 새 블록 칸이 얼음일 확률, 특수 블록이 페인트·번개가 될 몫. 스테이지 1~30 처럼 값이 없으면 난수를 굴리지 않는다
  private hazard() {
    if (this.stage) return { ice: this.stage.drop?.ice ?? 0, paint: this.stage.drop?.paint ?? 0, bolt: this.stage.drop?.bolt ?? 0 };
    if (this.mode === 'tutorial' || this.mode === 'normal') return { ice: 0, paint: 0, bolt: 0 };
    const L = this.level();
    const ice = this.rule?.ice ?? (L > 1 ? Math.min(HAZARD.iceMax, HAZARD.ice * (L - 1)) : 0);
    const extra = L >= 3 || this.mode === 'zen' ? HAZARD.extraShare / 2 : 0;
    return { ice, paint: extra, bolt: extra };
  }

  newBlock(color: number, gold: boolean, d: number | null, fixed: Pole | null = null, special: Special | null = null): Block {
    return {
      id: ++this.uid, color, gold, fixed, special, mag: d == null ? null : { d, angle: d * Math.PI / 4 },
      ice: 0, stone: false, chain: false, fuse: 0,
      ox: 0, oy: 0, scale: 1, flash: 0, sx: 1, sy: 1, rot: 0,
    };
  }
  stoneBlock() { const b = this.newBlock(0, false, null); b.stone = true; return b; }

  makePiece(key?: string, opts: { gold?: boolean; magnets?: boolean } = {}): Piece {
    const shape = key ? SHAPES[key] : this.pickWeighted(this.shapePool());
    const gold = !!opts.gold, special = !gold && opts.magnets !== false;
    const p = this.magnetChance();
    const cells: PieceCell[] = shape.cells.map(([x, y]) => ({ x, y, d: null, fixed: null, special: null }));
    // 칸마다 확률 p 로 특수 칸이 되고, 그중 FIXED_SHARE 는 고정 극, 나머지는 바늘 자석.
    // 한 블록의 고정 극은 모두 같은 극이고 서로 붙여 두지 않는다(대각선 포함). 놓자마자 저절로 밀리는 걸 막으려고.
    const pole: Pole = this.rand() < 0.5 ? 'N' : 'S';
    if (special) for (const c of cells) {
      if (this.rand() >= p) continue;
      // 바늘은 같은 블록의 고정 극 옆에 두지 않는다 (놓자마자 제 블록끼리 붙어 터지지 않게)
      const touches = (f: (o: PieceCell) => boolean) => cells.some((o) => o !== c && f(o) && Math.abs(o.x - c.x) <= 1 && Math.abs(o.y - c.y) <= 1);
      if (this.rand() >= (this.mode === 'stage' || this.mode === 'tutorial' ? FIXED_SHARE : FIXED_SHARE_PLAY)) { const dir = this.randInt(8); if (!touches((o) => !!o.fixed)) c.d = dir; continue; }
      if (!touches((o) => !!o.fixed || o.d != null)) c.fixed = pole;
    }
    // 가끔 한 칸이 특수 블록이 된다 (자석 성질은 없앤다)
    const hz = this.hazard();
    if (special && this.mode !== 'tutorial' && this.mode !== 'normal' && this.rand() < (this.stage?.special ?? SPECIAL.chance)) {
      const c = cells[this.randInt(cells.length)];
      c.d = null; c.fixed = null;
      c.special = this.rand() < SPECIAL.chestShare ? 'chest' : 'prism';
      if (hz.paint + hz.bolt > 0) { const r = this.rand(); if (r < hz.paint) c.special = 'paint'; else if (r < hz.paint + hz.bolt) c.special = 'bolt'; }
    }
    if (special && hz.ice > 0) for (const c of cells) if (c.d == null && !c.fixed && !c.special && this.rand() < hz.ice) c.ice = true;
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

  refillTray() {
    if (this.mode === 'tutorial') { this.tray = [null, null, null]; return; }
    this.tray = [this.makePiece(), this.makePiece(), this.makePiece()];
    // 일일 도전·주간 도전·스테이지는 모두 같은 블록 순서여야 해서 판을 보지 않는다
    if (!this.dealsByBoard()) return;
    // 일반·타임어택·무한: 세 블록을 모두 놓을 수 있는 셋이 나올 때까지 다시 뽑는다 (수치는 data.ts 의 DEAL)
    const tries = Math.max(1, Math.round(DEAL.tries * this.assist()));
    for (let i = 0; i < tries; i++) {
      if (i) this.tray = [this.makePiece(), this.makePiece(), this.makePiece()];
      this.gapAssist();
      this.rescue();
      if (this.trayFitsAll() !== false) return;
    }
    // 끝내 없으면 하나는 꼭 놓을 수 있게 한다 (셋 다 못 놓아 바로 끝나는 일을 없앤다)
    if (!this.tray.some((p) => p && this.canPlaceAnywhere(p))) {
      for (let i = 0; i < 12; i++) { const p = this.makePiece(); if (this.canPlaceAnywhere(p)) { this.tray[2] = p; return; } }
      this.tray[2] = this.makePiece('dot0');
    }
  }

  // 위기 정도 0~1: 판이 많이 찼거나 줄을 오래 못 지웠을 때
  stress() {
    const clamp = (v: number) => Math.min(1, Math.max(0, v));
    return Math.max(clamp((this.fillRatio() - CLUTCH.calm) / (CLUTCH.panic - CLUTCH.calm)), clamp((this.dry - CLUTCH.dryFrom) / (CLUTCH.dryFull - CLUTCH.dryFrom)));
  }

  // 위기일수록 자주, 지금 판에 놓으면 줄을 가장 많이 지우는 블록을 한 자리에 넣는다 (역전의 한 수)
  private rescue() {
    const st = this.stress();
    if (!st || this.rand() >= (CLUTCH.rescue[0] + (CLUTCH.rescue[1] - CLUTCH.rescue[0]) * st) * this.assist()) return;
    const filled = this.board.map((r) => r.map((b) => !!b));
    const stone = this.board.map((r) => r.map((b) => !!b?.stone));
    let best: string[] = [], bestScore = 0;
    for (const s of this.availableShapes()) {
      if (this.rule?.minCells && s.cells.length < this.rule.minCells) continue;
      for (let y = 0; y <= N - s.h; y++) for (let x = 0; x <= N - s.w; x++) {
        if (!s.cells.every(([cx, cy]) => !filled[y + cy][x + cx])) continue;
        const on = (xx: number, yy: number) => filled[yy][xx] || s.cells.some(([cx, cy]) => x + cx === xx && y + cy === yy);
        let lines = 0;
        for (let i = 0; i < N; i++) {
          let row = true, col = true, rowSoft = false, colSoft = false;
          for (let j = 0; j < N; j++) {
            if (!on(j, i)) row = false; else if (!stone[i][j]) rowSoft = true;
            if (!on(i, j)) col = false; else if (!stone[j][i]) colSoft = true;
          }
          if (row && rowSoft) lines++;
          if (col && colSoft) lines++;
        }
        if (!lines) continue;
        const score = lines * 10 + s.cells.length; // 줄을 많이, 같으면 큰 블록으로 (한 번에 시원하게)
        if (score > bestScore) { bestScore = score; best = [s.key]; } else if (score === bestScore && !best.includes(s.key)) best.push(s.key);
      }
    }
    if (best.length) this.tray[this.randInt(3)] = this.makePiece(best[this.randInt(best.length)]);
  }

  // 막대 하나만 넣으면 지워지는 가로·세로 줄이 있으면 가끔 그 길이의 막대를 한 자리에 넣어 준다
  private gapAssist() {
    if (this.fillRatio() < DEAL.gapFrom || this.rand() >= DEAL.gapChance * this.assist()) return;
    const keys: string[] = [];
    for (let i = 0; i < N; i++) for (const row of [true, false]) {
      const empty: number[] = [];
      for (let j = 0; j < N; j++) if (!(row ? this.board[i][j] : this.board[j][i])) empty.push(j);
      const k = empty.length;
      if (k < 1 || k > 5 || empty[k - 1] - empty[0] !== k - 1) continue; // 빈칸이 한 덩어리로 이어진 줄만
      keys.push(k === 1 ? 'dot0' : `i${k}${row ? 0 : 1}`);
    }
    if (!keys.length) return;
    this.tray[this.randInt(3)] = this.makePiece(keys[this.randInt(keys.length)]);
  }

  // 지금 세 블록을 어떤 순서로든 모두 놓을 수 있나 (줄 지우기까지, 자석은 빼고 계산). 계산이 너무 길어지면 undefined
  private trayFitsAll(): boolean | undefined {
    const grid = this.board.map((r) => r.map((b) => (b ? (b.stone || b.ice ? 2 : 1) : 0))); // 2 = 줄로 안 지워짐
    const pieces = this.tray.filter((p): p is Piece => !!p);
    let budget = DEAL.nodes;
    const go = (left: Piece[]): boolean | undefined => {
      if (!left.length) return true;
      for (let i = 0; i < left.length; i++) {
        const p = left[i], rest = left.filter((_, j) => j !== i);
        for (let y = 0; y <= N - p.h; y++) for (let x = 0; x <= N - p.w; x++) {
          if (!p.cells.every((c) => !grid[y + c.y][x + c.x])) continue;
          if (--budget < 0) return undefined;
          const before = grid.map((r) => r.slice());
          for (const c of p.cells) grid[y + c.y][x + c.x] = 1;
          const rows = grid.map((r, yy) => (r.every(Boolean) ? yy : -1)).filter((v) => v >= 0);
          const cols = [...Array(N).keys()].filter((xx) => grid.every((r) => r[xx]));
          for (const yy of rows) for (let xx = 0; xx < N; xx++) if (grid[yy][xx] === 1) grid[yy][xx] = 0;
          for (const xx of cols) for (let yy = 0; yy < N; yy++) if (grid[yy][xx] === 1) grid[yy][xx] = 0;
          const r = go(rest);
          before.forEach((row, yy) => { grid[yy] = row; });
          if (r !== false) return r;
        }
      }
      return false;
    };
    return go(pieces);
  }

  // 회전 카드로 돌릴 수 있게 된 블록은 다른 방향으로라도 놓을 수 있으면 된다
  canPlaceSomehow(p: Piece) {
    if (this.canPlaceAnywhere(p)) return true;
    let q = p;
    for (let r = 0; r < 3 && p.spin; r++) { q = this.rotatePiece(q); if (this.canPlaceAnywhere(q)) return true; }
    return false;
  }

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
    if (pts > this.runStats.bestHit) this.runStats.bestHit = pts;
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
  frozenMs = 0; // 시간 정지 카드: 타임어택 시계가 멈춘 남은 시간
  tick(ms: number) {
    if (this.over) return;
    if (this.frozenMs > 0) this.frozenMs = Math.max(0, this.frozenMs - ms);
    if (this.feverMs > 0) {
      this.feverMs -= ms;
      if (this.feverMs <= 0) { this.feverMs = 0; this.fx.banner(t('g.feverEnd'), 'info'); this.fx.feverChanged(false); }
    }
    if (this.mode === 'time' && !this.timeUp && !this.frozenMs) {
      this.timeLeft = Math.max(0, this.timeLeft - ms);
      if (this.timeLeft > 0) return;
      this.timeUp = true;
      this.selectMode = null;
      if (this.busy) this.fx.handChanged(); else this.endGame();
    }
  }

  // 카드
  handLimit() { return HAND_MAX; }

  addCard(type: CardType) {
    if (this.hand.length >= this.handLimit()) { this.fx.banner(t('g.handFull'), 'info'); return; }
    this.hand.push(type);
    this.fx.play('card');
    this.fx.handChanged(this.hand.length - 1);
  }
  private awardRandomCard(chain = 0) {
    if (this.hand.length >= this.handLimit()) return;
    this.addCard(this.randomCard(chain));
  }

  randomCard(chain = 0): CardType {
    if (this.mode !== 'normal') return this.weightedCard(CARD_TYPES, chain);
    if (!this.cardBag.length) this.cardBag = [...CARD_BAG];
    // 보상 일곱 장마다 망치와 십자를 보존하고, 구조 카드의 공백도 여섯 장 이하로 유지한다.
    const reliefIndex = this.reliefDrought >= CARD_BAG.length - 1
      ? this.cardBag.findIndex((type) => type !== null) : -1;
    const index = reliefIndex >= 0 ? reliefIndex : Math.floor(this.rewardRoll() * this.cardBag.length);
    const [guaranteed] = this.cardBag.splice(index, 1);
    const eligible = CARD_PROGRESSION.filter(({ turns }) => this.runStats.turns >= turns).flatMap(({ types }) => types);
    const card = guaranteed ?? this.weightedCard(eligible, chain, this.stress());
    this.reliefDrought = card === 'hammer' || card === 'cross' ? 0 : this.reliefDrought + 1;
    return card;
  }

  private weightedCard(eligible: readonly CardType[], chain: number, stress = 0) {
    const weights = cardRarityWeights(chain);
    const pools = weights.map((weight, rarity) => ({ weight, cards: eligible.filter((type) => CARD_RARITY[type] === rarity) }));
    const pool = this.pickWeighted(pools.filter(({ cards }) => cards.length), this.rewardRoll()).cards;
    return this.pickWeighted(pool.map((type) => ({
      type, weight: CARD_INFO[type].weight * (this.cardUseful(type) ? 1 : SITUATIONAL)
        * (type === 'hammer' || type === 'cross' ? 1 + 2 * stress : 1),
    })), this.rewardRoll()).type;
  }

  private cardUseful(type: CardType) {
    if (type === 'thaw') return this.someBlock((b) => b.ice > 0);
    if (type === 'freeze') return this.mode === 'time' || !!this.stage?.boss || this.someBlock((b) => b.fuse > 0);
    if (type === 'copy') return this.someBlock((b) => !!(b.mag || b.fixed));
    return true;
  }
  private someBlock(f: (b: Block) => boolean) { return this.board.some((r) => r.some((b) => !!b && f(b))); }

  // 룰렛: 바늘이 두세 바퀴 돌다가 8방향 중 하나에 멈춘다 (판 난수라 일일 도전은 모두 같은 결과)
  async spin(blocks: Block[]) {
    if (!blocks.length) return;
    this.evlog.push('spin');
    const TAU = Math.PI * 2;
    const items = blocks.map((b) => {
      const from = b.mag!.angle, d = this.spinTo ?? this.randInt(8);
      const to = d * Math.PI / 4 + TAU * (Math.floor(from / TAU) + 2 + this.randInt(2));
      return { b, from, to, d, ms: 300 + this.rand() * 200 };
    });
    const total = Math.max(...items.map((it) => it.ms));
    const lead = items.reduce((a, b) => (b.ms > a.ms ? b : a));
    let lastStep: number | null = null;
    this.spinning++;
    await this.fx.tween(total, (p) => {
      const t = p * total;
      for (const it of items) it.b.mag!.angle = it.from + (it.to - it.from) * easeOut(Math.min(1, t / it.ms));
      // 룰렛 틱: 가장 오래 도는 바늘이 45°를 넘을 때마다
      const step = Math.floor(lead.b.mag!.angle / (Math.PI / 4));
      if (step !== lastStep) { lastStep = step; this.fx.play('tick'); }
    });
    this.spinning--;
    for (const it of items) { it.b.mag!.d = it.d; it.b.mag!.angle = it.d * Math.PI / 4; }
    this.spinTo = null;
  }

  allMagnets() {
    const out: Block[] = [];
    for (const row of this.board) for (const b of row) if (b && b.mag) out.push(b);
    return out;
  }

  // 나침반 정렬: 바늘이 2칸 안의 고정 극을 따라 짧은 쪽으로 돈다. 결과는 늘 같다
  async align() {
    const start = new Map<Block, { from: number; d0: number }>();
    for (const row of this.board) for (const b of row) if (b?.mag && !b.dying) start.set(b, { from: b.mag.angle, d0: b.mag.d });
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const b = this.board[y][x];
      if (b?.mag && !b.dying) b.mag.d = compassDir(this.board, x, y, b.mag.d).d;
    }
    const items: { b: Block; from: number; to: number; d: number }[] = [];
    for (const [b, { from, d0 }] of start) {
      const d = b.mag!.d;
      let delta = (d * Math.PI / 4 - from) % (Math.PI * 2);
      if (delta > Math.PI) delta -= Math.PI * 2;
      if (delta < -Math.PI) delta += Math.PI * 2;
      if (d0 === d && Math.abs(delta) < 1e-3) continue;
      items.push({ b, from, to: from + delta, d });
    }
    if (!items.length) return;
    this.evlog.push('align');
    this.spinning++;
    this.fx.play('tick');
    await this.fx.tween(COMPASS.ms, (p) => {
      // 살짝 지나쳤다가 제자리로 (나침반 바늘이 떨리며 멈추는 느낌)
      const e = 1 + 2.2 * Math.pow(p - 1, 3) + 1.2 * Math.pow(p - 1, 2);
      for (const it of items) it.b.mag!.angle = it.from + (it.to - it.from) * e;
    });
    this.spinning--;
    for (const it of items) { it.b.mag!.d = it.d; it.b.mag!.angle = it.d * Math.PI / 4; }
  }

  // 놓기 전 미리 보기: 이 자리에 놓고 (완성되는 줄을 지운 뒤) 바늘이 가리킬 방향과 처음 붙어 터질 쌍
  compassPreview(piece: Piece, gx: number, gy: number) {
    const board: (Block | null)[][] = this.board.map((r) => r.map((b) => (b && !b.dying ? cloneBlock(b) : null)));
    const placed = new Set<Block>();
    for (const c of piece.cells) {
      const b = this.newLook(piece.color, c.d, c.fixed);
      if (c.ice) b.ice = 1;
      board[gy + c.y][gx + c.x] = b;
      placed.add(b);
    }
    const full = (cells: (Block | null)[]) => cells.every(Boolean) && cells.some((b) => !b!.stone);
    const rows = [...Array(N).keys()].filter((y) => full(board[y]));
    const cols = [...Array(N).keys()].filter((x) => full(board.map((r) => r[x])));
    const cleared = new Set<number>();
    for (const y of rows) for (let x = 0; x < N; x++) cleared.add(y * N + x);
    for (const x of cols) for (let y = 0; y < N; y++) cleared.add(y * N + x);
    for (const idx of cleared) {
      const x = idx % N, y = (idx / N) | 0, b = board[y][x];
      if (!b || b.stone) continue;
      if (b.ice > 0) b.ice--;
      else board[y][x] = null;
    }
    // 무작위로 돌 바늘(놓은 블록, 줄이 지워지면 판 전체)은 방향을 모른다: 따라갈 고정 극이 2칸 안에 있을 때만 방향이 정해진다.
    // 방향을 모르는 바늘은 표시·폭발 예상에서 뺀다
    const cells: [number, number, Block][] = [];
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const b = board[y][x]; if (b?.mag) cells.push([x, y, b]); }
    const orig = new Map(cells.map(([, , b]) => [b, b.mag!.d]));
    for (const [, , b] of cells) if (placed.has(b) || cleared.size) b.mag = null;
    const srcOf = new Map<Block, { src: BoardCell; pole: Pole | null }>();
    for (const [x, y, b] of cells) {
      const { d, src, pole } = compassDir(board, x, y, b.mag?.d ?? 0);
      if (src) srcOf.set(b, { src, pole });
      if (!b.mag && !src) continue;
      b.mag = { d, angle: d * Math.PI / 4 };
    }
    const needles: { x: number; y: number; d: number; src: BoardCell | null; pole: Pole | null; mine: boolean; turned: boolean }[] = [];
    for (const [x, y, b] of cells) {
      if (!b.mag) continue;
      const mine = placed.has(b), turned = b.mag.d !== orig.get(b);
      if (!mine && !turned) continue;
      const via = srcOf.get(b);
      needles.push({ x, y, d: b.mag.d, src: via?.src ?? null, pole: via?.pole ?? null, mine, turned });
    }
    return { needles, ...this.magnetPreviewOn(board) };
  }
  private magnetPreviewOn(board: (Block | null)[][]): { bombs: [BoardCell, BoardCell][]; pushes: PushPreview[] } {
    const saved = this.board;
    this.board = board;
    const hits = this.findInteractions();
    const bombs = hits.filter((it) => it.type === 'attract').map((it) => [[it.ax, it.ay], [it.bx, it.by]] as [BoardCell, BoardCell]);
    const pushes: PushPreview[] = [];
    const seen = new Set<string>();
    for (const it of hits) {
      if (it.type !== 'repel') continue;
      const pole = it.a.fixed ?? this.facingPole(it.a, it.dir) ?? 'N';
      for (const ch of [this.planPushOn(board, it.bx, it.by, it.dir), this.planPushOn(board, it.ax, it.ay, (it.dir + 4) % 8)]) {
        if (!ch.cells.length) continue;
        const key = `${ch.dx},${ch.dy}:${ch.cells.map(([cx, cy]) => `${cx},${cy}`).join(';')}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const [lx, ly] = ch.cells[ch.cells.length - 1];
        pushes.push({ cells: ch.cells, dx: ch.dx, dy: ch.dy, oob: !inb(lx + ch.dx, ly + ch.dy), pole });
      }
    }
    this.board = saved;
    return { bombs, pushes };
  }
  private attractPairsOn(board: (Block | null)[][]): [BoardCell, BoardCell][] {
    return this.magnetPreviewOn(board).bombs;
  }
  private newLook(color: number, d: number | null, fixed: Pole | null): Block {
    return { id: 0, color, gold: false, fixed, special: null, mag: d == null ? null : { d, angle: d * Math.PI / 4 }, ice: 0, stone: false, chain: false, fuse: 0, ox: 0, oy: 0, scale: 1, flash: 0, sx: 1, sy: 1, rot: 0 };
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

  // alignFirst = false: 자력 전환·자기 폭풍처럼 바늘이 아직 옛 방향일 때 한 번 판정한다
  private async resolveMagnets(stats: TurnStats, alignFirst = true) {
    for (let pass = 0; pass < MAX_PASSES; pass++) {
      if (pass > 0 || alignFirst) await this.align();
      const list = this.findInteractions();
      if (!list.length) return;
      const attracts = list.filter((it) => it.type === 'attract');
      if (attracts.length) { await this.superBombs(attracts, stats); continue; }
      let moved = false;
      for (const it of list) {
        const still = this.board[it.ay][it.ax] === it.a && this.board[it.by][it.bx] === it.b
          && this.facingPole(it.a, it.dir) && this.facingPole(it.b, (it.dir + 4) % 8);
        if (it.type !== 'repel' || !still) continue;
        if (await this.repel(it, stats)) moved = true;
      }
      if (!moved) return; // 사슬에 묶여 아무것도 안 밀렸다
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
    // 얼음이 대신 깨져 살아남은 자석도 연출이 끝나면 제 칸으로 돌아간다.
    for (const { a, b } of pairs) {
      a.ox = a.oy = a.flash = 0;
      b.ox = b.oy = b.flash = 0;
    }
  }

  // (cx, cy) 중심 3x3 폭발
  // stats 가 있으면 자석 연쇄로 친다 (조커 폭탄 카드는 없음)
  async explode(cx: number, cy: number, label: string, stats?: TurnStats) {
    const victims: [number, number, Block][] = [];
    for (let y = cy - 1; y <= cy + 1; y++) for (let x = cx - 1; x <= cx + 1; x++) {
      const b = inb(x, y) ? this.board[y][x] : null;
      if (!b || b.dying) continue;
      if (b.ice) { this.thaw(b, x, y); continue; }
      b.dying = true; victims.push([x, y, b]); this.broke(b, x, y);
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
  private async repel(it: { a: Block; b: Block; ax: number; ay: number; bx: number; by: number; dir: number }, stats: TurnStats) {
    const chains = [this.planPush(it.bx, it.by, it.dir), this.planPush(it.ax, it.ay, (it.dir + 4) % 8)].filter((ch) => ch.cells.length);
    if (!chains.length) { it.a.flash = it.b.flash = 0.6; return false; }
    this.fx.play('push');
    this.fx.shake(3);
    await this.fx.tween(150, (p) => {
      const e = easeOut(p);
      for (const ch of chains) for (const [x, y] of ch.cells) { const b = this.board[y][x]!; b.ox = ch.dx * e; b.oy = ch.dy * e; }
    });
    for (const ch of chains) await this.commitPush(ch, stats);
    return true;
  }

  private planPush(x: number, y: number, dir: number) {
    return this.planPushOn(this.board, x, y, dir);
  }

  private planPushOn(board: (Block | null)[][], x: number, y: number, dir: number) {
    const [dx, dy] = DIRS[dir];
    const cells: BoardCell[] = [];
    let cx = x, cy = y;
    while (inb(cx, cy) && board[cy][cx]) {
      if (board[cy][cx]!.chain) return { cells: [], dx, dy }; // 사슬 블록이 줄 전체를 붙잡는다
      cells.push([cx, cy]); cx += dx; cy += dy;
    }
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
      if (b.ice) this.runStats.ice++;
      this.broke(b, x, y);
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
    const full = (line: (Block | null)[]) => line.every(Boolean) && line.some((b) => !b!.stone);
    for (let y = 0; y < N; y++) if (full(this.board[y])) rows.push(y);
    for (let x = 0; x < N; x++) if (full(this.board.map((r) => r[x]))) cols.push(x);
    return { rows, cols };
  }

  async clearLines(rows: number[], cols: number[], { scoring = 'combo' }: { scoring?: 'combo' | 'flat' | 'none' } = {}) {
    const cells = new Map<number, [number, number]>();
    for (const y of rows) for (let x = 0; x < N; x++) if (this.board[y][x]) cells.set(y * N + x, [x, y]);
    for (const x of cols) for (let y = 0; y < N; y++) if (this.board[y][x]) cells.set(y * N + x, [x, y]);
    const lines = rows.length + cols.length;
    // 돌은 줄로 깨지지 않고, 얼음은 한 겹만 벗겨진다
    const all = [...cells.values()].filter(([x, y]) => !this.board[y][x]!.stone).sort((a, b) => (a[0] + a[1]) - (b[0] + b[1]));
    const iced = all.filter(([x, y]) => this.board[y][x]!.ice > 0);
    const order = all.filter(([x, y]) => !this.board[y][x]!.ice);
    let gold = 0;
    for (const [x, y] of order) if (this.board[y][x]!.gold) gold++;
    const fx = this.fx;
    fx.play('chime', lines, this.combo);
    fx.shake(4 + lines * 3);
    if (lines >= 2) { fx.hitstop(60); fx.punch(0.035); }
    fx.pulse(0xffc83d, 0.25 + lines * 0.12);
    const GAP = 26, POP = 90, SHRINK = 150;
    const popped = new Set<number>();
    const total = all.length * GAP + POP + SHRINK;
    await fx.tween(total, (p) => {
      const t = p * total;
      all.forEach(([x, y], i) => {
        const b = this.board[y][x]!;
        const lt = t - i * GAP;
        if (lt < 0) return;
        if (!popped.has(i)) {
          popped.add(i);
          fx.play('pluck', i + this.combo * 2);
          fx.burst(x + 0.5, y + 0.5, b.ice ? ICE_BITS : [fx.blockColor(b.color, b.gold), 0xffffff, GOLD_HEX, b.mag ? N_COL : S_COL], 9, 0.9);
        }
        if (b.ice) { b.flash = lt < POP ? 1 : Math.max(0, 1 - (lt - POP) / SHRINK); b.scale = 1 + 0.12 * Math.sin(Math.min(1, lt / (POP + SHRINK)) * Math.PI); return; }
        if (lt < POP) { b.flash = 1; b.scale = 1 + 0.28 * Math.sin((lt / POP) * Math.PI / 2); b.rot = 0; }
        else { const k = Math.min(1, (lt - POP) / SHRINK); b.flash = 1 - k; b.scale = 1.28 * (1 - easeOut(k)); b.rot = k * 0.8; }
      });
    });
    for (const [x, y] of iced) { const b = this.board[y][x]!; b.scale = 1; b.flash = 0; if (scoring === 'none') b.ice = 0; else this.thaw(b, x, y); }
    if (scoring !== 'none') for (const [x, y] of order) this.broke(this.board[y][x]!, x, y);
    for (const [x, y] of order) this.board[y][x] = null;
    if (scoring === 'none') return lines;
    this.runStats.lines += lines;
    const cy = (rows.length ? rows[0] : N / 2 - 0.5) + 0.5;
    const base = (scoring === 'combo' ? SCORE.line * lines * lines : SCORE.line * lines) + SCORE.gold * gold;
    this.addScore(base, { x: N / 2, y: cy, color: 0xffffff, mul: scoring === 'combo' ? Math.max(1, this.combo) : 1, label: scoring === 'combo' && this.combo > 1 ? t('g.linesCombo', { n: lines, c: this.combo }) : t('g.lines', { n: lines }) });
    this.addFever(FEVER.line * lines + FEVER.combo * Math.max(0, this.combo - 1));
    return lines;
  }

  // 블록이 판에서 정말 없어질 때 (줄·폭발·카드·장외). 목표 집계와 특수 블록 열기를 여기서 한다
  private broke(b: Block, x: number, y: number) {
    const r = this.runStats;
    if (b.special) this.specialQ.push({ special: b.special, x, y, color: b.color });
    if (b.stone) { r.stones++; this.fx.burst(x + 0.5, y + 0.5, STONE_BITS, 12, 0.8); }
    if (b.fuse > 0) { r.defused++; this.fx.floatText(x + 0.5, y + 0.2, t('g.defused'), 0x7dffb0, 26); this.addScore(SCORE.defuse, { tally: false }); }
    if (!b.gold && !b.stone && b.color === this.goalColor) r.colorHits++;
    if (this.marks[y]?.[x]) { this.marks[y][x] = false; r.marks++; this.fx.ring(x + 0.5, y + 0.5, 0.9, GOLD_HEX); }
  }

  // 얼음 한 겹을 벗긴다 (블록은 남는다)
  private thaw(b: Block, x: number, y: number) {
    b.ice = 0;
    this.runStats.ice++;
    this.fx.play('shatter');
    this.fx.burst(x + 0.5, y + 0.5, ICE_BITS, 14, 0.7);
    this.addScore(SCORE.ice, { x: x + 0.5, y: y + 0.5, color: 0xbfe8ff, tally: false });
  }

  // 부서진 특수 블록을 차례로 연다. 보물상자: 코인 + 카드 한 장. 프리즘: 판에 가장 많은 색 블록을 모두 부순다.
  // 페인트: 이웃 8칸을 자기 색으로 칠한다. 번개: 자기 가로줄을 통째로 부순다 (돌 포함)
  private async openSpecials() {
    while (this.specialQ.length) {
      const s = this.specialQ.shift()!;
      const px = s.x + 0.5, py = s.y + 0.5;
      if (s.special === 'paint') { await this.paintSplash(s.x, s.y, s.color); continue; }
      if (s.special === 'bolt') { await this.boltRow(s.x, s.y); continue; }
      if (s.special === 'chest') {
        const [lo, hi] = SPECIAL.chestCoins;
        const coins = lo + this.randInt(hi - lo + 1);
        this.runStats.chests++;
        this.fx.banner(t('g.chest', { n: coins }), 'combo');
        this.fx.burst(px, py, [GOLD_HEX, 0xffffff, 0xffe9a0], 40, 1.1);
        this.fx.ring(px, py, 1.6, GOLD_HEX);
        this.fx.chestOpened(coins);
        this.fx.floatText(px, py, '+' + coins, GOLD_HEX, 40);
        if (this.mode !== 'tutorial' && !this.rule?.noCards) this.awardRandomCard();
        continue;
      }
      const counts = new Map<number, number>();
      for (const row of this.board) for (const b of row) if (b && !b.gold && !b.dying && !b.stone) counts.set(b.color, (counts.get(b.color) ?? 0) + 1);
      this.fx.ring(px, py, 3, 0xffffff);
      if (!counts.size) continue;
      const color = [...counts].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0][0];
      const cells: [number, number][] = [];
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        const b = this.board[y][x];
        if (b && !b.gold && !b.dying && !b.stone && b.color === color) cells.push([x, y]);
      }
      this.runStats.prisms++;
      this.fx.banner(t('g.prism', { n: cells.length }), 'overload');
      this.fx.pulse(this.fx.blockColor(color, false), 0.6);
      await this.smash(cells, SPECIAL.prismBlock * cells.length, t('g.prismLabel', { n: cells.length }));
    }
  }

  private async paintSplash(cx: number, cy: number, color: number) {
    this.runStats.paints++;
    const col = this.fx.blockColor(color, false);
    this.fx.banner(t('g.paint'), 'combo');
    this.fx.play('snap');
    this.fx.ring(cx + 0.5, cy + 0.5, 1.8, col);
    const hit: Block[] = [];
    for (let y = cy - 1; y <= cy + 1; y++) for (let x = cx - 1; x <= cx + 1; x++) {
      const b = inb(x, y) ? this.board[y][x] : null;
      if (!b || b.dying || b.gold || b.stone || b.color === color) continue;
      b.color = color; b.flash = 1; hit.push(b);
      this.fx.burst(x + 0.5, y + 0.5, [col, 0xffffff], 8, 0.6);
    }
    await this.fx.tween(200, (p) => { for (const b of hit) b.flash = 1 - p; });
  }

  private async boltRow(bx: number, by: number) {
    this.runStats.bolts++;
    this.fx.banner(t('g.bolt'), 'overload');
    this.fx.play('boom');
    this.fx.flash(0.35);
    for (let x = 0; x < N; x++) this.fx.burst(x + 0.5, by + 0.5, [0xffe14d, 0xffffff], x === bx ? 16 : 5, 0.7);
    const cells: [number, number][] = [];
    for (let x = 0; x < N; x++) { const b = this.board[by][x]; if (b && !b.dying) cells.push([x, by]); }
    if (cells.length) await this.smash(cells, SCORE.bolt * cells.length, t('g.boltLabel', { n: cells.length }));
  }

  // 가득 찬 줄이 있으면 지우고(콤보·카드), 남은 자석을 모두 재회전. 지웠으면 true
  private async clearFullLines(stats: TurnStats) {
    const { rows, cols } = this.findLines();
    if (!rows.length && !cols.length) return false;
    this.combo++;
    stats.clears++;
    this.evlog.push('clear');
    await this.clearLines(rows, cols);
    this.runStats.maxCombo = Math.max(this.runStats.maxCombo, this.combo);
    if (this.combo >= 2) { this.fx.banner(t('g.combo', { n: this.combo }), 'combo'); this.fx.buzz(); }
    this.fx.statsChanged();
    await this.spin(this.allMagnets().filter((b) => !b.dying));
    await this.align();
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

  private awardCards(stats: TurnStats) {
    if (this.mode === 'tutorial' || this.rule?.noCards || this.hand.length >= this.handLimit()) return;
    const late = (1 - this.assist()) / (1 - LATE.floor); // 0 = 초반, 1 = 가장 늦은 단계
    const chance = cardDropChance(stats.clears > 0, stats.chain) * (1 - (1 - LATE.cards) * late);
    if (chance > 0 && this.rewardRoll() < chance) this.awardRandomCard(stats.chain);
  }

  // 턴 진행
  // 지금 블록을 놓을 수 있나: 턴 처리 중이 아니거나, 자석이 돌고만 있을 때(블록이 칸을 옮기지 않는 구간)
  canPlaceNow() { return !this.over && !this.timeUp && !this.selectMode && (!this.busy || this.spinning > 0) && this.piecesLeft > 0; }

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
    this.snap = this.undoLeft > 0 && !this.busy ? this.snapshot() : null;
    const piece = slot === HOLD ? this.hold! : this.tray[slot]!;
    if (slot === HOLD) this.hold = null; else this.tray[slot] = null;
    const placed: Block[] = [];
    for (const c of piece.cells) {
      const b = this.newBlock(piece.color, piece.gold, c.d, c.fixed, c.special);
      if (c.ice) b.ice = 1;
      this.board[gy + c.y][gx + c.x] = b;
      placed.push(b);
      b.oy = -0.6;
    }
    this.fx.play('drop');
    const lv = this.level();
    this.runStats.turns++;
    if (this.level() > lv) { this.fx.banner(t('g.levelUp', { n: this.level() + 1 }), 'red'); this.fx.buzz(); }
    if (this.piecesLeft !== Infinity) this.piecesLeft--;
    this.addScore(SCORE.cell * piece.cells.length, { x: gx + piece.w / 2, y: gy, color: 0xcfd6ff, tally: false });
    const landed = this.landPiece(placed, gx, gy, piece);
    const peak = this.fillRatio(); // 놓은 직후 판이 찬 정도 (역전 판정)
    return this.runBusy(async () => {
      await landed;
      const had = !this.boardEmpty();
      const stats: TurnStats = { clears: 0, attracts: 0, oob: 0, chain: 0 };
      // 놓아서 줄이 완성되면 바늘이 돌기 전에 줄부터 지운다 (지웠으면 clearFullLines 에서 판 전체가 돈다)
      // 줄을 못 지웠으면 놓은 블록의 바늘만 무작위로 돈다
      const alive = new Set(this.board.flat());
      if (!(await this.clearFullLines(stats))) await this.spin(placed.filter((b) => b.mag && alive.has(b)));
      await this.cascade(stats);
      this.awardCards(stats);
      if (had) this.checkAllClear();
      this.checkComeback(peak);
      this.dry = stats.clears ? 0 : this.dry + 1;
      if (stats.clears === 0) this.combo = 0;
      if (this.multTurns > 0 && --this.multTurns === 0) { this.mult = 1; this.fx.banner(t('g.x2End'), 'info'); }
      await this.tickFuses();
      await this.bossTurn();
      await this.hazardDrop();
      if (this.tray.every((p) => !p)) this.refillTray();
    });
  }

  // 시한폭탄: 놓을 때마다 1씩 줄고 0 이 되면 스테이지는 실패, 다른 모드에서는 그 블록이 돌로 굳는다
  private async tickFuses() {
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const b = this.board[y][x];
      if (!b || b.fuse <= 0 || --b.fuse > 0) continue;
      this.fx.explosion(x + 0.5, y + 0.5);
      this.fx.play('boom');
      this.fx.shake(12);
      this.fx.pulse(0xff3d55, 0.7);
      if (this.mode === 'stage') { this.fuseBlown = true; this.fx.banner(t('g.fuseFail'), 'red'); continue; }
      Object.assign(b, { stone: true, mag: null, fixed: null, special: null, ice: 0, flash: 1 });
      this.fx.banner(t('g.fuseStone'), 'red');
    }
  }

  // 보스: every 턴마다 판을 방해한다. 목표를 채웠으면 더는 움직이지 않는다
  private async bossTurn() {
    const boss = this.stage?.boss;
    if (!boss || this.over || this.stageGoalMet() || --this.bossIn > 0) return;
    this.bossIn = boss.every;
    const act = boss.acts[this.bossStep++ % boss.acts.length];
    this.fx.bossActed?.(act);
    this.fx.banner(t(`boss.act.${act}`), 'red');
    this.fx.shake(9);
    this.fx.play('whoosh');
    const empty: [number, number][] = [], filled: [number, number, Block][] = [];
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const b = this.board[y][x];
      if (!b) empty.push([x, y]); else if (!b.stone && !b.dying) filled.push([x, y, b]);
    }
    const take = <T>(list: T[], n: number) => { const out: T[] = []; while (out.length < n && list.length) out.push(list.splice(this.randInt(list.length), 1)[0]); return out; };
    if (act === 'stone') for (const [x, y] of take(empty, 2)) { this.board[y][x] = this.stoneBlock(); this.board[y][x]!.oy = -0.8; this.fx.burst(x + 0.5, y + 0.5, STONE_BITS, 10, 0.6); }
    if (act === 'timer') for (const [x, y] of take(empty, 1)) { const b = this.newBlock(this.randInt(COLOR_COUNT), false, null); b.fuse = 6; this.board[y][x] = b; }
    if (act === 'ice') for (const [x, y, b] of take(filled.filter(([, , b]) => !b.ice && !b.gold), 3)) { b.ice = 1; b.flash = 1; this.fx.burst(x + 0.5, y + 0.5, ICE_BITS, 10, 0.6); }
    if (act === 'chain') for (const [x, y, b] of take(filled.filter(([, , b]) => !b.chain), 3)) { b.chain = true; b.flash = 1; this.fx.ring(x + 0.5, y + 0.5, 0.9, 0x9a9a9a); }
    if (act === 'flip') for (const [, , b] of filled) { if (b.fixed) b.fixed = b.fixed === 'N' ? 'S' : 'N'; if (b.mag) { b.mag.d = (b.mag.d + 4) % 8; b.mag.angle = b.mag.d * Math.PI / 4; } }
    await this.fx.tween(260, (p) => { for (const row of this.board) for (const b of row) if (b) { if (b.oy < 0) b.oy = -0.8 * (1 - p * p); b.flash = Math.min(b.flash, 1 - p); } });
    for (const row of this.board) for (const b of row) if (b && b.oy < 0) b.oy = 0;
    if (act === 'flip') await this.cascade();
  }

  // 일반 판이 길어지면 가끔 돌·시한폭탄이 떨어지고 사슬이 걸린다
  private async hazardDrop() {
    if (this.mode !== 'daily') return;
    const turns = this.runStats.turns, L = this.level();
    const every = Math.max(HAZARD.dropMin, HAZARD.dropEvery - HAZARD.dropStep * Math.max(0, L - HAZARD.timerLv));
    if (turns < HAZARD.dropFrom || (turns - HAZARD.dropFrom) % every) return;
    const empty: [number, number][] = [];
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (!this.board[y][x]) empty.push([x, y]);
    if (!empty.length) return;
    const [x, y] = empty[this.randInt(empty.length)];
    const timer = L >= HAZARD.timerLv && this.rand() < 0.5;
    const b = timer ? this.newBlock(this.randInt(COLOR_COUNT), false, null) : this.stoneBlock();
    if (timer) b.fuse = HAZARD.fuse;
    b.oy = -0.8;
    this.board[y][x] = b;
    if (L >= HAZARD.chainLv) {
      const plain = this.board.flat().filter((o): o is Block => !!o && o !== b && !o.chain && !o.stone);
      if (plain.length) plain[this.randInt(plain.length)].chain = true;
    }
    this.fx.banner(t(timer ? 'g.dropTimer' : 'g.dropStone'), 'red');
    this.fx.play('land');
    await this.fx.tween(240, (p) => { b.oy = -0.8 * (1 - p * p); });
    b.oy = 0;
    this.fx.shake(6);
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
      if (this.fuseBlown || this.piecesLeft <= 0) { this.endGame(); return; }
    }
    if (this.mode === 'weekly' && this.piecesLeft <= 0) { this.endGame(); return; }
    const left = [...this.tray, this.hold].filter(Boolean) as Piece[];
    if (!left.length || left.some((p) => this.canPlaceSomehow(p))) return;
    if (this.mode === 'zen') { this.unjam(); return; }
    if (this.hand.length) { this.fx.banner(t('g.stuck'), 'info'); return; }
    if (this.mode === 'time') { this.unjam(); return; }
    this.endGame();
  }

  // 역전: 판이 거의 찬 위기에서 한 턴에 크게 비우면 보너스. 글자로 알리지 않고 손맛으로만 느끼게 한다:
  // 긴 히트스톱, 판이 숨을 내쉬듯 퍼지는 빛 고리, 배경이 환하게 밝아짐, 금빛 파편, 점수는 숫자만
  private checkComeback(peak: number) {
    if (this.mode === 'tutorial' || this.over || peak < CLUTCH.danger || peak - this.fillRatio() < CLUTCH.relief) return;
    this.evlog.push('comeback');
    this.fx.hitstop(220);
    this.fx.punch(0.6);
    this.fx.flash(0.3);
    this.fx.buzz(true);
    this.fx.play('chime');
    this.fx.pulse(0xffe7a3, 1);
    this.fx.ring(N / 2, N / 2, 5, 0xfff3c4);
    this.fx.burst(N / 2, N / 2, [GOLD_HEX, 0xffffff, 0xfff3c4], 60, 1.4);
    this.addScore(CLUTCH.bonus, { x: N / 2, y: N / 2, color: GOLD_HEX, tally: false });
    this.addFever(CLUTCH.fever);
  }
  danger() { return this.mode !== 'tutorial' && this.fillRatio() >= CLUTCH.danger; }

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

  // 타임어택에서 막히면 판을 끝내지 않고, 시간을 깎는 대신 가장 꽉 찬 줄을 비우고 트레이를 새로 준다.
  // 무한 모드는 시간 없이 줄 몇 개만 비워 준다
  private unjam() {
    const zen = this.mode === 'zen';
    if (!zen) this.timeLeft = Math.max(1, this.timeLeft - TIME_ATTACK.jamMs);
    return this.runBusy(async () => {
      this.fx.banner(zen ? t('g.zenBreath') : t('g.jam', { n: TIME_ATTACK.jamMs / 1000 }), zen ? 'info' : 'red');
      this.fx.play(zen ? 'whoosh' : 'boom');
      this.fx.shake(zen ? 4 : 10);
      const { rows, cols } = this.fullestLines();
      if (zen) cols.length = Math.max(0, ZEN.clearLines - rows.length);
      for (const y of rows) for (const b of this.board[y]) if (b) b.stone = false;
      for (const x of cols) for (const r of this.board) if (r[x]) r[x]!.stone = false;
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
      for (const y of rows) for (const b of this.board[y]) if (b) b.stone = false;
      for (const x of cols) for (const r of this.board) if (r[x]) r[x]!.stone = false;
      await this.clearLines(rows, cols, { scoring: 'none' });
      this.refillTray();
      await this.cascade();
    });
  }

  // 파워 카드 15종
  useCard(i: number) {
    if (this.busy || this.over || this.timeUp || this.selectMode) return;
    const type = this.hand[i];
    if (!type) return;
    this.fx.play('card');
    const pick = CARD_INFO[type].pick;
    if (pick) { this.selectMode = { cardIndex: i, type, kind: pick, axis: 'row', lines: [] }; this.fx.handChanged(); return; }
    this.cardTurn(i, this.previewCard(type), () => this.cardEffect(type));
  }

  // 카드 한 장을 쓰는 턴: 손에서 빼고, 레벨만큼 점수를 올려 효과를 내고, 운이 좋으면 카드가 다시 손으로
  private cardTurn(i: number, preview: CardPreview, effect: () => Promise<void>) {
    const type = this.hand[i];
    const lv = this.cardLevel(type);
    const keep = this.keepRoll() < keepChance(type, lv);
    this.runBusy(async () => {
      this.fx.showCard?.(type, preview, false);
      // 시간이 흐르는 모드와 피버에서는 카드 안내 때문에 점수나 남은 시간이 달라지지 않게 한다.
      if (this.mode !== 'time' && this.feverMs <= 0) await this.fx.tween(180, () => {});
      this.consumeCard(i);
      this.fx.showCard?.(type, preview, true);
      const had = !this.boardEmpty();
      this.boost = 1 + CARD_PTS_PER_LV * (lv - 1);
      try { await effect(); } finally { this.boost = 1; }
      if (had) this.checkAllClear();
      if (keep && !this.over) { this.fx.banner(t('g.cardKept'), 'info'); this.addCard(type); }
    });
  }
  bombLines() { return BOMB_LINES[perkTier(this.cardLevel('bomb'))]; }

  cancelSelect() { this.selectMode = null; this.fx.handChanged(); }

  // 회전 카드: 고른 아래 블록이 한 번 돌고, 놓기 전까지는 탭할 때마다 다시 90°씩 돈다
  selectPiece(slot: number) {
    const s = this.selectMode, p = this.tray[slot];
    if (!s || s.kind !== 'piece' || this.busy || !p) return;
    this.selectMode = null;
    this.cardTurn(s.cardIndex, this.previewCard('rotate', undefined, [], slot), async () => {
      this.fx.banner(t('g.rotate'), 'combo');
      this.tray[slot] = { ...this.rotatePiece(p), spin: true };
    });
  }
  turnPiece(slot: number) {
    const p = this.tray[slot];
    if (!p?.spin || this.over) return false;
    this.tray[slot] = this.rotatePiece(p);
    this.fx.play('tick');
    return true;
  }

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
        for (const { from: [x, y], to: [, ty] } of this.gravityMoves()) {
          const b = this.board[y][x]!;
          this.board[ty][x] = b;
          this.board[y][x] = null;
          moved.push([b, y - ty]);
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
      case 'thaw': {
        fx.banner(t('g.thaw'), 'combo');
        fx.pulse(0x7cc7f2, 0.5);
        let n = 0;
        for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const b = this.board[y][x]; if (b?.ice) { this.thaw(b, x, y); n++; } }
        if (n) this.addScore(THAW_PTS * n, { x: N / 2, y: N / 2, color: 0xbfe8ff, label: t('g.thawLabel', { n }) });
        await fx.tween(220, (p) => { for (const row of this.board) for (const b of row) if (b) b.flash = Math.min(b.flash, 1 - p); });
        return;
      }
      case 'freeze': {
        fx.banner(t('g.freeze'), 'combo');
        fx.pulse(0xffc83d, 0.4);
        for (const row of this.board) for (const b of row) if (b?.fuse) { b.fuse += FREEZE.fuse; b.flash = 1; }
        if (this.mode === 'time') this.frozenMs += FREEZE.ms;
        if (this.stage?.boss) this.bossIn += FREEZE.boss;
        await fx.tween(220, (p) => { for (const row of this.board) for (const b of row) if (b) b.flash = Math.min(b.flash, 1 - p); });
        return;
      }
      default:
        return;
    }
  }

  // 카드 체험용 지정 결과. 실제 게임에서는 난수와 카드 레벨로 고른다.
  jokerDemo: JokerOutcome | null = null;

  private async joker() {
    if (this.jokerDemo !== null) return this.jokerBuff(this.jokerDemo);
    const buff = this.randInt(4) as JokerOutcome;
    const clear = !this.boardEmpty() && this.rewardRoll() < JOKER_CLEAR_CHANCE;
    const double = perkTier(this.cardLevel('joker')) >= 3;
    if (!clear || double) await this.jokerBuff(buff);
    if (clear) await this.jokerBuff(4);
    else if (double && !this.over) await this.jokerBuff(((buff + 1 + Math.floor(Math.random() * 3)) % 4) as JokerOutcome);
  }

  private async jokerBuff(buff: JokerOutcome) {
    const fx = this.fx;
    const tier = perkTier(this.cardLevel('joker'));
    if (buff === 4) {
      const cells = this.boardCells(() => true);
      fx.showCard?.('joker', { valid: true, cells }, true);
      fx.cardOutcome?.(t('g.jokerClear'));
      fx.jokerClear?.();
      fx.play('laugh');
      if (cells.length) {
        await fx.tween(320, () => {});
        await this.smash(cells, 0, t('g.jokerClear'), true);
        await this.openSpecials();
      }
      return;
    }
    if (buff === 0) {
      fx.banner(t('g.jokerMag'), 'combo');
      const cells = this.boardCells((b) => !b.mag && !b.gold && !b.fixed && !b.special && !b.stone);
      fx.showCard?.('joker', { valid: true, cells }, true);
      fx.cardOutcome?.(t('g.jokerMag'));
      const conv = cells.map(([x, y]) => this.board[y][x]!);
      for (const b of conv) b.mag = { d: 0, angle: 0 };
      await this.spin(conv);
      await this.cascade();
    } else if (buff === 1) {
      fx.banner(t('g.jokerBoom'), 'combo');
      const x = 1 + this.randInt(N - 2), y = 1 + this.randInt(N - 2);
      fx.showCard?.('joker', { valid: true, anchor: [x, y], cells: vortexArea(x, y, 1).concat([[x, y]]) }, true);
      fx.cardOutcome?.(t('g.jokerBoom'));
      await this.explode(x, y, 'JOKER BOMB');
      await this.cascade();
    } else if (buff === 2) {
      fx.banner(t('g.jokerGold'), 'combo');
      fx.showCard?.('joker', { valid: true, cells: [], slots: [0, 1, 2] }, true);
      fx.cardOutcome?.(t('g.jokerGold'));
      this.tray = [this.makePiece('dot0', { gold: true }), this.makePiece('dot0', { gold: true }), this.makePiece('dot0', { gold: true })];
    } else {
      // Lv4: 2배가 더 오래, Lv7: 3배
      const label = t(tier >= 2 ? 'g.jokerX3' : 'g.jokerX2', { n: JOKER_TURNS[tier] });
      fx.banner(label, 'overload');
      fx.showCard?.('joker', { valid: true, cells: [] }, true);
      fx.cardOutcome?.(label);
      this.mult = tier >= 2 ? 3 : 2;
      this.multTurns = JOKER_TURNS[tier];
    }
  }

  // 자기 폭풍 (1.8.0): 판 전체 자극 반전 펄스. 바늘이 모두 반대로 뒤집힌 채 한 번 판정하고,
  // 펄스가 지나가면 가장 가까운 자석을 따라 다시 정렬해 연쇄. 바늘이 하나도 없으면 일반 블록 몇 개를 먼저 바늘로 바꾼다
  private async storm() {
    const fx = this.fx;
    this.evlog.push('storm');
    fx.banner(t('g.storm'), 'overload');
    fx.play('whoosh');
    fx.pulse(0x5b8fe0, 0.5);
    fx.shake(5);
    const mags = this.allMagnets().filter((b) => !b.dying);
    if (!mags.length) {
      const plain: [number, number, Block][] = [];
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        const b = this.board[y][x];
        if (b && !b.mag && !b.gold && !b.fixed && !b.special && !b.dying && !b.stone) plain.push([x, y, b]);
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
    fx.showCard?.('storm', { valid: true, cells: this.boardCells((b) => mags.includes(b)) }, true);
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
    // 여러 칸을 움직이므로 모두 들어낸 뒤 한꺼번에 놓는다
    const moves = this.vortexMoves(cx, cy);
    const moved: [Block, number, number][] = moves.map(({ from: [x, y], to: [nx, ny] }) => [this.board[y][x]!, x - nx, y - ny]);
    for (const { from: [x, y] } of moves) this.board[y][x] = null;
    moves.forEach(({ to: [nx, ny] }, i) => { this.board[ny][nx] = moved[i][0]; });
    // 소용돌이처럼 휘어 들어온다: 남은 거리 벡터를 조금씩 돌린다
    await fx.tween(420, (p) => {
      const e = easeOut(p), a = (1 - e) * 0.9;
      for (const [b, dx, dy] of moved) {
        b.ox = (dx * Math.cos(a) - dy * Math.sin(a)) * (1 - e);
        b.oy = (dx * Math.sin(a) + dy * Math.cos(a)) * (1 - e);
        b.rot = Math.sin(p * Math.PI) * 1.1;
      }
    });
    for (const [b] of moved) { b.ox = b.oy = 0; b.rot = 0; }
    if (moved.length) { fx.play('land'); fx.shake(5); fx.burst(cx + 0.5, cy + 0.5, [0x7dffb0, 0xffffff, 0x26a345], 30, 1); }
    await this.cascade();
  }

  // 레이저: 고른 칸을 지나는 대각선 두 줄을 모두 부순다 (십자 폭탄의 X 자 판)
  laserCells(x: number, y: number): [number, number][] {
    return laserArea(x, y).filter(([xx, yy]) => this.board[yy][xx] && !this.board[yy][xx]!.dying);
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

  // 자력 전환: 고정 극의 N/S 를 모두 뒤집는다. 바늘은 옛 방향 그대로 한 번 판정한 뒤(같은 극끼리 밀림)
  // 새 자기장을 따라 다시 정렬하고 연쇄 (1.8.0 나침반 규칙)
  private async magnetizer() {
    const poles = this.boardCells((b) => !!b.fixed).map(([x, y]) => this.board[y][x]!);
    this.evlog.push('flip');
    this.fx.banner(t('g.flip'), 'combo');
    this.fx.play('snap');
    for (const b of poles) { b.fixed = b.fixed === 'N' ? 'S' : 'N'; b.flash = 1; }
    await this.fx.tween(220, (p) => { for (const b of poles) b.flash = 1 - p; });
    const stats: TurnStats = { clears: 0, attracts: 0, oob: 0, chain: 0 };
    await this.resolveMagnets(stats, false);
    await this.cascade(stats);
  }

  // 블록 몇 개를 부수는 연출 (망치·컬러 폭탄)
  private async smash(cells: [number, number][], pts: number, label: string, removeIce = false) {
    const blocks: (readonly [number, number, Block])[] = [];
    for (const [x, y] of cells) {
      const b = this.board[y][x];
      if (!b || b.dying) continue;
      const iced = b.ice > 0;
      if (iced) this.thaw(b, x, y);
      if (!iced || removeIce) blocks.push([x, y, b]);
    }
    for (const [x, y, b] of blocks) { b.dying = true; this.broke(b, x, y); }
    this.fx.play('shatter');
    this.fx.shake(6);
    for (const [x, y, b] of blocks) this.fx.burst(x + 0.5, y + 0.5, [this.fx.blockColor(b.color, b.gold), 0xffffff, GOLD_HEX], 14);
    await this.fx.tween(240, (p) => { for (const [, , b] of blocks) { b.flash = 1 - p; b.scale = 1 - easeOut(p); } });
    for (const [x, y, b] of blocks) if (this.board[y][x] === b) this.board[y][x] = null;
    const [x0, y0] = cells[0];
    if (pts > 0) this.addScore(pts, { x: x0 + 0.5, y: y0, color: 0xffffff, label });
  }

  // 망치가 부수는 칸 (레벨에 따라 넓어진다). 고른 칸이 맨 앞
  hammerCells(x: number, y: number): [number, number][] {
    return hammerArea(x, y, this.cardLevel('hammer')).filter(([xx, yy]) => (xx === x && yy === y) || this.board[yy][xx]);
  }

  private matchingColor(x: number, y: number): BoardCell[] {
    const target = this.board[y][x];
    return target ? this.boardCells((b) => b.color === target.color && b.gold === target.gold && b.stone === target.stone) : [];
  }

  private boardCells(matches: (b: Block) => boolean): BoardCell[] {
    const cells: BoardCell[] = [];
    this.board.forEach((row, y) => row.forEach((b, x) => { if (b && matches(b)) cells.push([x, y]); }));
    return cells;
  }

  private gravityMoves(): CardMove[] {
    const moves: CardMove[] = [];
    for (let x = 0; x < N; x++) {
      let floor = N - 1;
      for (let y = N - 1; y >= 0; y--) {
        const b = this.board[y][x];
        if (!b) continue;
        if (b.chain) { floor = y - 1; continue; }
        if (y !== floor) moves.push({ from: [x, y], to: [x, floor] });
        floor--;
      }
    }
    return moves;
  }

  // 1.9.0: 한 칸만 당기던 것은 막히면 거의 안 움직여서, 빈칸이 없을 때까지 여러 번 당긴다.
  // 대각선이 막히면 가로·세로로 돌아서라도 가운데에 가까워진다. 가운데 칸도 채운다. 돌·사슬은 그대로
  private vortexMoves(cx: number, cy: number): CardMove[] {
    const occupied = this.board.map((row) => row.slice());
    const from = new Map<Block, BoardCell>();
    const cheb = (x: number, y: number) => Math.max(Math.abs(x - cx), Math.abs(y - cy));
    const manh = (x: number, y: number) => Math.abs(x - cx) + Math.abs(y - cy);
    const area: BoardCell[] = [[cx, cy], ...vortexArea(cx, cy)];
    for (let pass = 0; pass < VORTEX_R * 3; pass++) {
      let moved = false;
      for (const [x, y] of area) {
        const b = occupied[y][x];
        if (!b || b.dying || b.chain || b.stone || (x === cx && y === cy)) continue;
        const sx = Math.sign(cx - x), sy = Math.sign(cy - y);
        const steps: BoardCell[] = [[x + sx, y + sy]];
        if (sx && sy) steps.push(...(Math.abs(cx - x) >= Math.abs(cy - y) ? [[x + sx, y], [x, y + sy]] : [[x, y + sy], [x + sx, y]]) as BoardCell[]);
        const step = steps.find(([nx, ny]) => !occupied[ny][nx]
          && (cheb(nx, ny) < cheb(x, y) || (cheb(nx, ny) === cheb(x, y) && manh(nx, ny) < manh(x, y))));
        if (!step) continue;
        if (!from.has(b)) from.set(b, [x, y]);
        occupied[step[1]][step[0]] = b;
        occupied[y][x] = null;
        moved = true;
      }
      if (!moved) break;
    }
    const moves: CardMove[] = [];
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const b = occupied[y][x], src = b && from.get(b);
      if (src && (src[0] !== x || src[1] !== y)) moves.push({ from: src, to: [x, y] });
    }
    return moves;
  }

  previewCard(type: CardType, anchor?: BoardCell, lines?: SelectMode['lines'], slot?: number): CardPreview {
    const [x, y] = anchor ?? [-1, -1];
    const block = this.board[y]?.[x], valid = true;
    switch (type) {
      case 'bomb': return { valid, anchor, cells: (lines ?? []).flatMap(({ axis, idx }) => selectedLine(axis, idx)) };
      case 'cross': return { valid: !!anchor, anchor, cells: anchor ? [...selectedLine('row', y), ...selectedLine('col', x)] : [] };
      case 'hammer': return { valid: !!block, anchor, cells: anchor ? hammerArea(x, y, this.cardLevel(type)) : [] };
      case 'color': return { valid: !!block, anchor, cells: block ? this.matchingColor(x, y) : [] };
      case 'vortex': return { valid: !!anchor, anchor, cells: anchor ? [anchor, ...vortexArea(x, y)] : [], moves: anchor ? this.vortexMoves(x, y) : [] };
      case 'laser': return { valid: !!anchor, anchor, cells: anchor ? laserArea(x, y) : [] };
      case 'magnetize': {
        if (!anchor) return { valid: false, cells: [] };
        const cells = this.magnetizeCells(x, y);
        const sim = this.board.map((r) => r.map((b) => (b && !b.dying ? cloneBlock(b) : null)));
        // 새 바늘은 무작위로 돈다: 전자석을 따라갈 바늘만 방향을 알 수 있다
        const moves: CardMove[] = [];
        for (const [cx, cy] of cells) {
          const { d, src } = compassDir(sim, cx, cy, 0);
          if (src) { sim[cy][cx]!.mag = { d, angle: d * Math.PI / 4 }; moves.push({ from: [cx, cy], to: src }); }
        }
        return { valid: true, anchor, cells, moves, bombs: this.attractPairsOn(sim).flat() };
      }
      case 'electro': {
        const ok = !!block && !block.stone;
        if (!anchor || !ok) return { valid: false, anchor, cells: anchor ? [anchor] : [] };
        const sim = this.board.map((r) => r.map((b) => (b && !b.dying ? cloneBlock(b) : null)));
        Object.assign(sim[y][x]!, { fixed: 'S' as Pole, mag: null, special: null, strong: true });
        const near = this.boardCells((b) => !!b.mag).filter(([xx, yy]) => !(xx === x && yy === y) && Math.max(Math.abs(xx - x), Math.abs(yy - y)) <= COMPASS.strongReach);
        for (let yy = 0; yy < N; yy++) for (let xx = 0; xx < N; xx++) {
          const b = sim[yy][xx];
          if (b?.mag) { const { d } = compassDir(sim, xx, yy, b.mag.d); b.mag = { d, angle: d * Math.PI / 4 }; }
        }
        return { valid: true, anchor, cells: [anchor, ...near], moves: near.map((from) => ({ from, to: anchor })), bombs: this.attractPairsOn(sim).flat() };
      }
      case 'fission': return { valid: !!block && !block.stone, anchor, cells: this.fissionLayers(x, y).flat() };
      case 'tunnel': {
        const spot = anchor && this.tunnelSpot(x, y);
        return spot && anchor ? { valid, anchor, cells: [anchor, spot], moves: [{ from: anchor, to: spot }] } : { valid: false, anchor, cells: anchor ? [anchor] : [] };
      }
      case 'copy': {
        const spot = (block?.mag || block?.fixed) && this.copySpot(x, y);
        return spot && anchor ? { valid, anchor, cells: [anchor, spot], moves: [{ from: anchor, to: spot }] } : { valid: false, anchor, cells: [] };
      }
      case 'rotate': return { valid, cells: [], slots: slot === undefined ? this.tray.flatMap((p, i) => p ? [i] : []) : [slot] };
      case 'reroll': return { valid, cells: [], slots: [0, 1, 2] };
      case 'gravity': {
        const moves = this.gravityMoves();
        return { valid, cells: moves.flatMap(({ from, to }) => [from, to]), moves };
      }
      case 'magnet': return { valid, cells: this.boardCells((b) => !!(b.mag || b.fixed)) };
      case 'storm': {
        const cells = this.boardCells((b) => !!b.mag && !b.dying);
        return { valid, cells: cells.length ? cells : this.boardCells((b) => !b.gold && !b.fixed && !b.special && !b.dying && !b.stone) };
      }
      case 'thaw': return { valid, cells: this.boardCells((b) => !!b.ice) };
      case 'freeze': return { valid, cells: this.boardCells((b) => !!b.fuse), timer: this.mode === 'time' || !!this.stage?.boss };
      case 'joker': return { valid, cells: [] };
    }
  }

  // 칸·줄을 고르는 카드: 보드 정리 폭탄(줄 2개), 십자 폭탄·망치·컬러 폭탄·소용돌이·레이저(칸 1개)
  setSelectAxis(axis: 'row' | 'col') { if (this.selectMode) { this.selectMode.axis = axis; this.fx.handChanged(); } }

  selectAt(x: number, y: number) {
    const s = this.selectMode;
    if (!s || this.busy || !inb(x, y) || s.kind === 'piece') return;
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
    this.cardTurn(cardIndex, this.previewCard('bomb', [x, y], lines), async () => {
      this.fx.banner(t('g.bombAll'), 'overload');
      this.fx.play('boom');
      this.fx.buzz(true);
      this.fx.shake(10);
      await this.clearLines(lines.filter((l) => l.axis === 'row').map((l) => l.idx), lines.filter((l) => l.axis === 'col').map((l) => l.idx), { scoring: 'flat' });
      await this.spin(this.allMagnets().filter((b) => !b.dying));
      await this.cascade();
    });
  }

  private selectCellAt(s: SelectMode, x: number, y: number) {
    const { cardIndex, type } = s;
    const target = this.board[y][x];
    if ((type === 'hammer' || type === 'color') && !target) { this.fx.banner(t('g.empty'), 'info'); return; }
    if ((type === 'electro' || type === 'fission' || type === 'tunnel') && (!target || target.stone || (type === 'tunnel' && target.chain))) {
      this.fx.banner(t('g.needBlock'), 'info'); return;
    }
    if (type === 'tunnel') {
      const spot = this.tunnelSpot(x, y);
      if (!spot) { this.fx.banner(t('g.tunnelNone'), 'info'); return; }
      this.selectMode = null;
      this.cardTurn(cardIndex, this.previewCard(type, [x, y]), async () => { await this.tunnel(x, y, spot); await this.cascade(); });
      return;
    }
    if (type === 'copy') {
      if (!target || !(target.mag || target.fixed)) { this.fx.banner(t('g.copyNeed'), 'info'); return; }
      const spot = this.copySpot(x, y);
      if (!spot) { this.fx.banner(t('g.copyRoom'), 'info'); return; }
      this.selectMode = null;
      this.cardTurn(cardIndex, this.previewCard(type, [x, y]), () => this.copyMagnet(target, spot[0], spot[1]));
      return;
    }
    this.selectMode = null;
    this.cardTurn(cardIndex, this.previewCard(type, [x, y]), async () => {
      if (type === 'cross') {
        this.fx.banner(t('card.cross') + '!', 'overload');
        this.fx.play('boom');
        this.fx.buzz(true);
        this.fx.shake(10);
        await this.clearLines([y], [x], { scoring: 'flat' });
        await this.spin(this.allMagnets().filter((b) => !b.dying));
      } else if (type === 'vortex') {
        await this.vortex(x, y);
        return;
      } else if (type === 'laser') {
        await this.laser(x, y);
      } else if (type === 'magnetize') {
        await this.magnetize(x, y);
      } else if (type === 'electro') {
        await this.electro(x, y);
      } else if (type === 'fission') {
        await this.fission(x, y);
      } else if (type === 'hammer') {
        this.fx.banner(t('g.hammerHit'), 'combo');
        const cells = this.hammerCells(x, y);
        await this.smash(cells, SCORE.hammer * cells.length, t('g.hammer'));
      } else {
        const same = this.matchingColor(x, y);
        this.fx.banner(t('g.colorBomb', { n: same.length }), 'overload');
        await this.smash(same, SCORE.colorBlock * same.length, t('g.colorLabel', { n: same.length }));
      }
      await this.cascade();
    });
  }

  // ── 과학 카드 (1.8.0) ──
  // 자화: 자석 곁의 쇠붙이가 자석이 되듯, 고른 칸 둘레 3x3 의 일반 블록이 바늘 자석이 된다. 이어지는 연쇄에서 곧바로 정렬
  magnetizeCells(cx: number, cy: number): BoardCell[] {
    const out: BoardCell[] = [];
    for (let y = cy - MAGNETIZE_R; y <= cy + MAGNETIZE_R; y++) for (let x = cx - MAGNETIZE_R; x <= cx + MAGNETIZE_R; x++) {
      const b = inb(x, y) ? this.board[y][x] : null;
      if (b && !b.mag && !b.fixed && !b.gold && !b.special && !b.stone && !b.dying) out.push([x, y]);
    }
    return out;
  }
  private async magnetize(cx: number, cy: number) {
    const fx = this.fx, cells = this.magnetizeCells(cx, cy);
    this.evlog.push('magnetize');
    fx.banner(t('g.magnetize', { n: cells.length }), 'combo');
    fx.play('snap');
    fx.pulse(0x5b8fe0, 0.4);
    fx.ring(cx + 0.5, cy + 0.5, MAGNETIZE_R + 0.9, 0x9fc3ff);
    const made = cells.map(([x, y]) => {
      const b = this.board[y][x]!;
      b.mag = { d: 0, angle: 0 };
      fx.burst(x + 0.5, y + 0.5, [0x5b8fe0, 0xef5a68, 0xffffff], 10, 0.7);
      return b;
    });
    await fx.tween(220, (p) => { for (const b of made) { b.flash = 1 - p; b.scale = 1 + 0.15 * Math.sin(p * Math.PI); } });
    for (const b of made) { b.flash = 0; b.scale = 1; }
    await this.spin(made);
  }

  // 전자석: 코일에 전류가 흐르면 강한 자석이 된다. 고른 블록이 강한 S 극이 되고, 둘레 2칸 안의 바늘은 모두 이쪽을 본다
  private async electro(x: number, y: number) {
    const fx = this.fx, b = this.board[y][x]!;
    this.evlog.push('electro');
    Object.assign(b, { fixed: 'S' as Pole, mag: null, special: null, strong: true, flash: 1 });
    fx.banner(t('g.electro'), 'overload');
    fx.play('snap');
    fx.buzz();
    fx.pulse(0xffdf51, 0.45);
    fx.ring(x + 0.5, y + 0.5, COMPASS.strongReach + 0.9, 0xffdf51);
    fx.ring(x + 0.5, y + 0.5, 1.1, 0xffffff);
    fx.burst(x + 0.5, y + 0.5, [0xffdf51, 0x5b8fe0, 0xffffff], 24, 1);
    await fx.tween(220, (p) => { b.flash = 1 - p; });
  }

  // 핵분열 연쇄 반응: 고른 블록과 같은 색으로 상하좌우가 이어진 덩어리가 고른 칸에서부터 차례로 터진다.
  // 덩어리가 클수록 블록당 점수가 오른다. 반환: 퍼져 나가는 차례(층)별 칸
  fissionLayers(x: number, y: number): BoardCell[][] {
    const target = this.board[y]?.[x];
    if (!target || target.stone || target.dying) return [];
    const same = (b: Block | null) => !!b && !b.dying && !b.stone && b.color === target.color && b.gold === target.gold;
    const seen = new Set([y * N + x]);
    const layers: BoardCell[][] = [[[x, y]]];
    for (;;) {
      const next: BoardCell[] = [];
      for (const [cx, cy] of layers[layers.length - 1]) for (const dir of [0, 2, 4, 6]) {
        const nx = cx + DIRS[dir][0], ny = cy + DIRS[dir][1];
        if (!inb(nx, ny) || seen.has(ny * N + nx) || !same(this.board[ny][nx])) continue;
        seen.add(ny * N + nx);
        next.push([nx, ny]);
      }
      if (!next.length) return layers;
      layers.push(next);
    }
  }
  private async fission(x: number, y: number) {
    const fx = this.fx, layers = this.fissionLayers(x, y);
    const n = layers.flat().length;
    this.evlog.push('fission');
    fx.banner(t('g.fission', { n }), 'overload');
    fx.buzz(true);
    fx.flash(0.35);
    const blasts: Promise<void>[] = [];
    for (const [k, layer] of layers.entries()) {
      for (const [cx, cy] of layer) {
        fx.ring(cx + 0.5, cy + 0.5, 1, k ? 0x9dff81 : 0xffffff);
        fx.burst(cx + 0.5, cy + 0.5, [0x9dff81, 0xffdf51, 0xffffff], 8, 0.6);
      }
      if (k === 0) fx.play('boom');
      fx.shake(Math.min(12, 3 + k * 2));
      blasts.push(this.smash(layer, 0, ''));
      if (k < layers.length - 1) await fx.tween(FISSION.waveMs, () => {});
    }
    await Promise.all(blasts);
    const per = Math.min(FISSION.max, FISSION.base + FISSION.step * (n - 1));
    this.addScore(per * n, { x: x + 0.5, y, color: 0x9dff81, label: t('g.fissionLabel', { n }) });
  }

  // 양자 터널링: 고른 블록이 막힌 블록을 뚫고 같은 가로·세로줄의 빈칸으로 순간 이동한다.
  // 고르는 순서: 줄을 가장 많이 완성하는 칸 → 블록을 뚫고 지나가는 칸 → 가까운 칸 → 위·오른쪽·아래·왼쪽
  tunnelSpot(x: number, y: number): BoardCell | null {
    const b = this.board[y]?.[x];
    if (!b || b.stone || b.chain || b.dying) return null;
    const filled = this.board.map((r) => r.map((c) => !!c && !c.dying));
    filled[y][x] = false;
    let best: { at: BoardCell; key: number[] } | null = null;
    for (const [rank, dir] of [0, 2, 4, 6].entries()) {
      const [dx, dy] = DIRS[dir];
      let through = 0;
      for (let k = 1; inb(x + dx * k, y + dy * k); k++) {
        const nx = x + dx * k, ny = y + dy * k;
        if (filled[ny][nx]) { through++; continue; }
        filled[ny][nx] = true;
        const lines = Number(filled[ny].every(Boolean)) + Number(filled.every((r) => r[nx]));
        filled[ny][nx] = false;
        const key = [lines, through ? 1 : 0, -k, -rank];
        if (!best || lexBetter(key, best.key)) best = { at: [nx, ny], key };
      }
    }
    return best?.at ?? null;
  }
  private async tunnel(x: number, y: number, [tx, ty]: BoardCell) {
    const fx = this.fx, b = this.board[y][x]!;
    this.evlog.push('tunnel');
    fx.banner(t('g.tunnel'), 'overload');
    fx.play('whoosh');
    fx.pulse(0xb9a6ff, 0.4);
    fx.burst(x + 0.5, y + 0.5, [0xb9a6ff, 0xffffff], 14, 0.7);
    await fx.tween(160, (p) => { b.scale = 1 - easeOut(p); b.flash = p; });
    this.board[y][x] = null;
    this.board[ty][tx] = b;
    fx.ring(tx + 0.5, ty + 0.5, 1.2, 0xb9a6ff);
    fx.burst(tx + 0.5, ty + 0.5, [0xb9a6ff, 0xffffff, GOLD_HEX], 18, 0.8);
    fx.play('land');
    await fx.tween(200, (p) => { b.scale = easeOut(p); b.flash = 1 - p; });
    b.scale = 1; b.flash = 0;
  }

  // 자석 복사: 고른 자석과 똑같은 블록을 빈 이웃 칸에 하나 더 (상하좌우 먼저, 그다음 대각선)
  copySpot(x: number, y: number): [number, number] | null {
    for (const dir of [0, 2, 4, 6, 1, 3, 5, 7]) {
      const nx = x + DIRS[dir][0], ny = y + DIRS[dir][1];
      if (inb(nx, ny) && !this.board[ny][nx]) return [nx, ny];
    }
    return null;
  }
  private async copyMagnet(src: Block, x: number, y: number) {
    const b = this.newBlock(src.color, src.gold, src.mag ? src.mag.d : null, src.fixed);
    b.scale = 0;
    this.board[y][x] = b;
    this.fx.banner(t('g.copy'), 'combo');
    this.fx.play('snap');
    this.fx.ring(x + 0.5, y + 0.5, 1.1, src.fixed === 'S' ? S_COL : N_COL);
    await this.fx.tween(220, (p) => { b.scale = easeOut(p); b.flash = 1 - p; });
    b.scale = 1;
    await this.cascade();
  }

  // 보관 칸: 트레이 블록 하나를 넣어 두고 나중에 꺼내 쓴다. 이미 있으면 서로 바꾼다
  canStash() { return this.mode !== 'tutorial' && !this.over && !this.timeUp && !this.selectMode; }
  stash(slot: number) {
    const p = this.tray[slot];
    if (!p || !this.canStash()) return false;
    this.tray[slot] = this.hold;
    this.hold = p;
    this.fx.play('pick');
    this.fx.handChanged();
    if (!this.busy) this.checkStuck();
    return true;
  }

  // 되돌리기: 판마다 정해진 횟수만큼, 마지막으로 놓은 블록을 그 직전 판으로
  canUndo() { return this.undoLeft > 0 && !!this.snap && !this.busy && !this.over && !this.selectMode; }
  undo() {
    if (!this.canUndo()) return false;
    const s = this.snap!;
    this.snap = null;
    this.undoLeft--;
    this.board = s.board.map((r) => r.map((b) => (b ? cloneBlock(b) : null)));
    this.tray = s.tray.map((p) => (p ? clonePiece(p) : null));
    this.hold = s.hold ? clonePiece(s.hold) : null;
    this.marks = s.marks.map((r) => [...r]);
    this.hand = [...s.hand];
    this.cardBag = [...s.cardBag];
    this.reliefDrought = s.reliefDrought;
    this.rewardState = s.rewardState;
    this.runStats = { ...s.runStats };
    Object.assign(this, s.nums);
    this.fx.play('back');
    this.fx.banner(t('g.undo'), 'info');
    this.fx.statsChanged();
    this.fx.handChanged();
    return true;
  }
  private snapshot(): Snapshot {
    const { score, best, combo, mult, multTurns, fever, feverMs, piecesLeft, bossIn, bossStep } = this;
    return {
      board: this.board.map((r) => r.map((b) => (b && !b.dying ? cloneBlock(b) : null))),
      tray: this.tray.map((p) => (p ? clonePiece(p) : null)), hold: this.hold ? clonePiece(this.hold) : null,
      marks: this.marks.map((r) => [...r]), hand: [...this.hand], runStats: { ...this.runStats },
      cardBag: [...this.cardBag], reliefDrought: this.reliefDrought, rewardState: this.rewardState,
      nums: { score, best, combo, mult, multTurns, fever, feverMs, piecesLeft, bossIn, bossStep },
    };
  }

  // 힌트: 트레이·보관 칸의 블록을 놓을 수 있는 모든 자리를 점수로 매겨 가장 좋은 수 하나
  hintMove(): Move | null {
    let best: Move | null = null, bestV = -Infinity;
    const pieces: [number, Piece | null][] = [[0, this.tray[0]], [1, this.tray[1]], [2, this.tray[2]], [HOLD, this.hold]];
    for (const [slot, p] of pieces) {
      if (!p) continue;
      for (let gy = 0; gy <= N - p.h; gy++) for (let gx = 0; gx <= N - p.w; gx++) {
        if (!this.fits(p, gx, gy)) continue;
        const v = this.rateMove(p, gx, gy);
        if (v > bestV) { bestV = v; best = { slot, gx, gy }; }
      }
    }
    return best;
  }
  private rateMove(p: Piece, gx: number, gy: number) {
    const filled = this.board.map((r) => r.map(Boolean));
    const at = new Map<number, PieceCell>();
    for (const c of p.cells) { filled[gy + c.y][gx + c.x] = true; at.set((gy + c.y) * N + gx + c.x, c); }
    let v = 0;
    const lineCells: [number, number][] = [];
    for (let y = 0; y < N; y++) if (filled[y].every(Boolean)) { v += 100; for (let x = 0; x < N; x++) lineCells.push([x, y]); }
    for (let x = 0; x < N; x++) if (filled.every((r) => r[x])) { v += 100; for (let y = 0; y < N; y++) lineCells.push([x, y]); }
    for (const [x, y] of lineCells) {
      const b = this.board[y][x];
      if (!b) continue;
      if (this.marks[y][x]) v += 30;
      if (b.ice) v += 18;
      if (b.fuse) v += 40 / b.fuse;
      if (b.color === this.goalColor && !b.gold) v += 14;
    }
    for (const [k, c] of at) {
      const x = k % N, y = (k - x) / N;
      for (let dir = 0; dir < 8; dir++) {
        const nx = x + DIRS[dir][0], ny = y + DIRS[dir][1];
        if (!inb(nx, ny)) { if (dir % 2 === 0) v += 2; continue; }
        if (dir % 2 === 0 && filled[ny][nx]) v += 3;
        const o = this.board[ny][nx];
        if (!c.fixed || !o) continue;
        const op = this.facingPole(o, (dir + 4) % 8);
        if (op) v += op === c.fixed ? 12 : 70;
      }
    }
    // 사방이 막힌 빈칸이 생기면 감점
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      if (filled[y][x]) continue;
      if ([[0, -1], [1, 0], [0, 1], [-1, 0]].every(([dx, dy]) => !inb(x + dx, y + dy) || filled[y + dy][x + dx])) v -= 9;
    }
    return v;
  }

  // 중간 저장용 직렬화·복원 (앱·탭을 날려도 진행 중인 판을 그대로 이어서 플레이)
  exportState(): SavedLogic {
    const { score, best, combo, mult, multTurns, fever, feverMs, frozenMs, timeLeft, timeUp, piecesLeft, bossIn, bossStep, fuseBlown, undoLeft, dry, uid, revived, marksTotal, reliefDrought, rewardState, rngState } = this;
    return {
      v: 1,
      mode: this.mode === 'tutorial' ? 'normal' : this.mode,
      board: this.board.map((r) => r.map((b) => (b && !b.dying ? cloneBlock(b) : null))),
      tray: this.tray.map((p) => (p ? clonePiece(p) : null)),
      hold: this.hold ? clonePiece(this.hold) : null,
      marks: this.marks.map((r) => [...r]),
      marksTotal,
      hand: [...this.hand],
      cardBag: [...this.cardBag],
      reliefDrought, rewardState, rngState,
      score, best, combo, mult, multTurns,
      piecesLeft: Number.isFinite(piecesLeft) ? piecesLeft : null,
      revived, fever, feverMs, frozenMs, timeLeft, timeUp,
      runStats: { ...this.runStats },
      bossIn, bossStep, fuseBlown, undoLeft, dry, uid,
      snap: this.snap ? {
        ...this.snap,
        board: this.snap.board.map((r) => r.map((b) => (b ? cloneBlock(b) : null))),
        tray: this.snap.tray.map((p) => (p ? clonePiece(p) : null)),
        hold: this.snap.hold ? clonePiece(this.snap.hold) : null,
        marks: this.snap.marks.map((r) => [...r]),
        hand: [...this.snap.hand],
        cardBag: [...this.snap.cardBag],
        runStats: { ...this.snap.runStats },
        nums: { ...this.snap.nums, piecesLeft: Number.isFinite(this.snap.nums.piecesLeft) ? this.snap.nums.piecesLeft : null },
      } : null,
    };
  }

  restoreState(s: SavedLogic, best: number, stage: StageDef | null = null, rule: WeeklyRule | null = null): boolean {
    if (!s || s.v !== 1 || !Array.isArray(s.board) || s.board.length !== N || !Array.isArray(s.tray) || s.tray.length !== 3) return false;
    if (!Array.isArray(s.marks) || s.marks.length !== N || !Array.isArray(s.hand) || !Array.isArray(s.cardBag)) return false;
    if (s.mode === 'stage' && !stage) return false;
    if (s.mode === 'weekly' && !rule) return false;
    const validCard = (c: unknown): c is CardType => typeof c === 'string' && c in CARD_INFO;
    const validPiece = (p: unknown): p is Piece => {
      if (!p || typeof p !== 'object') return false;
      const o = p as Piece;
      return typeof o.key === 'string' && Number.isFinite(o.w) && o.w > 0 && Number.isFinite(o.h) && o.h > 0
        && typeof o.color === 'number' && Array.isArray(o.cells) && o.cells.length > 0
        && o.cells.every((c) => c && Number.isFinite(c.x) && Number.isFinite(c.y));
    };
    const validBoard = (grid: unknown): (Block | null)[][] | null => {
      if (!Array.isArray(grid) || grid.length !== N) return null;
      const out: (Block | null)[][] = [];
      for (const row of grid) {
        if (!Array.isArray(row) || row.length !== N) return null;
        const r: (Block | null)[] = [];
        for (const cell of row) {
          if (cell == null) { r.push(null); continue; }
          if (typeof cell !== 'object' || typeof (cell as Block).color !== 'number') return null;
          const b = cloneBlock(cell as Block);
          if (b.mag) b.mag.angle = b.mag.d * Math.PI / 4;
          r.push(b);
        }
        out.push(r);
      }
      return out;
    };
    const board = validBoard(s.board);
    if (!board) return false;
    const tray: (Piece | null)[] = [];
    for (const p of s.tray) {
      if (p == null) { tray.push(null); continue; }
      if (!validPiece(p)) return false;
      tray.push(clonePiece(p));
    }
    if (s.hold != null && !validPiece(s.hold)) return false;
    const marks: boolean[][] = [];
    let marksTotal = 0;
    for (const row of s.marks) {
      if (!Array.isArray(row) || row.length !== N) return false;
      const r = row.map(Boolean);
      for (const on of r) if (on) marksTotal++;
      marks.push(r);
    }
    const fin = (v: unknown, d = 0) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : d);
    const toPiecesLeft = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.floor(v)) : Infinity);
    const cleanStats = (rs: unknown): RunStats => {
      const base = MagnetGame.emptyStats();
      if (!rs || typeof rs !== 'object') return base;
      for (const k of Object.keys(base) as (keyof RunStats)[]) base[k] = fin((rs as Record<string, unknown>)[k], 0);
      return base;
    };

    this.mode = s.mode;
    this.stage = s.mode === 'stage' ? stage : null;
    this.rule = s.mode === 'weekly' ? rule : null;
    this.stageWon = false;
    this.busy = false;
    this.over = false;
    this.selectMode = null;
    this.spinning = 0;
    this.spinTo = null;
    this.queue = [];
    this.specialQ = [];
    this.evlog.length = 0;
    this.boost = 1;

    this.board = board;
    this.tray = tray;
    this.hold = s.hold ? clonePiece(s.hold) : null;
    this.marks = marks;
    this.marksTotal = Math.max(marksTotal, fin(s.marksTotal, marksTotal));
    this.hand = s.hand.filter(validCard).slice(0, this.handLimit());
    this.cardBag = s.cardBag.filter((c): c is CardType | null => c === null || validCard(c));
    this.reliefDrought = fin(s.reliefDrought, CARD_BAG.length - 1);
    this.rewardState = (typeof s.rewardState === 'number' && Number.isFinite(s.rewardState) ? s.rewardState : Date.now()) >>> 0;
    this.rngState = (typeof s.rngState === 'number' && Number.isFinite(s.rngState) ? s.rngState : Date.now()) >>> 0;
    this.score = fin(s.score, 0);
    this.best = Math.max(best, fin(s.best, 0), this.score);
    this.combo = fin(s.combo, 0);
    this.mult = Math.max(1, fin(s.mult, 1));
    this.multTurns = fin(s.multTurns, 0);
    this.piecesLeft = toPiecesLeft(s.piecesLeft);
    this.revived = !!s.revived;
    this.fever = Math.min(FEVER.max, fin(s.fever, 0));
    this.feverMs = fin(s.feverMs, 0);
    this.frozenMs = fin(s.frozenMs, 0);
    this.timeLeft = fin(s.timeLeft, s.mode === 'time' ? TIME_ATTACK.ms : 0);
    this.timeUp = !!s.timeUp && s.mode === 'time' && this.timeLeft <= 0;
    this.runStats = cleanStats(s.runStats);
    this.bossIn = fin(s.bossIn, 0);
    this.bossStep = fin(s.bossStep, 0);
    this.fuseBlown = !!s.fuseBlown;
    this.undoLeft = fin(s.undoLeft, 0);
    this.dry = fin(s.dry, 0);
    let maxId = fin(s.uid, 0);
    for (const r of this.board) for (const b of r) if (b && b.id > maxId) maxId = b.id;
    this.uid = maxId;

    this.snap = null;
    if (s.snap && typeof s.snap === 'object') {
      const sb = validBoard(s.snap.board);
      if (sb && Array.isArray(s.snap.tray) && s.snap.tray.length === 3 && s.snap.tray.every((p) => p == null || validPiece(p))
        && (s.snap.hold == null || validPiece(s.snap.hold)) && Array.isArray(s.snap.marks) && s.snap.marks.length === N
        && s.snap.marks.every((r) => Array.isArray(r) && r.length === N)) {
        for (const r of sb) for (const b of r) if (b && b.id > this.uid) this.uid = b.id;
        const n = s.snap.nums;
        this.snap = {
          board: sb,
          tray: s.snap.tray.map((p) => (p ? clonePiece(p) : null)),
          hold: s.snap.hold ? clonePiece(s.snap.hold) : null,
          marks: s.snap.marks.map((r) => r.map(Boolean)),
          hand: Array.isArray(s.snap.hand) ? s.snap.hand.filter(validCard) : [],
          cardBag: Array.isArray(s.snap.cardBag) ? s.snap.cardBag.filter((c): c is CardType | null => c === null || validCard(c)) : [],
          reliefDrought: fin(s.snap.reliefDrought, 0),
          rewardState: (typeof s.snap.rewardState === 'number' ? s.snap.rewardState : this.rewardState) >>> 0,
          runStats: cleanStats(s.snap.runStats),
          nums: {
            score: fin(n?.score, 0), best: fin(n?.best, this.best), combo: fin(n?.combo, 0),
            mult: Math.max(1, fin(n?.mult, 1)), multTurns: fin(n?.multTurns, 0),
            fever: Math.min(FEVER.max, fin(n?.fever, 0)), feverMs: fin(n?.feverMs, 0),
            piecesLeft: toPiecesLeft(n?.piecesLeft), bossIn: fin(n?.bossIn, 0), bossStep: fin(n?.bossStep, 0),
          },
        };
      }
    }
    return true;
  }
}

export interface SavedLogic {
  v: 1;
  mode: Exclude<Mode, 'tutorial'>;
  board: (Block | null)[][];
  tray: (Piece | null)[];
  hold: Piece | null;
  marks: boolean[][];
  marksTotal: number;
  hand: CardType[];
  cardBag: (CardType | null)[];
  reliefDrought: number;
  rewardState: number;
  rngState: number;
  score: number; best: number; combo: number; mult: number; multTurns: number;
  piecesLeft: number | null;
  revived: boolean;
  fever: number; feverMs: number; frozenMs: number; timeLeft: number; timeUp: boolean;
  runStats: RunStats;
  bossIn: number; bossStep: number; fuseBlown: boolean;
  undoLeft: number; dry: number; uid: number;
  snap: (Omit<Snapshot, 'nums'> & { nums: Omit<Snapshot['nums'], 'piecesLeft'> & { piecesLeft: number | null } }) | null;
}

interface Snapshot {
  cardBag: (CardType | null)[]; reliefDrought: number; rewardState: number;
  board: (Block | null)[][]; tray: (Piece | null)[]; hold: Piece | null; marks: boolean[][]; hand: CardType[]; runStats: RunStats;
  nums: Pick<MagnetGame, 'score' | 'best' | 'combo' | 'mult' | 'multTurns' | 'fever' | 'feverMs' | 'piecesLeft' | 'bossIn'> & { bossStep: number };
}
const cloneBlock = (b: Block): Block => ({ ...b, mag: b.mag ? { ...b.mag } : null, ox: 0, oy: 0, scale: 1, flash: 0, sx: 1, sy: 1, rot: 0, dying: false });
const clonePiece = (p: Piece): Piece => ({ ...p, cells: p.cells.map((c) => ({ ...c })) });
