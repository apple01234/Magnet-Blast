// 블록 스킨. 색 순서는 스킨끼리 같아야 한다 (컬러 폭탄이 색 번호로 판정함)
export type SkinStyle = 'tile' | 'neon' | 'candy' | 'metal' | 'gem' | 'phonk' | 'magical' | 'pixel' | 'ink' | 'tidal' | 'sakura' | 'holo';
// 화면 테마: 스킨을 바꾸면 배경·보드·패널·버튼 색도 같이 바뀐다
export interface Theme {
  paper: number; paper2: number; card: number; ink: number; // 배경, 진한 배경, 패널, 테두리·그림자
  text: string; dim: string; light: string; // 기본 글자, 흐린 글자, 진한 바탕 위 글자
  plate: number; cellA: number; cellB: number; rivet: number; // 보드 철판과 칸
  red: number; blue: number; yellow: number; green: number;
  grid: number; // 배경 모눈 색
}
// 효과음 음색: 합성음 파형과 음 높이, 샘플 재생 속도, 스킨별 음계와 배음
export interface Voice {
  wave: OscillatorType; pitch: number; rate: number;
  minor?: boolean; bell?: boolean; cowbell?: boolean; drive?: boolean; pentatonic?: boolean; underwater?: boolean;
  overtone?: { wave: OscillatorType; ratio: number; durationScale: number; gain: number };
}
// langMusic: 타이틀·게임 모두 지금 언어의 노래를 튼다 (bgm_<스킨>_<언어>.mp3)
export interface Skin { id: string; price: number; style: SkinStyle; colors: string[]; theme: Theme; voice: Voice; langMusic?: boolean; audioSprite?: string; hidden?: boolean } // 이름은 i18n 의 skin.<id>

export const SKINS: Skin[] = [
  { id: 'classic', price: 0, style: 'tile',
    colors: ['#e5452f', '#f08a24', '#f5bf2a', '#3aa35f', '#2f7fd6', '#8a55c4', '#e4609b', '#1fa89d'],
    theme: { paper: 0xf3ebda, paper2: 0xe5dac2, card: 0xfbf6ea, ink: 0x1d1a16, text: '#1d1a16', dim: '#756a5a', light: '#fbf6ea', plate: 0x262320, cellA: 0x332f2a, cellB: 0x2e2a25, rivet: 0x9c9284, red: 0xe5452f, blue: 0x2b59c3, yellow: 0xf4bc28, green: 0x2d9b58, grid: 0x1d1a16 },
    voice: { wave: 'triangle', pitch: 1, rate: 1 } },
  { id: 'pastel', price: 200, style: 'tile',
    colors: ['#ff9aa2', '#ffc79a', '#ffe08a', '#a8e6a3', '#9ad0ff', '#c3b1ff', '#ffb3d9', '#8fe3cf'],
    theme: { paper: 0xf8eef2, paper2: 0xecdbe5, card: 0xfffafc, ink: 0x4d3b57, text: '#4d3b57', dim: '#9a87a3', light: '#fffafc', plate: 0x6b5878, cellA: 0x7a6787, cellB: 0x74617f, rivet: 0xd9c6e0, red: 0xe9707f, blue: 0x7393dc, yellow: 0xf6cf74, green: 0x74c497, grid: 0x8a6f99 },
    voice: { wave: 'sine', pitch: 1.12, rate: 1.1 } },
  { id: 'neon', price: 400, style: 'neon',
    colors: ['#ff4d6d', '#ff9f1c', '#ffe600', '#39ff88', '#2ee6ff', '#b65cff', '#ff4fd8', '#00ffc8'],
    theme: { paper: 0x0e0c19, paper2: 0x2a2448, card: 0x231d3d, ink: 0x000000, text: '#f2eeff', dim: '#8d86b3', light: '#f2eeff', plate: 0x07060e, cellA: 0x141126, cellB: 0x110f21, rivet: 0x2ee6ff, red: 0xff3d6e, blue: 0x1fb8ff, yellow: 0xffe14a, green: 0x2bdc8a, grid: 0x6c5cff },
    voice: { wave: 'square', pitch: 1, rate: 1.06, minor: true } },
  { id: 'candy', price: 400, style: 'candy',
    colors: ['#ff5c7a', '#ff9447', '#ffcf33', '#4fd67a', '#3fa9ff', '#8c6bff', '#ff6fc0', '#26d4b0'],
    theme: { paper: 0xfff1e6, paper2: 0xffdccb, card: 0xfffaf5, ink: 0x5c2340, text: '#5c2340', dim: '#a97286', light: '#fffaf5', plate: 0x8c3a62, cellA: 0x9b4870, cellB: 0x94426a, rivet: 0xffc2d8, red: 0xff5c7a, blue: 0x4aa3ff, yellow: 0xffc93c, green: 0x3fcf86, grid: 0xd96a93 },
    voice: { wave: 'sine', pitch: 1.26, rate: 1.2 } },
  { id: 'metal', price: 600, style: 'metal',
    colors: ['#d9534f', '#e0873a', '#d6b43a', '#4caf6a', '#3d8fd6', '#7a5cd6', '#d65c9e', '#2fb39a'],
    theme: { paper: 0xd5dade, paper2: 0xbfc6cc, card: 0xedf0f2, ink: 0x1c2126, text: '#1c2126', dim: '#68727c', light: '#edf0f2', plate: 0x30373f, cellA: 0x3b434c, cellB: 0x373e47, rivet: 0xa9b2bb, red: 0xc94a3f, blue: 0x2f6fb3, yellow: 0xe0a92e, green: 0x3d9466, grid: 0x1c2126 },
    voice: { wave: 'sawtooth', pitch: 0.75, rate: 0.82, minor: true } },
  { id: 'gem', price: 900, style: 'gem',
    colors: ['#ff3b5c', '#ff8a1f', '#ffd21f', '#22d36b', '#1fa2ff', '#9b5bff', '#ff4fb8', '#14d9b6'],
    theme: { paper: 0x2a1220, paper2: 0x52293f, card: 0x4a2438, ink: 0x0e0509, text: '#f7e6cf', dim: '#b5948a', light: '#f7e6cf', plate: 0x14070e, cellA: 0x221019, cellB: 0x1d0d15, rivet: 0xd9a441, red: 0xe23a5a, blue: 0x2d8cf0, yellow: 0xe0b04a, green: 0x1fbf7a, grid: 0xd9a441 },
    voice: { wave: 'sine', pitch: 1.5, rate: 1.12, bell: true } },
  // 퐁크: 검은 바탕에 보라·핏빛 빨강, 굵은 검정 외곽선의 크롬 블록과 VHS 색 번짐. 카우벨·808·디스토션 효과음, 언어마다 다른 노래
  { id: 'phonk', price: 2500, style: 'phonk', langMusic: true,
    colors: ['#ff1f4b', '#ff6a1a', '#ffd23f', '#46e04a', '#21d4ff', '#9b3cff', '#ff2fb0', '#14e0c0'],
    theme: { paper: 0x09070d, paper2: 0x241133, card: 0x1a0f26, ink: 0x000000, text: '#f3ecff', dim: '#9a86b5', light: '#f3ecff', plate: 0x07050b, cellA: 0x1d1528, cellB: 0x181121, rivet: 0xff1f4b, red: 0xe0143c, blue: 0x7b2cff, yellow: 0xe8e4f0, green: 0x18c98a, grid: 0x9b3cff },
    voice: { wave: 'square', pitch: 0.84, rate: 0.82, minor: true, cowbell: true, drive: true } },
  // 마법소녀 별빛: 보랏빛 밤하늘에 라벤더·민트·핑크. 반짝이 별이 박힌 말랑한 젤리 블록, 맑은 종소리
  { id: 'magical', price: 1500, style: 'magical',
    colors: ['#ff4d6a', '#ffa25e', '#ffe066', '#72e39a', '#62b0ff', '#a98bff', '#ff8ee0', '#4fe0d2'],
    theme: { paper: 0x2a2150, paper2: 0x4a3c82, card: 0x3a2e6c, ink: 0x140e2e, text: '#fdf3ff', dim: '#b8a8e2', light: '#fdf3ff', plate: 0x1b1540, cellA: 0x282058, cellB: 0x231c4f, rivet: 0xffc7f0, red: 0xff7eb6, blue: 0x8fb4ff, yellow: 0xffe08a, green: 0x6fe6c8, grid: 0xc9a8ff },
    voice: { wave: 'sine', pitch: 1.4, rate: 1.15, bell: true } },
  // 8비트 도트: 오래된 게임기 남색 화면, 거친 도트 블록과 칩튠 사각파
  { id: 'pixel', price: 1000, style: 'pixel', hidden: true,
    colors: ['#e43b44', '#f77622', '#fee761', '#63c74d', '#3e8ed0', '#9a4fd6', '#f56fc6', '#2ce8c5'],
    theme: { paper: 0x1a1c2c, paper2: 0x333c57, card: 0x29304f, ink: 0x000000, text: '#f4f4f4', dim: '#94b0c2', light: '#f4f4f4', plate: 0x0b0c16, cellA: 0x1d2036, cellB: 0x181a2e, rivet: 0x38b764, red: 0xe43b44, blue: 0x3b5dc9, yellow: 0xffcd75, green: 0x38b764, grid: 0x41a6f6 },
    voice: { wave: 'square', pitch: 1.1, rate: 1.1 } },
  { id: 'tidal', price: 1000, style: 'tidal', audioSprite: 'sfx_tidal',
    colors: ['#f96e75', '#ffa456', '#f8d36b', '#79db92', '#6daaff', '#b28af3', '#f78dcc', '#39d7cc'],
    theme: { paper: 0x0e3543, paper2: 0x184c5a, card: 0x195362, ink: 0x061f29, text: '#e4fff7', dim: '#a2d5d7', light: '#e4fff7', plate: 0x091f2d, cellA: 0x123542, cellB: 0x10303e, rivet: 0x88dfd4, red: 0xffa199, blue: 0x82baff, yellow: 0xffd67d, green: 0x69e6b9, grid: 0x82d8d7 },
    voice: { wave: 'triangle', pitch: 0.8, rate: 0.88, minor: true, underwater: true } },
  // 수묵 동양풍: 한지 바탕, 먹 테두리, 번진 물감 블록과 붉은 낙관. 5음 음계의 뜯는 소리
  { id: 'ink', price: 2000, style: 'ink',
    colors: ['#c8372d', '#de7a2c', '#e2b23a', '#4f9a5a', '#3a6ea8', '#7a4f9a', '#d0628f', '#2f9a92'],
    theme: { paper: 0xf2e9d4, paper2: 0xe2d4b6, card: 0xfbf6ea, ink: 0x1a1714, text: '#1a1714', dim: '#7d7262', light: '#fbf6ea', plate: 0x3a332c, cellA: 0xe9dec4, cellB: 0xe3d7bb, rivet: 0xc8372d, red: 0xc8372d, blue: 0x2f4f7a, yellow: 0xd9a63a, green: 0x4f8a5a, grid: 0x1a1714 },
    voice: { wave: 'triangle', pitch: 0.9, rate: 0.95, bell: true, pentatonic: true } },
  // 벚꽃 학원: 칠판빛 보드, 에나멜 배지와 벚꽃. 나무 타악기와 현을 튕기는 소리
  { id: 'sakura', price: 1800, style: 'sakura', audioSprite: 'sfx_sakura',
    colors: ['#e8475f', '#f28a3c', '#f2c230', '#5cb874', '#4a8fe0', '#9467d6', '#ec6fb4', '#2fb5a6'],
    theme: { paper: 0xfbecef, paper2: 0xf2d6de, card: 0xfff8fa, ink: 0x4a2838, text: '#4a2838', dim: '#9c7282', light: '#fff8fa', plate: 0x3e5a4c, cellA: 0x4a6a59, cellB: 0x456454, rivet: 0xf6b8cc, red: 0xe8475f, blue: 0x4a7fd0, yellow: 0xf2c230, green: 0x4fae6c, grid: 0xc9577e },
    voice: { wave: 'triangle', pitch: 0.96, rate: 1, pentatonic: true, overtone: { wave: 'sine', ratio: 2.04, durationScale: 0.42, gain: 0.38 } } },
  // 홀로그램 아이돌: 밤의 무대, 무지갯빛 필름과 반짝이·하트. 신스와 전자 타격음
  { id: 'holo', price: 2200, style: 'holo', audioSprite: 'sfx_holo',
    colors: ['#ff3346', '#ff9330', '#ffd84a', '#3fe08f', '#3fa2ff', '#9a66ff', '#ff62e6', '#2fe3d0'],
    theme: { paper: 0x16112b, paper2: 0x2b2152, card: 0x241a47, ink: 0x07040f, text: '#fdf0ff', dim: '#b0a2d8', light: '#fdf0ff', plate: 0x0c0920, cellA: 0x1b1638, cellB: 0x181332, rivet: 0xff8fe0, red: 0xff4f7b, blue: 0x5a8dff, yellow: 0xffd84a, green: 0x3fd08a, grid: 0x9a7cff },
    voice: { wave: 'triangle', pitch: 1.18, rate: 1, overtone: { wave: 'square', ratio: 1.5, durationScale: 0.58, gain: 0.24 } } },
];

export const skinById = (id: string) => SKINS.find((s) => s.id === id) || SKINS[0];
export const hexToInt = (hex: string) => parseInt(hex.slice(1), 16);
