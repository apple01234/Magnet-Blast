// 스테이지 모드: 퍼즐 100개 (1~30 은 손으로 짠 판, 31~100 은 장애물 챕터). 정해진 블록 수 안에 목표를 채우면 성공.
// 별: 1개 = 성공, 2·3개 = 블록을 stars[0]·stars[1] 개 이상 남기고 성공.
// 시드가 고정이라 매번 같은 블록 순서로 시작한다 (자석이 도는 결과는 놓는 순서에 따라 달라진다).
import type { RunStats } from './logic';
import type { CardType } from './data';
import { t, lang, type Key } from './i18n';
import { mulberry32 } from './rng';
import { profile } from './save';

export type GoalKind = 'score' | 'lines' | 'bombs' | 'shatter' | 'chests' | 'combo' | 'allClear' | 'prisms'
  | 'color' | 'ice' | 'marks' | 'boss' | 'stones' | 'defuse';
export type BossAct = 'stone' | 'ice' | 'chain' | 'timer' | 'flip';
export interface BossDef { id: 'golem' | 'witch' | 'warden' | 'tyrant'; every: number; acts: BossAct[] }
export interface StageDef {
  id: number;
  seed: number;
  pieces: number; // 놓을 수 있는 블록 수
  goal: { kind: GoalKind; n: number; color?: number }; // color: 'color' 목표의 색 번호
  stars: [number, number]; // ★★ / ★★★ 에 필요한 남은 블록 수
  // 처음 판: 8줄 × 8글자. '.' 빈칸, '#' 일반(0번 색), 'B' 일반(4번 색), 'a'~'h' 0~7번 색, 'G' 황금,
  // '0'~'7' 회전 자석(N극 방향), 'n'/'s' 고정 극, 'C' 보물상자, 'P' 프리즘, 'X' 돌, 'W' 페인트, 'Z' 번개
  board?: string[];
  // board 위에 겹치는 칸 성질: 'i' 얼음, 'k' 사슬, 'm' 바닥 표시, '1'~'9' 시한폭탄(남은 턴)
  layer?: string[];
  drop?: { ice?: number; paint?: number; bolt?: number }; // 새 블록: 얼음 칸 확률, 특수 블록이 페인트·번개가 될 몫
  boss?: BossDef;
  mag?: number; // 새 블록의 칸이 자석이 될 확률 (없으면 기본 0.3)
  special?: number; // 새 블록에 보물상자·프리즘이 섞일 확률 (없으면 기본)
  cards?: CardType[]; // 처음 손패
  hint?: Key; // 시작 창에 보여 줄 요령
}

export const STAGE_REWARD = { perStar: 30, milestone: 100, boss: 300 }; // 새로 딴 별마다, 10의 배수 첫 성공, 보스 첫 성공
export const CHAPTER_REWARD = 400; // 챕터 20판을 모두 3별로

// 챕터 20판씩. 이름은 i18n 의 chapter.<n>
export const CHAPTERS = [1, 2, 3, 4, 5].map((n) => ({ n, from: n * 20 - 19, to: n * 20 }));
export const chapterOf = (id: number) => CHAPTERS[Math.min(CHAPTERS.length - 1, Math.floor((id - 1) / 20))];
export const chapterStars = (n: number) => { const c = CHAPTERS[n - 1]; let s = 0; for (let i = c.from; i <= c.to; i++) s += profile.stages?.[String(i)] ?? 0; return s; };
export const chapterDone = (n: number) => chapterStars(n) === 60;

const S = (id: number, pieces: number, kind: GoalKind, n: number, stars: [number, number], o: Partial<StageDef> = {}): StageDef =>
  ({ id, seed: 0x5ea6e000 + id * 7919, pieces, goal: { kind, n }, stars, ...o });

export const STAGES: StageDef[] = [
  // 1~5: 배우기 (줄 → 자석 폭탄 → 밀어내기 → 바늘 자석 → 카드)
  S(1, 12, 'lines', 3, [4, 7], { mag: 0, special: 0, hint: 'stage.hint.lines', board: [
    '........',
    '........',
    '........',
    '........',
    '........',
    'aaaa..aa',
    'cccc.ccc',
    'eeee.eee',
  ] }),
  S(2, 10, 'bombs', 1, [4, 7], { mag: 0.6, special: 0, hint: 'stage.hint.bomb', board: [
    '........',
    '........',
    '..n..s..',
    '........',
    '........',
    '..s..n..',
    '........',
    '........',
  ] }),
  S(3, 12, 'shatter', 2, [4, 7], { mag: 0.6, special: 0, hint: 'stage.hint.push', board: [
    'n......s',
    '........',
    '........',
    's......n',
    '........',
    'n......s',
    '........',
    's......n',
  ] }),
  S(4, 20, 'bombs', 2, [4, 8], { mag: 0.45, special: 0, hint: 'stage.hint.needle', board: [
    '........',
    '........',
    '........',
    '.1....5.',
    'aa.a.aaa',
    'bb.b.bbb',
    'cccc.ccc',
    'dddd.ddd',
  ] }),
  S(5, 8, 'lines', 6, [3, 5], { mag: 0, special: 0, cards: ['bomb', 'cross', 'hammer'], hint: 'stage.hint.cards', board: [
    '........',
    '........',
    '........',
    'aaa.aaaa',
    'bbbbb.bb',
    'cc.ccccc',
    'dddd.ddd',
    'eeeeee.e',
  ] }),
  // 6~10
  S(6, 22, 'score', 1500, [5, 8]),
  S(7, 24, 'lines', 6, [4, 8], { mag: 0.2 }),
  S(8, 14, 'shatter', 6, [4, 8], { mag: 0.6, board: [
    'n.s..n.s',
    '........',
    's......n',
    '........',
    '........',
    'n......s',
    '........',
    's.n..s.n',
  ] }),
  S(9, 20, 'combo', 3, [5, 9], { mag: 0.15, board: [
    '........',
    '........',
    '........',
    '........',
    'aaaaaa.a',
    'bbbbb..b',
    'cccc..cc',
    'ddd..ddd',
  ] }),
  S(10, 10, 'allClear', 1, [6, 8], { mag: 0, special: 0, cards: ['cross'], hint: 'stage.hint.allClear', board: [
    '........',
    '...c....',
    '...c....',
    'aaa.aaa.',
    '...c....',
    '...c....',
    '........',
    '........',
  ] }),
  // 11~15
  S(11, 11, 'chests', 3, [4, 7], { special: 0.3, board: [
    '........',
    '........',
    '........',
    '........',
    '........',
    'aaCa.aaa',
    'bbbb.bCb',
    'cccc.ccc',
  ] }),
  S(12, 28, 'bombs', 5, [5, 9], { mag: 0.5 }),
  S(13, 29, 'score', 3000, [6, 10]),
  S(14, 24, 'lines', 9, [4, 8], { mag: 0.2, board: [
    '........',
    '........',
    '........',
    '........',
    'G.GG.GGG',
    'a.aa.aaa',
    'bbbb.bb.',
    'ccccccc.',
  ] }),
  S(15, 15, 'shatter', 6, [5, 8], { mag: 0.6, board: [
    'n.n..s.s',
    '........',
    'n......s',
    '........',
    '........',
    's......n',
    '........',
    's.s..n.n',
  ] }),
  // 16~20
  S(16, 16, 'combo', 4, [8, 11], { mag: 0.15, board: [
    '........',
    '........',
    '........',
    'aaaaaaa.',
    'bbbbbb..',
    'ccccc..c',
    'dddd..dd',
    'eee..eee',
  ] }),
  S(17, 18, 'prisms', 2, [6, 11], { mag: 0.2, special: 0.05, board: [
    '........',
    '........',
    '........',
    '........',
    'c..P...c',
    'ccc.cc.c',
    'aaaPaa.a',
    'dddddd.d',
  ] }),
  S(18, 25, 'bombs', 6, [5, 8], { mag: 0.55 }),
  S(19, 34, 'score', 5000, [6, 10]),
  S(20, 18, 'allClear', 1, [10, 13], { mag: 0, special: 0, cards: ['reroll', 'reroll', 'cross'], board: [
    '........',
    '........',
    '........',
    '........',
    '........',
    '........',
    'aaaa..aa',
    'aaa...aa',
  ] }),
  // 21~25 (챕터 2 · 얼음 동굴 전반: 얼음 기믹 도입)
  S(21, 36, 'lines', 11, [5, 10], { mag: 0.25, hint: 'stage.hint.ice', drop: { ice: 0.08 }, board: [
    '........',
    '........',
    '........',
    '........',
    '........',
    '........',
    'bb.bb.bb',
    'ddd..ddd',
  ], layer: [
    '........',
    '........',
    '........',
    '........',
    '........',
    '........',
    '.i....i.',
    '..i..i..',
  ] }),
  S(22, 20, 'chests', 4, [5, 9], { special: 0.16, drop: { ice: 0.08 }, board: [
    '........',
    '........',
    '........',
    '........',
    '.C......',
    'aaaa.aCa',
    'bbCb.bbb',
    'cccc.ccc',
  ] }),
  S(23, 22, 'shatter', 14, [5, 8], { mag: 0.6, board: [
    'n.n..s.s',
    '........',
    'n......s',
    '........',
    '........',
    's......n',
    '........',
    's.s..n.n',
  ] }),
  S(24, 24, 'combo', 5, [8, 12], { mag: 0.1, drop: { ice: 0.08 }, board: [
    '........',
    '........',
    '.aaaaaaa',
    '..bbbbbb',
    'c..ccccc',
    'dd..dddd',
    'eee..eee',
    'ffff..ff',
  ] }),
  S(25, 30, 'bombs', 7, [5, 8], { mag: 0.55, board: [
    '........',
    '........',
    '........',
    '...n.s..',
    '........',
    '........',
    '........',
    '........',
  ] }),
  // 26~30
  S(26, 36, 'score', 8000, [6, 10], { drop: { ice: 0.08 } }),
  S(27, 42, 'lines', 11, [5, 10], { mag: 0.3, drop: { ice: 0.08 } }),
  S(28, 24, 'allClear', 1, [11, 15], { mag: 0, special: 0, cards: ['reroll', 'cross'], board: [
    '........',
    '........',
    '........',
    '........',
    '........',
    '.......e',
    'cccc...e',
    'ccc....e',
  ] }),
  S(29, 34, 'shatter', 10, [6, 10], { mag: 0.6, drop: { ice: 0.08 } }),
  S(30, 44, 'score', 10000, [8, 12], { drop: { ice: 0.08 } }),
  ...chapterStages(),
];

export const stageById = (id: number) => STAGES.find((s) => s.id === id) ?? null;

// 목표 진행도 (이번 판 기록에서)
export const bossDamage = (r: RunStats) => r.lines + 2 * r.bombs + r.shatter + 4 * r.allClears + r.stones;

export function goalValue(kind: GoalKind, r: RunStats, score: number) {
  switch (kind) {
    case 'color': return r.colorHits;
    case 'ice': return r.ice;
    case 'marks': return r.marks;
    case 'boss': return bossDamage(r);
    case 'stones': return r.stones;
    case 'defuse': return r.defused;
    case 'score': return score;
    case 'lines': return r.lines;
    case 'bombs': return r.bombs;
    case 'shatter': return r.shatter;
    case 'chests': return r.chests;
    case 'combo': return r.maxCombo;
    case 'allClear': return r.allClears;
    case 'prisms': return r.prisms;
  }
}

// 남은 블록 수로 별 개수 (성공했을 때)
export function starsFor(st: StageDef, piecesLeft: number) {
  return piecesLeft >= st.stars[1] ? 3 : piecesLeft >= st.stars[0] ? 2 : 1;
}

// 화면에 보이는 문구
const num = (n: number) => n.toLocaleString('en-US');
export const stageGoalText = (st: StageDef) => {
  const c = t(`color.${st.goal.color ?? 0}` as Key);
  if (lang().code === 'en' && st.goal.n === 1) {
    switch (st.goal.kind) {
      case 'lines': return 'Clear 1 line';
      case 'bombs': return 'Set off 1 magnet bomb';
      case 'shatter': return 'Knock 1 block off';
      case 'chests': return 'Open 1 chest';
      case 'prisms': return 'Set off 1 prism';
      case 'color': return `Clear 1 ${c} block`;
      case 'marks': return 'Clear 1 marked cell';
      case 'stones': return 'Smash 1 stone';
      case 'defuse': return 'Defuse 1 timer';
    }
  }
  return t(`stage.g.${st.goal.kind}` as Key, { n: num(st.goal.n), c });
};
export const starRuleText = (st: StageDef) => t('stage.rule', { a: st.stars[0], b: st.stars[1] });

// ---- 31~100: 장애물 챕터 ----
// 판 모양(shape)과 장애물 수를 정하면 스테이지 번호로 시드를 잡아 처음 판을 만든다 (같은 번호 = 늘 같은 판).
// 시작부터 줄이 꽉 차 있거나 자석이 붙어 있지 않게 만든다
type Shape = 'floor' | 'stairs' | 'pillars' | 'ring' | 'scatter' | 'center' | 'zigzag' | 'valley';
interface Terrain { rows?: number; ice?: number; stone?: number; chain?: number; fuse?: [number, number]; marks?: number; paint?: number; bolt?: number; poles?: number }

function terrain(id: number, shape: Shape, o: Terrain) {
  const rnd = mulberry32(0x7e44a1 + id * 977);
  const ri = (n: number) => Math.floor(rnd() * n);
  const g: string[][] = Array.from({ length: 8 }, () => Array(8).fill('.'));
  const put = (x: number, y: number) => { g[y][x] = String.fromCharCode(97 + ri(8)); };
  const rows = o.rows ?? 3;
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
    const d = 7 - y; // 바닥에서 몇 줄 위인지
    const fill = shape === 'floor' ? d < rows
      : shape === 'stairs' ? d < rows + 1 && x < 8 - d * 2 + (id % 2 ? 0 : 1)
      : shape === 'pillars' ? (x < 2 || x > 5) && d < rows + 2
      : shape === 'ring' ? (x === 0 || x === 7 || y === 7 || (y === 2 && x > 1 && x < 6)) && y >= 2
      : shape === 'scatter' ? d < rows + 2 && rnd() < 0.5
      : shape === 'center' ? x > 1 && x < 6 && y > 2 && y < 7 + (rows > 3 ? 1 : 0)
      : shape === 'zigzag' ? d < rows + 1 && (d < 2 || (x + d) % 3 !== 0)
      : (x < 3 - Math.min(2, Math.floor(d / 2)) || x > 4 + Math.min(2, Math.floor(d / 2))) === false ? false : d < rows + 2; // valley: 가운데가 파인 골짜기
    if (fill) put(x, y);
  }
  // 꽉 찬 줄은 한 칸씩 비운다
  for (let y = 0; y < 8; y++) if (g[y].every((c) => c !== '.')) g[y][ri(8)] = '.';
  for (let x = 0; x < 8; x++) if (g.every((r) => r[x] !== '.')) g[ri(8)][x] = '.';
  const layer: string[][] = Array.from({ length: 8 }, () => Array(8).fill('.'));
  const cells = (want: (x: number, y: number) => boolean) => {
    const out: [number, number][] = [];
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) if (want(x, y)) out.push([x, y]);
    for (let i = out.length - 1; i > 0; i--) { const j = ri(i + 1); [out[i], out[j]] = [out[j], out[i]]; }
    return out;
  };
  const free = (x: number, y: number) => /[a-h]/.test(g[y][x]) && layer[y][x] === '.';
  const take = (n: number, want: (x: number, y: number) => boolean, mark: (x: number, y: number) => void) => { for (const [x, y] of cells(want).slice(0, n)) mark(x, y); };
  take(o.stone ?? 0, free, (x, y) => { g[y][x] = 'X'; });
  take(o.paint ?? 0, free, (x, y) => { g[y][x] = 'W'; });
  take(o.bolt ?? 0, free, (x, y) => { g[y][x] = 'Z'; });
  // 고정 극: 서로 이웃하지 않게, 같은 극끼리만
  const pole = id % 2 ? 'n' : 's';
  const near = (x: number, y: number) => [-1, 0, 1].some((dy) => [-1, 0, 1].some((dx) => /[ns]/.test(g[y + dy]?.[x + dx] ?? '')));
  take(o.poles ?? 0, (x, y) => free(x, y) && !near(x, y), (x, y) => { if (!near(x, y)) g[y][x] = pole; });
  take(o.ice ?? 0, free, (x, y) => { layer[y][x] = 'i'; });
  take(o.chain ?? 0, free, (x, y) => { layer[y][x] = 'k'; });
  // 시한폭탄: 줄 하나로 한꺼번에 못 끄게 세로줄마다 하나, 가로줄엔 둘까지. 남은 턴은 한 자리
  if (o.fuse) {
    const perRow = new Map<number, number>(), usedC = new Set<number>();
    for (const [x, y] of cells((x, y) => /[a-h]/.test(g[y][x]) && layer[y][x] === '.')) {
      if (usedC.size >= o.fuse[0]) break;
      if ((perRow.get(y) ?? 0) >= 2 || usedC.has(x)) continue;
      perRow.set(y, (perRow.get(y) ?? 0) + 1); usedC.add(x);
      layer[y][x] = String(Math.min(9, o.fuse[1]));
    }
  }
  // 바닥 표시: 빈칸 반, 블록 아래 반
  const m = o.marks ?? 0;
  take(Math.ceil(m / 2), (x, y) => g[y][x] === '.' && y > 2 && layer[y][x] === '.', (x, y) => { layer[y][x] = 'm'; });
  const left = m - layer.flat().filter((c) => c === 'm').length;
  take(left, (x, y) => free(x, y), (x, y) => { layer[y][x] = 'm'; });
  return { board: g.map((r) => r.join('')), layer: layer.map((r) => r.join('')) };
}

type More = Partial<StageDef> & Terrain & { shape?: Shape; color?: number };
function T(id: number, pieces: number, kind: GoalKind, n: number, stars: [number, number], o: More = {}): StageDef {
  const { shape, rows, ice, stone, chain, fuse, marks, paint, bolt, poles, color, ...rest } = o;
  const st = S(id, pieces, kind, n, stars, rest);
  if (color != null) st.goal.color = color;
  if (shape) Object.assign(st, terrain(id, shape, { rows, ice, stone, chain, fuse, marks, paint, bolt, poles }));
  // 판에 실제로 놓인 수보다 목표가 크면 못 깬다: 시한폭탄·표시 칸 수에 맞춘다
  const count = (re: RegExp) => (st.layer ?? []).join('').replace(re, '').length;
  if (kind === 'defuse') st.goal.n = Math.min(n, count(/[^1-9]/g));
  if (kind === 'marks') st.goal.n = Math.min(n, count(/[^m]/g));
  return st;
}

function chapterStages(): StageDef[] {
  return [
    // 챕터 2 · 얼음 동굴 (31~40): 얼음, 색 목표, 바닥 표시
    T(31, 14, 'ice', 4, [4, 7], { mag: 0, special: 0, hint: 'stage.hint.ice', board: [
      '........',
      '........',
      '........',
      '........',
      '........',
      'bbbb.bbb',
      'ddd.dddd',
      'ffffff.f',
    ], layer: [
      '........',
      '........',
      '........',
      '........',
      '........',
      '.i....i.',
      '........',
      '..i..i..',
    ] }),
    T(32, 24, 'lines', 7, [5, 9], { mag: 0.2, shape: 'floor', ice: 5, drop: { ice: 0.12 } }),
    T(33, 24, 'color', 5, [5, 9], { mag: 0.15, color: 4, shape: 'floor', rows: 2, hint: 'stage.hint.color' }),
    T(34, 22, 'ice', 8, [5, 9], { mag: 0.1, shape: 'stairs', ice: 8 }),
    T(35, 26, 'marks', 5, [4, 8], { mag: 0, shape: 'floor', rows: 2, marks: 6, cards: ['cross'], hint: 'stage.hint.marks' }),
    T(36, 30, 'combo', 3, [5, 9], { mag: 0.1, shape: 'floor', rows: 2, ice: 4, drop: { ice: 0.1 } }),
    T(37, 28, 'ice', 12, [6, 10], { mag: 0.15, shape: 'floor', rows: 4, ice: 6, drop: { ice: 0.2 }, cards: ['thaw'] }),
    T(38, 26, 'color', 8, [5, 9], { mag: 0.15, color: 0, shape: 'floor', rows: 2, ice: 4, drop: { ice: 0.1 } }),
    T(39, 26, 'marks', 10, [5, 9], { mag: 0.1, shape: 'ring', ice: 3, marks: 10 }),
    T(40, 34, 'boss', 14, [6, 10], { mag: 0.2, shape: 'floor', ice: 4, drop: { ice: 0.1 }, cards: ['thaw'], hint: 'stage.hint.boss',
      boss: { id: 'witch', every: 4, acts: ['ice'] } }),
    // 챕터 3 · 돌 사막 (41~60): 돌, 페인트
    T(41, 18, 'stones', 2, [4, 8], { mag: 0.5, special: 0, cards: ['hammer', 'cross'], hint: 'stage.hint.stone', board: [
      '........',
      '........',
      '........',
      '........',
      '........',
      'cc.Xcccc',
      'eeeee.ee',
      'gXgg.ggg',
    ] }),
    T(42, 24, 'lines', 6, [5, 9], { mag: 0.2, shape: 'scatter', stone: 4 }),
    T(43, 20, 'color', 12, [4, 8], { mag: 0.1, color: 5, special: 0.12, drop: { paint: 0.5 }, hint: 'stage.hint.paint', board: [
      '........',
      '........',
      '........',
      '........',
      '...a....',
      '..aWb...',
      'cc.bdd.c',
      'dWdd.eWe',
    ] }),
    T(44, 28, 'bombs', 3, [5, 9], { mag: 0.5, shape: 'stairs', stone: 3 }),
    T(45, 24, 'stones', 3, [5, 9], { mag: 0.55, shape: 'floor', stone: 4, cards: ['hammer', 'bomb'] }),
    T(46, 22, 'marks', 8, [5, 9], { mag: 0.15, shape: 'pillars', stone: 2, marks: 8 }),
    T(47, 32, 'score', 5000, [6, 10], { mag: 0.25, shape: 'scatter', paint: 2, special: 0.1, drop: { paint: 0.4 } }),
    T(48, 30, 'color', 8, [5, 9], { seed: 48005, mag: 0.15, color: 2, shape: 'floor', paint: 3, special: 0.12, drop: { paint: 0.5 } }),
    T(49, 20, 'shatter', 6, [5, 8], { mag: 0.6, shape: 'center', stone: 3 }),
    T(50, 34, 'lines', 12, [6, 10], { mag: 0.25, shape: 'zigzag', stone: 3, special: 0.1, drop: { paint: 0.3 } }),
    T(51, 26, 'ice', 10, [5, 9], { mag: 0.15, shape: 'floor', ice: 6, stone: 2, drop: { ice: 0.15 } }),
    T(52, 28, 'stones', 4, [5, 9], { mag: 0.5, shape: 'scatter', stone: 6, cards: ['bomb'] }),
    T(53, 28, 'combo', 3, [6, 10], { seed: 53005, mag: 0.1, shape: 'floor', rows: 2, stone: 2, cards: ['bomb'] }),
    T(54, 30, 'marks', 12, [6, 10], { mag: 0.15, shape: 'ring', stone: 2, marks: 12 }),
    T(55, 32, 'color', 12, [6, 10], { mag: 0.15, color: 1, shape: 'valley', paint: 2, special: 0.12, drop: { paint: 0.5 } }),
    T(56, 32, 'bombs', 5, [5, 9], { mag: 0.55, shape: 'pillars', stone: 2 }),
    T(57, 38, 'score', 7500, [6, 10], { mag: 0.25, shape: 'floor', ice: 3, stone: 2 }),
    T(58, 32, 'stones', 6, [6, 10], { mag: 0.5, shape: 'floor', rows: 4, stone: 8, cards: ['bomb', 'hammer'] }),
    T(59, 36, 'lines', 13, [6, 10], { mag: 0.2, shape: 'floor', ice: 4, paint: 2, special: 0.1, drop: { ice: 0.1, paint: 0.3 } }),
    T(60, 38, 'boss', 18, [6, 10], { mag: 0.4, shape: 'floor', stone: 2, hint: 'stage.hint.boss', boss: { id: 'golem', every: 4, acts: ['stone'] } }),
    // 챕터 4 · 사슬 공장 (61~80): 사슬, 시한폭탄
    T(61, 16, 'shatter', 3, [4, 8], { mag: 0.6, special: 0, hint: 'stage.hint.chain', board: [
      '........',
      '........',
      '..n..n..',
      '..b..c..',
      '........',
      '.n....n.',
      '.dd..ee.',
      '........',
    ], layer: [
      '........',
      '........',
      '........',
      '..k.....',
      '........',
      '......k.',
      '........',
      '........',
    ] }),
    T(62, 14, 'defuse', 2, [4, 7], { mag: 0, special: 0, hint: 'stage.hint.fuse', board: [
      '........',
      '........',
      '........',
      '........',
      '........',
      '........',
      'aaa.aaaa',
      'cccccc.c',
    ], layer: [
      '........',
      '........',
      '........',
      '........',
      '........',
      '........',
      '.8......',
      '....8...',
    ] }),
    T(63, 26, 'lines', 9, [5, 9], { mag: 0.4, shape: 'floor', chain: 4 }),
    T(64, 24, 'defuse', 3, [5, 9], { mag: 0.1, shape: 'stairs', fuse: [4, 9], cards: ['freeze'] }),
    T(65, 30, 'bombs', 3, [5, 9], { mag: 0.55, shape: 'scatter', chain: 4 }),
    T(66, 32, 'marks', 9, [5, 9], { mag: 0.15, shape: 'pillars', chain: 3, marks: 10 }),
    T(67, 30, 'ice', 12, [6, 10], { mag: 0.15, shape: 'floor', ice: 8, chain: 3, drop: { ice: 0.15 } }),
    T(68, 22, 'defuse', 5, [5, 9], { mag: 0.1, shape: 'center', fuse: [5, 9], stone: 2 }),
    T(69, 30, 'color', 9, [6, 10], { mag: 0.15, color: 6, shape: 'floor', paint: 2, chain: 2, special: 0.1, drop: { paint: 0.4 } }),
    T(70, 38, 'lines', 13, [6, 10], { mag: 0.25, shape: 'zigzag', chain: 3, stone: 2 }),
    T(71, 28, 'combo', 3, [6, 10], { mag: 0.1, shape: 'floor', chain: 2, ice: 3 }),
    T(72, 30, 'stones', 5, [6, 10], { mag: 0.5, shape: 'ring', stone: 6, chain: 2 }),
    T(73, 18, 'defuse', 6, [5, 9], { mag: 0.1, shape: 'floor', fuse: [6, 9], cards: ['freeze'] }),
    T(74, 32, 'marks', 14, [6, 10], { mag: 0.15, shape: 'valley', marks: 14, chain: 2 }),
    T(75, 44, 'score', 10000, [6, 10], { mag: 0.3, shape: 'center', chain: 3, ice: 3 }),
    T(76, 26, 'shatter', 5, [5, 9], { mag: 0.6, shape: 'pillars', chain: 2 }),
    T(77, 34, 'ice', 16, [6, 10], { mag: 0.15, shape: 'floor', ice: 10, chain: 2, drop: { ice: 0.15 } }),
    T(78, 34, 'color', 14, [6, 10], { mag: 0.15, color: 7, shape: 'stairs', paint: 3, special: 0.12, drop: { paint: 0.5 } }),
    T(79, 14, 'defuse', 5, [4, 7], { mag: 0.1, shape: 'floor', rows: 2, fuse: [5, 7], ice: 3 }),
    T(80, 40, 'boss', 20, [6, 10], { mag: 0.3, shape: 'floor', chain: 2, cards: ['freeze'], hint: 'stage.hint.boss', boss: { id: 'warden', every: 4, acts: ['chain', 'timer'] } }),
    // 챕터 5 · 폭풍의 탑 (81~100): 번개, 전부 섞기
    T(81, 22, 'lines', 6, [4, 8], { mag: 0.1, special: 0.12, drop: { bolt: 0.5 }, hint: 'stage.hint.bolt', board: [
      '........',
      '........',
      '........',
      '........',
      '....b...',
      'a.aaZaa.',
      'cZc.cc.c',
      'dd.dZddd',
    ] }),
    T(82, 32, 'stones', 4, [5, 9], { mag: 0.3, shape: 'floor', stone: 6, bolt: 2, special: 0.1, drop: { bolt: 0.4 } }),
    T(83, 30, 'ice', 12, [6, 10], { mag: 0.15, shape: 'floor', rows: 2, ice: 8, bolt: 2, special: 0.1, drop: { ice: 0.15, bolt: 0.3 } }),
    T(84, 30, 'marks', 14, [6, 10], { mag: 0.15, shape: 'ring', marks: 14, bolt: 2 }),
    T(85, 18, 'defuse', 5, [5, 9], { mag: 0.1, shape: 'stairs', fuse: [5, 9], chain: 2 }),
    T(86, 34, 'color', 6, [6, 10], { mag: 0.15, color: 3, shape: 'floor', paint: 2, bolt: 1, special: 0.12, drop: { paint: 0.3, bolt: 0.3 } }),
    T(87, 38, 'combo', 3, [6, 10], { seed: 87005, mag: 0.1, shape: 'floor', rows: 1, ice: 2, cards: ['bomb'] }),
    T(88, 36, 'bombs', 5, [6, 10], { mag: 0.5, shape: 'center', stone: 2, chain: 2 }),
    T(89, 44, 'score', 9500, [6, 10], { mag: 0.3, shape: 'floor', ice: 3, stone: 2 }),
    T(90, 42, 'lines', 17, [6, 10], { mag: 0.25, shape: 'floor', ice: 4, stone: 2, bolt: 2, special: 0.1, drop: { bolt: 0.3 } }),
    T(91, 36, 'stones', 5, [6, 10], { mag: 0.4, shape: 'scatter', stone: 8, bolt: 2, special: 0.1, drop: { bolt: 0.3 } }),
    T(92, 36, 'marks', 16, [6, 10], { mag: 0.15, shape: 'floor', rows: 2, marks: 16, ice: 4 }),
    T(93, 15, 'defuse', 5, [4, 7], { mag: 0.1, shape: 'floor', rows: 3, fuse: [6, 7], ice: 3, chain: 2, cards: ['freeze'] }),
    T(94, 36, 'ice', 18, [6, 10], { mag: 0.15, shape: 'stairs', ice: 10, drop: { ice: 0.2 } }),
    T(95, 38, 'color', 10, [6, 10], { mag: 0.15, color: 4, shape: 'floor', paint: 3, special: 0.12, drop: { paint: 0.5 } }),
    T(96, 30, 'shatter', 10, [6, 10], { mag: 0.6, shape: 'pillars', chain: 2 }),
    T(97, 44, 'score', 13000, [6, 10], { mag: 0.3, shape: 'scatter', stone: 3, ice: 3 }),
    T(98, 40, 'combo', 4, [6, 10], { mag: 0.1, shape: 'floor', rows: 2, ice: 4 }),
    T(99, 16, 'defuse', 7, [4, 7], { mag: 0.1, shape: 'floor', fuse: [7, 7], stone: 2, chain: 2, cards: ['freeze'] }),
    T(100, 46, 'boss', 22, [6, 10], { mag: 0.3, shape: 'floor', ice: 2, stone: 2, chain: 2, cards: ['freeze', 'thaw'], hint: 'stage.hint.boss',
      boss: { id: 'tyrant', every: 3, acts: ['stone', 'ice', 'chain', 'timer', 'flip'] } }),
  ];
}
