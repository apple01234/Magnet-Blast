// 규칙 상수, 카드, 블록 모양

export const N = 8;
// 방향 0~7: N, NE, E, SE, S, SW, W, NW (화면 위쪽이 N). 자석의 d = N극 끝이 가리키는 방향.
export const DIRS: [number, number][] = [[0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1]];
export const COLOR_COUNT = 8;
export const GOLD = '#ffc83d';
// 칸이 특수 칸(회전 자석 또는 고정 극)이 될 확률 = min(0.6, 0.3 × 2^(점수/4000))
export const MAG = { base: 0.25, max: 0.45, scoreFor2x: 6000 }; // 1.4.2 쉽게: 0.3 → 0.6 (4000점마다 2배) 에서 낮춤
export const FIXED_SHARE = 0.7; // 특수 칸 중 N/S 고정 극이 차지하는 몫. 나머지가 회전 자석 (스테이지·튜토리얼: 검증한 블록 순서를 지킨다)
export const FIXED_SHARE_PLAY = 0.5; // 1.8.1: 그 밖의 모드는 바늘 자석을 더 자주 (특수 칸의 30% → 50%)
export const SCORE = { cell: 1, line: 300, bomb: 300, bombBlock: 20, oob: 150, gold: 50, overload: 2000, hammer: 50, colorBlock: 30, allClear: 2000, ice: 25, stone: 60, defuse: 120, bolt: 25 }; // allClear: 판을 모두 비우면
export const CHAIN_STEP = 0.5; // 자석 연쇄 n단계 득점 배율 = 1 + 0.5·(n−1)
export const HAND_MAX = 5;
export const MAX_CASCADE = 10; // 라인 클리어 → 재회전 → 자력 판정 연쇄 상한
export const MAX_PASSES = 6; // 한 번의 자력 판정에서 반복 상한
export const OVERLOAD_AT = 4; // 한 턴 인력 폭탄 4회 이상 → MAGNETIC OVERLOAD
export const DAILY_PIECES = 40; // 데일리 챌린지: 놓을 수 있는 블록 수
// 피버 타임: 줄 지우기·콤보·자석 폭발로 게이지가 차고, 가득 차면 ms 동안 점수 mul 배
export const FEVER = { max: 100, ms: 10000, mul: 2, line: 12, combo: 6, bomb: 8, oob: 5 };
// 특수 블록: 새 블록의 한 칸이 보물상자(지우면 코인 + 카드) 또는 프리즘(지우면 가장 많은 색 블록을 모두 부숨)이 될 확률
export const SPECIAL = { chance: 0.08, chestShare: 0.55, chestCoins: [10, 25] as const, prismBlock: 40 };
// 타임어택: 제한 시간, 막혔을 때 줄을 비워 주는 대신 깎는 시간
// 점점 어려워지기: 놓은 블록 every 개마다 단계가 오른다 (max 까지).
// 단계 L 에서 모양 가중치 ×(1 + size·L·(칸 수 − 3)), [minW, maxW] 로 자름 → 큰 블록이 자주, 작은 블록이 드물게.
export const RAMP = { every: 30, max: 12, size: 0.1, minW: 0.25, maxW: 2, capFrom: 5, capStep: 0.25 }; // 1.9.2 후반이 밋밋해서 5 → 12단계, capFrom 단계를 넘으면 큰 블록 상한이 한 단계마다 capStep 씩 (최대 3.75배). 1.4.2: 20턴마다·8단계·3배 에서 낮췄었음
// 후반 (1.9.2): 단계가 from 을 넘으면 span 단계에 걸쳐 도움이 floor 까지 줄어든다 (assist 1 → floor).
// 도움 = 블록 셋 다시 뽑기 횟수(DEAL.tries), 구원 블록·막대 확률, 판이 찼을 때 작은 블록 몰아주기. 카드가 나올 확률은 최저 cards 배까지
export const LATE = { from: 3, span: 6, floor: 0.1, cards: 0.15 };
export const TIME_ATTACK = { ms: 60000, jamMs: 5000 };
// 장애물이 일반 판에 섞이는 정도. 난이도 단계(RAMP) L 에 따라:
// 얼음 칸 확률 = min(iceMax, ice·(L − 1)), 페인트·번개 블록은 특수 블록 몫 중 extraShare.
// dropFrom 턴부터 dropEvery 턴마다 빈칸 하나에 돌(또는 L ≥ timerLv 이면 시한폭탄)이 떨어진다.
// 1.9.2: L > timerLv 부터 한 단계마다 간격이 dropStep 턴씩 줄어 최소 dropMin 턴
export const HAZARD = { ice: 0.02, iceMax: 0.1, extraShare: 0.25, dropFrom: 90, dropEvery: 45, dropStep: 5, dropMin: 20, timerLv: 4, fuse: 8, chainLv: 5 }; // 1.4.2 쉽게 (전: 얼음 0.035·최대 0.18, 60턴부터 30턴마다, 폭탄 7턴, 사슬 6단계)
export const ZEN = { clearLines: 3 }; // 무한 모드에서 막히면 가장 꽉 찬 줄 몇 개를 비워 준다
export const HINT_COST = 20;

export type CardType = 'bomb' | 'cross' | 'hammer' | 'color' | 'joker' | 'gravity' | 'reroll' | 'rotate' | 'magnet' | 'storm' | 'vortex' | 'laser' | 'thaw' | 'copy' | 'freeze'
  | 'magnetize' | 'electro' | 'fission' | 'tunnel';
export type CardColor = 'red' | 'yellow' | 'green' | 'blue' | 'black';
export interface CardDef { icon: string; corner: string; color: CardColor; weight: number; pick?: 'lines' | 'cell' | 'piece' } // 이름은 i18n 의 card.<종류>

// 파워 카드 19종 (1.8.0 과학 카드 4종: 자화·전자석·핵분열·양자 터널링). pick: 'lines' = 줄 2개 선택, 'cell' = 칸 1개 선택, 'piece' = 아래 블록 1개 선택, 없으면 즉시 발동. icon = 텍스처 키
// 1.5.0: 자력 해제 카드를 뺐다 (판의 자석을 모두 지워서 손해만 났다)
export const CARD_INFO: Record<CardType, CardDef> = {
  bomb: { icon: 'gi-unlit-bomb', corner: '2', color: 'red', weight: 1, pick: 'lines' },
  cross: { icon: 'gi-cross-mark', corner: '+', color: 'red', weight: 1, pick: 'cell' },
  hammer: { icon: 'gi-flat-hammer', corner: '4', color: 'yellow', weight: 1.2, pick: 'cell' },
  color: { icon: 'gi-paint-bucket', corner: 'C', color: 'black', weight: 0.8, pick: 'cell' },
  joker: { icon: 'gi-card-joker', corner: '?', color: 'black', weight: 1 },
  gravity: { icon: 'gi-falling-boulder', corner: 'G', color: 'green', weight: 0.9 },
  reroll: { icon: 'gi-cycle', corner: 'R', color: 'green', weight: 1.1 },
  // 고른 블록 하나가 '돌릴 수 있는 블록'이 된다. 놓기 전까지 그 블록을 탭할 때마다 90°씩 돈다
  rotate: { icon: 'gi-clockwise-rotation', corner: '90', color: 'green', weight: 1.1, pick: 'piece' },
  magnet: { icon: 'gi-magnet', corner: 'NS', color: 'blue', weight: 0.8 },
  storm: { icon: 'gi-tornado', corner: 'S', color: 'blue', weight: 0.9 },
  vortex: { icon: 'gi-vortex', corner: '@', color: 'green', weight: 0.9, pick: 'cell' },
  laser: { icon: 'gi-laser-blast', corner: 'X', color: 'red', weight: 0.9, pick: 'cell' },
  thaw: { icon: 'gi-frozen-orb', corner: '*', color: 'blue', weight: 0.9 },
  copy: { icon: 'gi-two-shadows', corner: '2x', color: 'black', weight: 0.6, pick: 'cell' },
  freeze: { icon: 'gi-sands-of-time', corner: '+3', color: 'yellow', weight: 0.8 },
  // 과학 카드 (1.8.0)
  magnetize: { icon: 'gi-magnet-blast', corner: 'Fe', color: 'blue', weight: 0.9, pick: 'cell' },
  electro: { icon: 'gi-tesla-coil', corner: 'EM', color: 'yellow', weight: 0.9, pick: 'cell' },
  fission: { icon: 'gi-fission', corner: 'U', color: 'red', weight: 0.9, pick: 'cell' },
  tunnel: { icon: 'gi-teleport', corner: 'QT', color: 'black', weight: 0.6, pick: 'cell' },
};
// 상황을 타는 카드: 판에 쓸 데가 없으면 거의 안 나온다 (얼음 깨기 = 얼음, 시간 정지 = 시한폭탄·보스·타임어택, 자석 복사 = 자석)
export const SITUATIONAL = 0.05;
export const FREEZE = { fuse: 3, ms: 5000, boss: 2 };
export const THAW_PTS = 40;
export const STORM_MAKE = 3; // 자기 폭풍: 판에 바늘 자석이 없으면 일반 블록 몇 개를 바늘 자석으로 바꾸는지
export const VORTEX_R = 2; // 소용돌이: 고른 칸 둘레 (2R+1)x(2R+1) 칸을 끌어당긴다
export const LASER_BLOCK = 15; // 레이저: 대각선 두 줄에서 부순 블록 하나당 점수
// 바늘 자석 (1.8.6, 모든 모드): 놓은 블록의 바늘은 무작위로 돌고, 줄이 지워지면 판의 바늘이 모두 다시 돈다.
// 그 뒤 reach 칸(대각선 포함) 안에 고정 극(N/S)이 있으면 가장 가까운 것을 나침반처럼 따라 정렬하고, 없으면 멈춘 방향 그대로다.
// 바늘끼리는 서로 돌리지 않고, 멈춘 방향의 끝이 맞닿을 때만 끌거나(폭탄) 민다.
// 전자석 카드의 강한 S 극은 strongReach 칸 안이면 먼저 따른다. ms = 정렬 시간
export const COMPASS = { strongReach: 2, reach: 2, ms: 260 };
// 핵분열 연쇄 반응: 이어진 같은 색 덩어리 n 개를 부수면 블록당 base + step·(n − 1) 점 (최대 max)
export const FISSION = { base: 20, step: 5, max: 100, waveMs: 90 };
export const MAGNETIZE_R = 1; // 자화: 고른 칸 둘레 (2R+1)x(2R+1)
export const CARD_TYPES = Object.keys(CARD_INFO) as CardType[];
// 일반 모드에서 놓은 블록 수에 따라 새 카드 종류를 더한다.
export const CARD_PROGRESSION: ReadonlyArray<{ turns: number; types: readonly CardType[] }> = [
  { turns: 0, types: ['hammer', 'cross', 'reroll'] },
  { turns: 8, types: ['bomb', 'rotate', 'color', 'gravity'] },
  { turns: 18, types: ['joker', 'magnet', 'storm', 'vortex', 'laser', 'thaw', 'copy', 'freeze', 'magnetize', 'electro', 'fission', 'tunnel'] },
];
export const CARD_RARITY: Record<CardType, number> = {
  hammer: 0, cross: 0, reroll: 0, rotate: 0, bomb: 0,
  color: 1, gravity: 1, magnet: 1, storm: 1, vortex: 1, laser: 1, thaw: 1, freeze: 1, magnetize: 1, electro: 1, fission: 1,
  joker: 2, copy: 2, tunnel: 2,
};

export function cardDropChance(cleared: boolean, chain: number) {
  return chain >= 2 ? 0.95 - 0.5 * 0.7 ** (chain - 2) : cleared ? 0.3 : 0;
}

export function cardRarityWeights(chain: number) {
  const rare = chain >= 2 ? 0.16 + 0.33 * (1 - 0.7 ** (chain - 1)) : 0.16;
  const rarest = chain >= 2 ? 0.02 + 0.16 * (1 - 0.75 ** (chain - 1)) : 0.02;
  return [1 - rare - rarest, rare, rarest];
}

export const JOKER_CLEAR_CHANCE = 0.05;
export type JokerOutcome = 0 | 1 | 2 | 3 | 4;
export const CARD_BAG: readonly (CardType | null)[] = ['hammer', 'cross', null, null, null, null, null];

// 카드 레벨: 그 카드를 쓴 횟수(경험치)를 채우면 카드 화면에서 코인을 내고 올린다. 오른 능력은 영구히 남는다
// (profile.cardXp 쓴 횟수, profile.cardLv 레벨)
export const CARD_MAX_LV = 10;
export const CARD_XP = [0, 2, 5, 9, 14, 20, 28, 38, 50, 65]; // Lv L 이 되는 누적 사용 횟수 = CARD_XP[L - 1]
export const CARD_COST = [100, 200, 350, 550, 800, 1100, 1500, 2000, 2600]; // Lv L → L+1 에 드는 코인 = CARD_COST[L - 1]
export const CARD_PTS_PER_LV = 0.1; // 레벨마다 그 카드로 얻는 점수 +10% (Lv10 = +90%)
export const CARD_PERK_LV = [4, 7, 10]; // 특수 강화가 붙는 레벨
// 특수 강화. 줄 폭탄: 고르는 줄 수 / 망치: 부수는 범위 / 조커: 2배 턴 연장 → 3배 → 버프 두 개 / 나머지: 쓰고도 카드가 남을 확률
export const CARD_KEEP = [0, 0.2, 0.35, 0.5];
export const BOMB_LINES = [2, 3, 4, 5];
// 망치 범위: 1.5.0 부터 처음이 2x2 (고른 칸이 왼쪽 위) → Lv4 3x3 → Lv7 큰 마름모(13칸) → Lv10 4x4
export type HammerShape = 'sq2' | 'square' | 'diamond' | 'sq4';
export const HAMMER_SHAPE: HammerShape[] = ['sq2', 'square', 'diamond', 'sq4'];
export const JOKER_TURNS = [5, 8, 8, 8];
export function cardLevel(xp: number) {
  let lv = 1;
  while (lv < CARD_MAX_LV && xp >= CARD_XP[lv]) lv++;
  return lv;
}
// 특수 강화 단계 0~3 (Lv4·7·10 에서 하나씩)
export const perkTier = (lv: number) => CARD_PERK_LV.filter((l) => lv >= l).length;
export const keepChance = (type: CardType, lv: number) => (type === 'bomb' || type === 'hammer' || type === 'joker' ? 0 : CARD_KEEP[perkTier(lv)]);
export const CARD_COLORS: Record<CardColor, number> = { red: 0xe8323c, yellow: 0xe9b10c, green: 0x26a345, blue: 0x2a6fe8, black: 0x16161c };

// 블록 모양 (회전 변형 자동 생성). [칸, 가중치, 1.4 이전 가중치]
// 1.5.0: 블록 블라스트 계열(8x8, 회전 없음) 블록 구성에 맞췄다. 2x3 직사각형을 넣고, 1칸 블록은 드물게,
// 3x3·2x3·5칸 막대·큰 ㄱ자처럼 판을 크게 채우는 블록은 더 자주. 판 상태를 보고 고르는 규칙은 logic.ts 의 refillTray.
// 공식 확률표는 공개된 적이 없어서 가중치는 공개된 블록 구성과 출현 규칙을 보고 정한 값이다.
// 스테이지·튜토리얼은 봇으로 풀리는지 확인한 블록 순서를 지키려고 예전 가중치(세 번째 값, 0 = 안 나옴)를 쓴다.
const BASE_SHAPES: Record<string, [Cell[], number, number]> = {
  dot: [[[0, 0]], 1, 3],
  i2: [[[0, 0], [1, 0]], 3, 4],
  i3: [[[0, 0], [1, 0], [2, 0]], 3.5, 4],
  i4: [[[0, 0], [1, 0], [2, 0], [3, 0]], 3, 3],
  i5: [[[0, 0], [1, 0], [2, 0], [3, 0], [4, 0]], 2.5, 2],
  o2: [[[0, 0], [1, 0], [0, 1], [1, 1]], 3.5, 4],
  o3: [[[0, 0], [1, 0], [2, 0], [0, 1], [1, 1], [2, 1], [0, 2], [1, 2], [2, 2]], 2, 1.5],
  l3: [[[0, 0], [0, 1], [1, 1]], 4, 4],
  l4: [[[0, 0], [0, 1], [0, 2], [1, 2]], 3, 2.5],
  j4: [[[1, 0], [1, 1], [1, 2], [0, 2]], 3, 2.5],
  t4: [[[0, 0], [1, 0], [2, 0], [1, 1]], 3, 2.5],
  s4: [[[1, 0], [2, 0], [0, 1], [1, 1]], 2, 2],
  z4: [[[0, 0], [1, 0], [1, 1], [2, 1]], 2, 2],
  l5: [[[0, 0], [0, 1], [0, 2], [1, 2], [2, 2]], 3, 1.5],
  r6: [[[0, 0], [1, 0], [2, 0], [0, 1], [1, 1], [2, 1]], 2.5, 0],
  diag3: [[[0, 0], [1, 1], [2, 2]], 2, 0],
};
type Cell = [number, number];
export interface ShapeDef { key: string; cells: Cell[]; weight: number; w: number; h: number }

function normalize(cells: Cell[]): Cell[] {
  const mx = Math.min(...cells.map((c) => c[0])), my = Math.min(...cells.map((c) => c[1]));
  return cells.map(([x, y]) => [x - mx, y - my] as Cell).sort((a, b) => a[1] - b[1] || a[0] - b[0]);
}
export const SHAPES: Record<string, ShapeDef> = {};
const legacy: ShapeDef[] = [];
for (const [name, [cells, weight, old]] of Object.entries(BASE_SHAPES)) {
  const seen = new Set<string>();
  let cur = normalize(cells);
  const variants: Cell[][] = [];
  for (let r = 0; r < 4; r++) {
    const key = JSON.stringify(cur);
    if (!seen.has(key)) { seen.add(key); variants.push(cur); }
    cur = normalize(cur.map(([x, y]) => [-y, x] as Cell));
  }
  variants.forEach((v, i) => {
    const s: ShapeDef = {
      key: `${name}${i}`, cells: v, weight: weight / variants.length,
      w: Math.max(...v.map((c) => c[0])) + 1, h: Math.max(...v.map((c) => c[1])) + 1,
    };
    SHAPES[s.key] = s;
    if (old) legacy.push({ ...s, weight: old / variants.length });
  });
}
export const SHAPE_LIST = Object.values(SHAPES);
// 순위 도전의 기존 모양 순서를 유지한다.
export const RANKED_SHAPES = SHAPE_LIST.filter((shape) => !shape.key.startsWith('diag3'));
export const SHAPE_LIST_V1 = legacy; // 스테이지·튜토리얼용 (1.4 까지의 모양·가중치 그대로)
// 판 상태를 보는 블록 고르기 (일반·타임어택·무한 모드). fill = 찬 칸 비율
// - fill 이 fillFrom 을 넘으면 3칸 이하 블록 가중치가 최대 ×small 까지 오르고, 6칸 이상은 최대 ×big 까지 내려간다
// - fill ≥ gapFrom 이면 gapChance 확률로, 막대 하나만 넣으면 지워지는 줄을 찾아 그 길이의 막대를 한 자리에 넣는다
// - 세 블록을 어떤 순서로든 모두 놓을 수 있는 셋이 나올 때까지 tries 번 다시 뽑는다 (줄 지우기까지 계산, 자석은 빼고).
//   찾는 칸 수가 nodes 를 넘으면 그 셋은 포기한다. 끝내 없으면 하나는 꼭 놓을 수 있게만 한다
export const DEAL = { fillFrom: 0.4, small: 3, big: 0.2, gapFrom: 0.3, gapChance: 0.6, tries: 8, nodes: 4000 };
// 역전 (동적 난이도, 1.5.1). 같은 세 모드에서:
// - 위기 정도 stress 0~1 = max((fill − calm) / (panic − calm), (줄을 못 지운 턴 − dryFrom) / (dryFull − dryFrom))
// - 위기일수록 rescue[0]→rescue[1] 확률로 한 자리에 '구원 블록'을 준다: 지금 판에 놓았을 때 줄을 가장 많이 지우는 블록
// - 판이 emptyBelow 보다 비어 있으면 6칸 이상 블록이 최대 ×emptyBig (잘 풀릴 때는 조금 조인다)
// 역전 보상 (튜토리얼 빼고 모든 모드): 놓은 순간 판이 danger 이상 찼는데 그 턴에 relief 이상 비우면
// '역전!' + bonus 점수 + 피버 게이지 fever
export const CLUTCH = { calm: 0.45, panic: 0.75, dryFrom: 3, dryFull: 7, rescue: [0.35, 0.9], emptyBelow: 0.25, emptyBig: 1.6, danger: 0.6, relief: 0.2, bonus: 1000, fever: 35 };
