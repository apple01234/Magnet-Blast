// 블록 스킨. 색 순서는 스킨끼리 같아야 한다 (컬러 폭탄이 색 번호로 판정함)
export type SkinStyle = 'tile' | 'neon' | 'candy' | 'metal' | 'gem';
export interface Skin { id: string; name: string; price: number; style: SkinStyle; colors: string[]; desc: string }

export const SKINS: Skin[] = [
  { id: 'classic', name: '기본', price: 0, style: 'tile', desc: '기본 타일',
    colors: ['#e5452f', '#f08a24', '#f5bf2a', '#3aa35f', '#2f7fd6', '#8a55c4', '#e4609b', '#1fa89d'] },
  { id: 'pastel', name: '파스텔', price: 200, style: 'tile', desc: '연한 색',
    colors: ['#ff9aa2', '#ffc79a', '#ffe08a', '#a8e6a3', '#9ad0ff', '#c3b1ff', '#ffb3d9', '#8fe3cf'] },
  { id: 'neon', name: '네온', price: 400, style: 'neon', desc: '빛나는 테두리',
    colors: ['#ff4d6d', '#ff9f1c', '#ffe600', '#39ff88', '#2ee6ff', '#b65cff', '#ff4fd8', '#00ffc8'] },
  { id: 'candy', name: '캔디', price: 400, style: 'candy', desc: '말랑한 젤리',
    colors: ['#ff5c7a', '#ff9447', '#ffcf33', '#4fd67a', '#3fa9ff', '#8c6bff', '#ff6fc0', '#26d4b0'] },
  { id: 'metal', name: '메탈', price: 600, style: 'metal', desc: '금속판',
    colors: ['#d9534f', '#e0873a', '#d6b43a', '#4caf6a', '#3d8fd6', '#7a5cd6', '#d65c9e', '#2fb39a'] },
  { id: 'gem', name: '보석', price: 900, style: 'gem', desc: '보석 단면',
    colors: ['#ff3b5c', '#ff8a1f', '#ffd21f', '#22d36b', '#1fa2ff', '#9b5bff', '#ff4fb8', '#14d9b6'] },
];

export const skinById = (id: string) => SKINS.find((s) => s.id === id) || SKINS[0];
export const hexToInt = (hex: string) => parseInt(hex.slice(1), 16);
