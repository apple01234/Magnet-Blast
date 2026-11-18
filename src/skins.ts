// 블록 스킨 (상점에서 코인으로 사는 꾸미기 아이템). 색 순서는 모든 스킨이 같아야 컬러 폭탄이 같은 규칙으로 동작한다
export type SkinStyle = 'tile' | 'neon' | 'candy' | 'metal' | 'gem';
export interface Skin { id: string; name: string; price: number; style: SkinStyle; colors: string[]; desc: string }

export const SKINS: Skin[] = [
  { id: 'classic', name: '클래식', price: 0, style: 'tile', desc: '두툼한 기본 타일',
    colors: ['#ff6b6b', '#ffa94d', '#ffd43b', '#69db7c', '#4dabf7', '#9775fa', '#f783ac', '#38d9a9'] },
  { id: 'pastel', name: '파스텔', price: 200, style: 'tile', desc: '눈이 편한 부드러운 색',
    colors: ['#ff9aa2', '#ffc79a', '#ffe08a', '#a8e6a3', '#9ad0ff', '#c3b1ff', '#ffb3d9', '#8fe3cf'] },
  { id: 'neon', name: '네온', price: 400, style: 'neon', desc: '어둠 속에서 빛나는 테두리',
    colors: ['#ff4d6d', '#ff9f1c', '#ffe600', '#39ff88', '#2ee6ff', '#b65cff', '#ff4fd8', '#00ffc8'] },
  { id: 'candy', name: '캔디', price: 400, style: 'candy', desc: '말랑하고 반짝이는 젤리',
    colors: ['#ff5c7a', '#ff9447', '#ffcf33', '#4fd67a', '#3fa9ff', '#8c6bff', '#ff6fc0', '#26d4b0'] },
  { id: 'metal', name: '메탈', price: 600, style: 'metal', desc: '묵직한 금속판',
    colors: ['#d9534f', '#e0873a', '#d6b43a', '#4caf6a', '#3d8fd6', '#7a5cd6', '#d65c9e', '#2fb39a'] },
  { id: 'gem', name: '보석', price: 900, style: 'gem', desc: '빛을 쪼개는 보석 단면',
    colors: ['#ff3b5c', '#ff8a1f', '#ffd21f', '#22d36b', '#1fa2ff', '#9b5bff', '#ff4fb8', '#14d9b6'] },
];

export const skinById = (id: string) => SKINS.find((s) => s.id === id) || SKINS[0];
export const hexToInt = (hex: string) => parseInt(hex.slice(1), 16);
