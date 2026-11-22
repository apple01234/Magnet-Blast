// 스테이지 모드: 손으로 짠 퍼즐 30개. 정해진 블록 수 안에 목표를 채우면 성공.
// 별: 1개 = 성공, 2·3개 = 블록을 stars[0]·stars[1] 개 이상 남기고 성공.
// 시드가 고정이라 매번 같은 블록 순서로 시작한다 (자석이 도는 결과는 놓는 순서에 따라 달라진다).
import type { RunStats } from './logic';
import type { CardType } from './data';
import { t, type Key } from './i18n';

export type GoalKind = 'score' | 'lines' | 'bombs' | 'shatter' | 'chests' | 'combo' | 'allClear' | 'prisms';
export interface StageDef {
  id: number;
  seed: number;
  pieces: number; // 놓을 수 있는 블록 수
  goal: { kind: GoalKind; n: number };
  stars: [number, number]; // ★★ / ★★★ 에 필요한 남은 블록 수
  // 처음 판: 8줄 × 8글자. '.' 빈칸, '#' 일반(0번 색), 'B' 일반(4번 색), 'a'~'h' 0~7번 색, 'G' 황금,
  // '0'~'7' 회전 자석(N극 방향), 'n'/'s' 고정 극, 'C' 보물상자, 'P' 프리즘
  board?: string[];
  mag?: number; // 새 블록의 칸이 자석이 될 확률 (없으면 기본 0.3)
  special?: number; // 새 블록에 보물상자·프리즘이 섞일 확률 (없으면 기본)
  cards?: CardType[]; // 처음 손패
  hint?: Key; // 시작 창에 보여 줄 요령
}

export const STAGE_REWARD = { perStar: 30, milestone: 100 }; // 새로 딴 별마다, 10·20·30 스테이지 첫 성공 보너스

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
  S(4, 14, 'bombs', 2, [4, 8], { mag: 0.45, special: 0, hint: 'stage.hint.needle', board: [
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
  S(6, 20, 'score', 1500, [5, 8]),
  S(7, 24, 'lines', 6, [4, 8], { mag: 0.2 }),
  S(8, 18, 'shatter', 6, [5, 9], { mag: 0.6, board: [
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
  S(11, 16, 'chests', 3, [6, 10], { special: 0.3, board: [
    '........',
    '........',
    '........',
    '........',
    '........',
    'aaCa.aaa',
    'bbbb.bCb',
    'cccc.ccc',
  ] }),
  S(12, 22, 'bombs', 5, [5, 9], { mag: 0.5 }),
  S(13, 25, 'score', 3000, [6, 10]),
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
  S(15, 22, 'shatter', 6, [5, 9], { mag: 0.6, board: [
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
  S(16, 26, 'combo', 4, [12, 18], { mag: 0.15, board: [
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
  S(18, 26, 'bombs', 8, [5, 9], { mag: 0.55 }),
  S(19, 30, 'score', 5000, [6, 10]),
  S(20, 18, 'allClear', 1, [8, 12], { mag: 0, special: 0, cards: ['reroll', 'reroll'], board: [
    '........',
    '........',
    '........',
    '........',
    '........',
    '........',
    'aaaa..aa',
    'bbbb..bb',
  ] }),
  // 21~25
  S(21, 36, 'lines', 11, [5, 10], { mag: 0.25 }),
  S(22, 24, 'chests', 4, [9, 14], { special: 0.16, board: [
    '........',
    '........',
    '........',
    '........',
    '.C......',
    'aaaa.aCa',
    'bbCb.bbb',
    'cccc.ccc',
  ] }),
  S(23, 28, 'shatter', 14, [6, 10], { mag: 0.6, board: [
    'n.n..s.s',
    '........',
    'n......s',
    '........',
    '........',
    's......n',
    '........',
    's.s..n.n',
  ] }),
  S(24, 30, 'combo', 4, [6, 10], { mag: 0.1, board: [
    '........',
    '........',
    '.aaaaaaa',
    '..bbbbbb',
    'c..ccccc',
    'dd..dddd',
    'eee..eee',
    'ffff..ff',
  ] }),
  S(25, 30, 'bombs', 7, [6, 10], { mag: 0.55, board: [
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
  S(26, 32, 'score', 8000, [6, 10]),
  S(27, 42, 'lines', 12, [5, 10], { mag: 0.3 }),
  S(28, 20, 'allClear', 1, [8, 12], { mag: 0, special: 0, cards: ['cross', 'reroll'], board: [
    '........',
    '.......e',
    '.......e',
    '.......e',
    '.......e',
    '.......e',
    'cccc..cc',
    'dddd..dd',
  ] }),
  S(29, 32, 'shatter', 10, [6, 10], { mag: 0.6 }),
  S(30, 40, 'score', 10000, [8, 12]),
];

export const stageById = (id: number) => STAGES.find((s) => s.id === id) ?? null;

// 목표 진행도 (이번 판 기록에서)
export function goalValue(kind: GoalKind, r: RunStats, score: number) {
  switch (kind) {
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
export const stageGoalText = (st: StageDef) => t(`stage.g.${st.goal.kind}` as Key, { n: num(st.goal.n) });
export const starRuleText = (st: StageDef) => t('stage.rule', { a: st.stars[0], b: st.stars[1] });
