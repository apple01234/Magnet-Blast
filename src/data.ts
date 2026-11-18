// 게임 규칙 상수: 보드·자석·점수·카드·블록 모양

export const N = 8;
// 방향 0~7: N, NE, E, SE, S, SW, W, NW (화면 위쪽이 N). 자석의 d = N극 끝이 가리키는 방향.
export const DIRS: [number, number][] = [[0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1]];
export const COLOR_COUNT = 8;
export const GOLD = '#ffc83d';
// 회전 자석 확률 = min(0.6, 0.3 × 2^(점수/4000)). 후반 눈 피로를 줄이려고 상한을 60%로 둔다
export const MAG = { base: 0.3, max: 0.6, scoreFor2x: 4000 };
export const FIXED_CHANCE = 0.1; // 블록 한 개에 N/S 고정 극 칸이 들어갈 확률 (블록당 최대 1칸)
export const SCORE = { cell: 1, line: 100, bomb: 300, bombBlock: 20, oob: 150, gold: 50, overload: 2000, hammer: 50, colorBlock: 30 };
export const HAND_MAX = 5;
export const MAX_CASCADE = 10; // 라인 클리어 → 재회전 → 자력 판정 연쇄 상한
export const MAX_PASSES = 6; // 한 번의 자력 판정에서 반복 상한
export const OVERLOAD_AT = 4; // 한 턴 인력 폭탄 4회 이상 → MAGNETIC OVERLOAD
export const DAILY_PIECES = 40; // 데일리 챌린지: 놓을 수 있는 블록 수

export type CardType = 'bomb' | 'cross' | 'hammer' | 'color' | 'joker' | 'gravity' | 'reroll' | 'rotate' | 'magnet' | 'demag';
export type CardColor = 'red' | 'yellow' | 'green' | 'blue' | 'black';
export interface CardDef { name: string; short: string; icon: string; corner: string; color: CardColor; weight: number; pick?: 'lines' | 'cell'; desc: string }

// 파워 카드 10종. pick: 'lines' = 줄 2개 선택, 'cell' = 칸 1개 선택, 없으면 즉시 발동. icon = 텍스처 키
export const CARD_INFO: Record<CardType, CardDef> = {
  bomb: { name: '보드 정리 폭탄', short: '정리 폭탄', icon: 'gi-unlit-bomb', corner: '2', color: 'red', weight: 1, pick: 'lines', desc: '가로·세로 줄 2개를 골라 지웁니다' },
  cross: { name: '십자 폭탄', short: '십자 폭탄', icon: 'gi-cross-mark', corner: '+', color: 'red', weight: 1, pick: 'cell', desc: '고른 칸의 가로줄과 세로줄을 함께 지웁니다' },
  hammer: { name: '망치', short: '망치', icon: 'gi-flat-hammer', corner: '1', color: 'yellow', weight: 1.2, pick: 'cell', desc: '고른 블록 1개를 부숩니다' },
  color: { name: '컬러 폭탄', short: '컬러 폭탄', icon: 'gi-paint-bucket', corner: 'C', color: 'black', weight: 0.8, pick: 'cell', desc: '고른 블록과 같은 색 블록을 모두 부숩니다' },
  joker: { name: '조커 카드', short: '조커', icon: 'gi-card-joker', corner: '?', color: 'black', weight: 1, desc: '무작위 버프 4종 중 하나가 발동합니다' },
  gravity: { name: '중력 카드', short: '중력', icon: 'gi-falling-boulder', corner: 'G', color: 'green', weight: 0.9, desc: '모든 블록이 아래로 떨어집니다' },
  reroll: { name: '블록 교체', short: '블록 교체', icon: 'gi-cycle', corner: 'R', color: 'green', weight: 1.1, desc: '트레이 블록 3개를 새로 받습니다' },
  rotate: { name: '블록 회전', short: '블록 회전', icon: 'gi-clockwise-rotation', corner: '90', color: 'green', weight: 1.1, desc: '트레이 블록을 모두 시계 방향으로 90° 돌립니다' },
  magnet: { name: '자력 전환 카드', short: '자력 전환', icon: 'gi-magnet', corner: 'NS', color: 'blue', weight: 0.8, desc: '모든 N/S를 뒤집고 자석을 다시 돌립니다' },
  demag: { name: '자력 해제', short: '자력 해제', icon: 'gi-lightning-dissipation', corner: '0', color: 'blue', weight: 0.8, desc: '판 위의 모든 자석·고정 극을 일반 블록으로 바꿉니다' },
};
export const CARD_TYPES = Object.keys(CARD_INFO) as CardType[];
export const CARD_COLORS: Record<CardColor, number> = { red: 0xe8323c, yellow: 0xe9b10c, green: 0x26a345, blue: 0x2a6fe8, black: 0x16161c };

// =====================================================================
// 블록 모양 (회전 변형 자동 생성)
// =====================================================================
type Cell = [number, number];
const BASE_SHAPES: Record<string, [Cell[], number]> = {
  dot: [[[0, 0]], 3],
  i2: [[[0, 0], [1, 0]], 4],
  i3: [[[0, 0], [1, 0], [2, 0]], 4],
  i4: [[[0, 0], [1, 0], [2, 0], [3, 0]], 3],
  i5: [[[0, 0], [1, 0], [2, 0], [3, 0], [4, 0]], 2],
  o2: [[[0, 0], [1, 0], [0, 1], [1, 1]], 4],
  o3: [[[0, 0], [1, 0], [2, 0], [0, 1], [1, 1], [2, 1], [0, 2], [1, 2], [2, 2]], 1.5],
  l3: [[[0, 0], [0, 1], [1, 1]], 4],
  l4: [[[0, 0], [0, 1], [0, 2], [1, 2]], 2.5],
  j4: [[[1, 0], [1, 1], [1, 2], [0, 2]], 2.5],
  t4: [[[0, 0], [1, 0], [2, 0], [1, 1]], 2.5],
  s4: [[[1, 0], [2, 0], [0, 1], [1, 1]], 2],
  z4: [[[0, 0], [1, 0], [1, 1], [2, 1]], 2],
  l5: [[[0, 0], [0, 1], [0, 2], [1, 2], [2, 2]], 1.5],
};
export interface ShapeDef { key: string; cells: Cell[]; weight: number; w: number; h: number }

function normalize(cells: Cell[]): Cell[] {
  const mx = Math.min(...cells.map((c) => c[0])), my = Math.min(...cells.map((c) => c[1]));
  return cells.map(([x, y]) => [x - mx, y - my] as Cell).sort((a, b) => a[1] - b[1] || a[0] - b[0]);
}
export const SHAPES: Record<string, ShapeDef> = {};
for (const [name, [cells, weight]] of Object.entries(BASE_SHAPES)) {
  const seen = new Set<string>();
  let cur = normalize(cells);
  const variants: Cell[][] = [];
  for (let r = 0; r < 4; r++) {
    const key = JSON.stringify(cur);
    if (!seen.has(key)) { seen.add(key); variants.push(cur); }
    cur = normalize(cur.map(([x, y]) => [-y, x] as Cell));
  }
  variants.forEach((v, i) => {
    SHAPES[`${name}${i}`] = {
      key: `${name}${i}`, cells: v, weight: weight / variants.length,
      w: Math.max(...v.map((c) => c[0])) + 1, h: Math.max(...v.map((c) => c[1])) + 1,
    };
  });
}
export const SHAPE_LIST = Object.values(SHAPES);
