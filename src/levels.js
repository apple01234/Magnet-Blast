// 레벨 데이터. 좌표는 540x960 월드 기준, p: 1 = N극, -1 = S극.
// free: true 코어는 앵커 없이 시작부터 자력으로 움직인다.
// par = 솔버(빔 서치)로 찾은 최소 발사 수. 별점: par 이하 ★★★, par+1 ★★, 그 외 클리어 ★.
// 기믹은 한 레벨에 하나씩 도입하고, 뒤 레벨에서 섞는다.

const ring = (cx, cy, r, n, make) => Array.from({ length: n }, (_, k) => make(
  Math.round(cx + r * Math.cos((k * 2 * Math.PI) / n - Math.PI / 2)),
  Math.round(cy + r * Math.sin((k * 2 * Math.PI) / n - Math.PI / 2)),
  k,
));

export const LEVELS = [
  {
    name: '1. 기본 인력 연쇄',
    hint: '가운데 코어를 맞혀 연쇄 폭발을 일으키세요',
    par: 1, shots: 2, volley: 3, pulses: 0,
    cores: [
      { t: 'pole', x: 110, y: 330, p: 1 },
      { t: 'pole', x: 190, y: 330, p: -1 },
      { t: 'pole', x: 270, y: 330, p: 1 },
      { t: 'pole', x: 350, y: 330, p: -1 },
      { t: 'pole', x: 430, y: 330, p: 1 },
      { t: 'gem', x: 270, y: 200 },
    ],
  },
  {
    name: '2. 두 갈래 연쇄',
    hint: '연쇄는 이웃한 코어로만 번집니다. 갈림길을 노리세요',
    par: 1, shots: 2, volley: 3, pulses: 0,
    cores: [
      { t: 'pole', x: 270, y: 430, p: 1 },
      { t: 'pole', x: 210, y: 375, p: -1 },
      { t: 'pole', x: 150, y: 320, p: 1 },
      { t: 'pole', x: 90, y: 265, p: -1 },
      { t: 'pole', x: 330, y: 375, p: -1 },
      { t: 'pole', x: 390, y: 320, p: 1 },
      { t: 'pole', x: 450, y: 265, p: -1 },
      { t: 'gem', x: 270, y: 230 },
    ],
  },
  {
    name: '3. 스틸 바운스 반사각',
    hint: '스틸 벽이 막고 있습니다. 옆벽 반사로 우회하세요',
    par: 1, shots: 3, volley: 3, pulses: 0,
    cores: [
      { t: 'pole', x: 200, y: 440, p: 1 },
      { t: 'pole', x: 270, y: 440, p: -1 },
      { t: 'pole', x: 340, y: 440, p: 1 },
      { t: 'pole', x: 235, y: 380, p: -1 },
      { t: 'pole', x: 305, y: 380, p: 1 },
      { t: 'gem', x: 270, y: 200 },
    ],
    steel: [[170, 520, 370, 520]],
  },
  {
    name: '4. 블라스트 다리',
    hint: '떨어진 두 무리는 블라스트 코어의 큰 충격파로만 이어집니다',
    par: 1, shots: 2, volley: 3, pulses: 0,
    cores: [
      { t: 'pole', x: 70, y: 300, p: 1 },
      { t: 'pole', x: 150, y: 300, p: -1 },
      { t: 'pole', x: 110, y: 240, p: -1 },
      { t: 'blast', x: 270, y: 300, p: 1 },
      { t: 'pole', x: 390, y: 300, p: -1 },
      { t: 'pole', x: 470, y: 300, p: 1 },
      { t: 'pole', x: 430, y: 240, p: 1 },
    ],
    steel: [[240, 350, 300, 350]],
  },
  {
    name: '5. 극성 전환 스위치',
    hint: '스위치(⇄)를 먼저 맞혀 연결 코어의 극성을 뒤집으세요',
    par: 2, shots: 3, volley: 3, pulses: 0,
    cores: [
      { t: 'pole', x: 270, y: 330, p: 1 },
      { t: 'pole', x: 130, y: 200, p: 1, linked: true },
      { t: 'pole', x: 410, y: 200, p: 1, linked: true },
      { t: 'pole', x: 130, y: 460, p: 1, linked: true },
      { t: 'pole', x: 410, y: 460, p: 1, linked: true },
    ],
    switches: [[190, 700]],
  },
  {
    name: '6. 장갑 벽',
    hint: '장갑 코어는 3번 맞아야 터집니다. 오브가 전부 돌아오면 다음 발사는 2배!',
    par: 2, shots: 3, volley: 3, pulses: 0,
    cores: [
      { t: 'armor', x: 150, y: 520, p: 1 },
      { t: 'armor', x: 230, y: 520, p: -1 },
      { t: 'armor', x: 310, y: 520, p: 1 },
      { t: 'armor', x: 390, y: 520, p: -1 },
      { t: 'pole', x: 150, y: 420, p: -1 },
      { t: 'pole', x: 230, y: 420, p: 1 },
      { t: 'pole', x: 310, y: 420, p: -1 },
      { t: 'pole', x: 390, y: 420, p: 1 },
      { t: 'gem', x: 270, y: 300 },
    ],
  },
  {
    name: '7. 분열 코어',
    hint: '분열 코어는 파편 두 개를 남깁니다. 파편까지 연쇄에 태우세요',
    par: 1, shots: 3, volley: 3, pulses: 0,
    cores: [
      { t: 'pole', x: 90, y: 380, p: 1 },
      { t: 'split', x: 180, y: 380, p: -1 },
      { t: 'pole', x: 270, y: 380, p: 1 },
      { t: 'split', x: 360, y: 380, p: -1 },
      { t: 'pole', x: 450, y: 380, p: 1 },
      { t: 'pole', x: 270, y: 300, p: -1 },
    ],
  },
  {
    name: '8. 자성 펄스',
    hint: '코어가 너무 멀리 흩어져 있습니다. ✳ 펄스로 끌어모아 기폭하세요',
    par: 0, shots: 1, volley: 3, pulses: 1,
    cores: ring(270, 380, 150, 6, (x, y, k) => ({ t: 'pole', x, y, p: k % 2 ? -1 : 1 })),
  },
  {
    name: '9. 장갑·분열 코어',
    hint: '장갑은 3번, 분열 코어는 파편까지. 풀 발리로 2배 데미지!',
    par: 1, shots: 4, volley: 3, pulses: 1,
    cores: [
      { t: 'armor', x: 150, y: 540, p: 1 },
      { t: 'armor', x: 230, y: 540, p: -1 },
      { t: 'armor', x: 310, y: 540, p: 1 },
      { t: 'armor', x: 390, y: 540, p: -1 },
      { t: 'blast', x: 270, y: 420, p: 1 },
      { t: 'split', x: 190, y: 350, p: -1 },
      { t: 'split', x: 350, y: 350, p: -1 },
      { t: 'pole', x: 270, y: 260, p: -1 },
    ],
  },
  {
    name: '10. 자유 코어',
    hint: '앵커 없는 코어는 서로 끌려가 뭉칩니다. 뭉친 뒤에 쏘세요',
    par: 1, shots: 2, volley: 3, pulses: 0,
    cores: [
      { t: 'pole', x: 110, y: 300, p: 1, free: true },
      { t: 'pole', x: 230, y: 300, p: -1, free: true },
      { t: 'pole', x: 350, y: 300, p: 1, free: true },
      { t: 'pole', x: 470, y: 300, p: -1, free: true },
      { t: 'pole', x: 170, y: 430, p: -1, free: true },
      { t: 'pole', x: 290, y: 430, p: 1, free: true },
      { t: 'pole', x: 410, y: 430, p: -1, free: true },
    ],
  },
  {
    name: '11. 반사 미로',
    hint: '왼쪽 위 포켓은 위쪽 벽 반사로만 들어갑니다',
    par: 1, shots: 3, volley: 3, pulses: 0,
    cores: [
      { t: 'pole', x: 80, y: 300, p: 1 },
      { t: 'pole', x: 160, y: 300, p: -1 },
      { t: 'pole', x: 120, y: 240, p: -1 },
      { t: 'pole', x: 120, y: 360, p: 1 },
      { t: 'pole', x: 400, y: 260, p: 1 },
      { t: 'pole', x: 460, y: 320, p: -1 },
    ],
    steel: [[30, 420, 230, 420], [230, 420, 230, 220], [330, 380, 510, 380]],
  },
  {
    name: '12. 숨은 스위치',
    hint: '가운데부터 쏘면 실패합니다. 스틸 뒤 스위치를 반사로 먼저!',
    par: 2, shots: 3, volley: 3, pulses: 0,
    cores: [
      { t: 'pole', x: 270, y: 380, p: 1 },
      { t: 'pole', x: 130, y: 250, p: 1, linked: true },
      { t: 'pole', x: 410, y: 250, p: 1, linked: true },
      { t: 'pole', x: 130, y: 510, p: 1, linked: true },
      { t: 'pole', x: 410, y: 510, p: 1, linked: true },
    ],
    switches: [[470, 160]],
    steel: [[400, 230, 530, 230]],
  },
  {
    name: '13. 블라스트 연쇄 방벽',
    hint: '장갑 방벽 너머의 블라스트 두 개를 하나의 연쇄로 잇으세요',
    par: 2, shots: 3, volley: 3, pulses: 0,
    cores: [
      { t: 'blast', x: 130, y: 280, p: 1 },
      { t: 'pole', x: 230, y: 280, p: -1 },
      { t: 'pole', x: 290, y: 280, p: 1 },
      { t: 'pole', x: 350, y: 280, p: -1 },
      { t: 'blast', x: 410, y: 280, p: 1 },
      { t: 'armor', x: 130, y: 400, p: -1 },
      { t: 'armor', x: 230, y: 400, p: 1 },
      { t: 'armor', x: 330, y: 400, p: -1 },
      { t: 'armor', x: 430, y: 400, p: 1 },
    ],
  },
  {
    name: '14. 장갑 고리',
    hint: '장갑 고리 속 블라스트를 깨우세요. 펄스도 쓸 수 있습니다',
    par: 1, shots: 4, volley: 3, pulses: 1,
    cores: [
      { t: 'blast', x: 270, y: 330, p: 1 },
      ...ring(270, 330, 72, 6, (x, y, k) => ({ t: 'armor', x, y, p: k % 2 ? 1 : -1 })),
      { t: 'split', x: 110, y: 470, p: -1 },
      { t: 'split', x: 430, y: 470, p: -1 },
    ],
  },
  {
    name: '15. 복합 보스 웨이브',
    hint: '블라스트 코어로 보스 고리를 연쇄 기폭하세요',
    par: 2, shots: 4, volley: 3, pulses: 0,
    cores: [
      { t: 'boss', x: 270, y: 260, p: 1 },
      ...[0, 1, 2, 3, 4, 5].map((k) => ({
        t: 'pole',
        x: Math.round(270 + 75 * Math.cos((k * Math.PI) / 3)),
        y: Math.round(260 + 75 * Math.sin((k * Math.PI) / 3)),
        p: -1,
      })),
      { t: 'blast', x: 120, y: 380, p: 1 },
      { t: 'blast', x: 420, y: 380, p: 1 },
      { t: 'gem', x: 270, y: 110 },
    ],
    steel: [[200, 400, 340, 400], [30, 560, 110, 500], [510, 560, 430, 500]],
  },
];

export const ARCADE = {
  startRows: 4,
  topY: 110,
  // 94px 간격: 동색 쌍은 인력으로 ~90px(연쇄 도달 92px 이내), 이색 쌍은 척력으로 ~98px(범위 밖)
  rowSpacing: 94,
  slots: [82, 176, 270, 364, 458],
  baseSpeed: 8,
  accel: 0.05,
  maxSpeed: 24,
  maxPulses: 2,
  pulseRegen: 12,
  volley: 3,
  weights: [['pole', 0.68], ['blast', 0.1], ['armor', 0.1], ['split', 0.07], ['gem', 0.05]],
};

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
