// 캔버스로 직접 굽는 텍스처: 스킨별 블록, 자석 바늘, 고정 극, 카드, 종이 결, 폭발 딱지
import Phaser from 'phaser';
import { CARD_COLORS, GOLD, type CardColor } from './data';
import { skinById, type Skin } from './skins';

export const TEX = 128; // 블록 텍스처 한 변 (px)
export const CELL_IN_TEX = 112; // 텍스처 안에서 한 칸이 차지하는 크기 (아래 두께가 칸 밖으로 살짝 나온다)

function rrect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function shade(hex: string, k: number) {
  const n = parseInt(hex.slice(1), 16);
  const f = (v: number) => Math.max(0, Math.min(255, Math.round(v + (k > 0 ? (255 - v) * k : v * k))));
  return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`;
}

function canvasTex(scene: Phaser.Scene, key: string, w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void) {
  if (scene.textures.exists(key)) return;
  const tex = scene.textures.createCanvas(key, w, h)!;
  const ctx = tex.getContext();
  draw(ctx);
  tex.refresh();
}

// 블록 한 칸 (중심 기준, 한 변 s)
function drawBlock(ctx: CanvasRenderingContext2D, s: number, base: string, style: Skin['style'], gold: boolean) {
  const h = s / 2 - s * 0.05;
  if (style === 'neon') {
    ctx.shadowColor = base; ctx.shadowBlur = s * 0.14;
    ctx.fillStyle = shade(base, -0.82);
    rrect(ctx, -h, -h, h * 2, h * 2, s * 0.16); ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = base; ctx.lineWidth = s * 0.08;
    rrect(ctx, -h + s * 0.05, -h + s * 0.05, h * 2 - s * 0.1, h * 2 - s * 0.1, s * 0.12); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineWidth = s * 0.025;
    rrect(ctx, -h + s * 0.05, -h + s * 0.05, h * 2 - s * 0.1, h * 2 - s * 0.1, s * 0.12); ctx.stroke();
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, h);
    g.addColorStop(0, shade(base, -0.3).replace('rgb', 'rgba').replace(')', ',0.55)'));
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g; rrect(ctx, -h, -h, h * 2, h * 2, s * 0.16); ctx.fill();
  } else if (style === 'candy') {
    const r = s * 0.3;
    ctx.fillStyle = shade(base, -0.4);
    rrect(ctx, -h, -h + s * 0.07, h * 2, h * 2, r); ctx.fill();
    const g = ctx.createRadialGradient(-h * 0.3, -h * 0.4, s * 0.05, 0, 0, h * 1.5);
    g.addColorStop(0, shade(base, 0.55)); g.addColorStop(0.55, base); g.addColorStop(1, shade(base, -0.2));
    ctx.fillStyle = g; rrect(ctx, -h, -h, h * 2, h * 2 - s * 0.06, r); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    ctx.beginPath(); ctx.ellipse(-h * 0.35, -h * 0.55, h * 0.42, h * 0.18, -0.35, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.beginPath(); ctx.arc(h * 0.5, h * 0.45, s * 0.05, 0, Math.PI * 2); ctx.fill();
  } else if (style === 'metal') {
    const r = s * 0.08;
    ctx.fillStyle = shade(base, -0.6);
    rrect(ctx, -h, -h + s * 0.07, h * 2, h * 2, r); ctx.fill();
    const g = ctx.createLinearGradient(-h, -h, h, h);
    g.addColorStop(0, shade(base, 0.45)); g.addColorStop(0.45, shade(base, 0.05)); g.addColorStop(0.55, shade(base, -0.15)); g.addColorStop(1, shade(base, -0.35));
    ctx.fillStyle = g; rrect(ctx, -h, -h, h * 2, h * 2 - s * 0.06, r); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = s * 0.03;
    rrect(ctx, -h + s * 0.08, -h + s * 0.08, h * 2 - s * 0.16, h * 2 - s * 0.22, r); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    for (const [x, y] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { ctx.beginPath(); ctx.arc(x * h * 0.72, y * h * 0.68, s * 0.035, 0, Math.PI * 2); ctx.fill(); }
  } else if (style === 'gem') {
    const i = h * 0.45;
    ctx.fillStyle = shade(base, -0.55);
    rrect(ctx, -h, -h + s * 0.07, h * 2, h * 2, s * 0.06); ctx.fill();
    const face = (pts: number[][], col: string) => { ctx.fillStyle = col; ctx.beginPath(); pts.forEach(([x, y], k) => (k ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath(); ctx.fill(); };
    face([[-h, -h], [h, -h], [i, -i], [-i, -i]], shade(base, 0.45));
    face([[-h, -h], [-i, -i], [-i, i], [-h, h]], shade(base, 0.15));
    face([[h, -h], [h, h], [i, i], [i, -i]], shade(base, -0.2));
    face([[-h, h], [-i, i], [i, i], [h, h]], shade(base, -0.38));
    const g = ctx.createLinearGradient(-i, -i, i, i);
    g.addColorStop(0, shade(base, 0.35)); g.addColorStop(1, base);
    ctx.fillStyle = g; ctx.fillRect(-i, -i, i * 2, i * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.65)';
    face([[-i, -i], [-i * 0.2, -i], [-i, -i * 0.2]], 'rgba(255,255,255,0.65)');
  } else if (style === 'phonk') {
    // 퐁크: 각진 크롬 판 + VHS 색 번짐(청록·빨강이 어긋난 테두리) + 주사선 + 옆으로 밀린 글리치 띠
    const r = s * 0.05, o = s * 0.03, ih = h - s * 0.1;
    ctx.fillStyle = '#000';
    rrect(ctx, -h, -h + s * 0.07, h * 2, h * 2, r); ctx.fill();
    ctx.fillStyle = shade(base, -0.8);
    rrect(ctx, -h, -h, h * 2, h * 2 - s * 0.04, r); ctx.fill();
    ctx.lineWidth = s * 0.05;
    ctx.strokeStyle = 'rgba(0,240,255,0.75)'; rrect(ctx, -h + s * 0.05 - o, -h + s * 0.05, h * 2 - s * 0.1, h * 2 - s * 0.14, r); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,20,70,0.85)'; rrect(ctx, -h + s * 0.05 + o, -h + s * 0.05, h * 2 - s * 0.1, h * 2 - s * 0.14, r); ctx.stroke();
    // 크롬: 가운데에서 명암이 확 꺾이는 세로 그라데이션
    const g = ctx.createLinearGradient(0, -ih, 0, ih);
    g.addColorStop(0, shade(base, 0.6)); g.addColorStop(0.46, shade(base, 0.08)); g.addColorStop(0.5, shade(base, -0.45)); g.addColorStop(1, shade(base, -0.05));
    ctx.fillStyle = g; rrect(ctx, -ih, -ih, ih * 2, ih * 2 - s * 0.04, r); ctx.fill();
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    for (let y = -ih + s * 0.03; y < ih - s * 0.04; y += s * 0.06) ctx.fillRect(-ih, y, ih * 2, s * 0.022);
    ctx.fillStyle = shade(base, 0.35);
    ctx.fillRect(-ih + s * 0.1, ih * 0.28, ih * 2 - s * 0.06, s * 0.06);
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.fillRect(-ih + s * 0.06, -ih + s * 0.06, ih * 0.7, s * 0.035);
  } else {
    // tile: 평평한 색면 + 잉크 외곽선 + 아래 두께 + 왼쪽 위 짧은 광택 획
    const r = s * 0.14, ink = '#1f1d1a';
    ctx.fillStyle = ink;
    rrect(ctx, -h, -h + s * 0.02, h * 2, h * 2 + s * 0.06, r); ctx.fill();
    ctx.fillStyle = shade(base, -0.28);
    rrect(ctx, -h + s * 0.04, -h + s * 0.04, h * 2 - s * 0.08, h * 2 - s * 0.02, r * 0.8); ctx.fill();
    ctx.fillStyle = gold ? GOLD : base;
    rrect(ctx, -h + s * 0.04, -h + s * 0.04, h * 2 - s * 0.08, h * 2 - s * 0.14, r * 0.8); ctx.fill();
    ctx.strokeStyle = 'rgba(255,250,235,0.8)'; ctx.lineWidth = s * 0.05; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-h + s * 0.16, -h + s * 0.32); ctx.lineTo(-h + s * 0.16, -h + s * 0.16); ctx.lineTo(-h + s * 0.34, -h + s * 0.16); ctx.stroke();
  }
  if (gold) {
    ctx.fillStyle = style === 'neon' ? GOLD : '#1f1d1a';
    ctx.font = `900 ${s * 0.5}px system-ui, sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('★', 0, s * 0.03);
  }
}

// 스킨 하나의 블록 텍스처 9장 (색 8 + 황금). 키: blk-<skin>-<0..7|gold>
export function ensureSkin(scene: Phaser.Scene, skinId: string) {
  const skin = skinById(skinId);
  const keys = [...skin.colors.map((_, i) => String(i)), 'gold'];
  for (const k of keys) {
    canvasTex(scene, `blk-${skin.id}-${k}`, TEX, TEX, (ctx) => {
      ctx.translate(TEX / 2, TEX / 2);
      drawBlock(ctx, CELL_IN_TEX, k === 'gold' ? GOLD : skin.colors[Number(k)], skin.style, k === 'gold');
    });
  }
}
// 테마 바탕색으로 종이 결 텍스처를 만든다 (밝은 바탕은 갈색 얼룩, 어두운 바탕은 밝은 먼지)
export function ensurePaper(scene: Phaser.Scene, color: number) {
  const key = `paper-${color.toString(16)}`;
  canvasTex(scene, key, 256, 256, (ctx) => {
    ctx.fillStyle = '#' + color.toString(16).padStart(6, '0'); ctx.fillRect(0, 0, 256, 256);
    const dark = 0.299 * (color >> 16) + 0.587 * ((color >> 8) & 255) + 0.114 * (color & 255) < 128;
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 2600; i++) {
      const v = (rnd() < 0.5) !== dark ? '120,105,80' : '255,255,245';
      ctx.fillStyle = `rgba(${v},${(dark ? 0.02 : 0.04) + rnd() * 0.07})`;
      ctx.fillRect(rnd() * 256, rnd() * 256, 1 + rnd() * 2, 1 + rnd() * 2);
    }
  });
  return key;
}
export const blockKey = (skinId: string, color: number, gold: boolean) => `blk-${skinById(skinId).id}-${gold ? 'gold' : color}`;

export function makeBaseTextures(scene: Phaser.Scene) {
  const s = CELL_IN_TEX, h = s / 2 - s * 0.05;
  // 회전 자석 바늘. 빨강이 N
  canvasTex(scene, 'needle', TEX, TEX, (ctx) => {
    ctx.translate(TEX / 2, TEX / 2);
    const L = s * 0.66, W = s * 0.17;
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#1f1d1a'; ctx.lineWidth = s * 0.05;
    ctx.fillStyle = '#2b59c3';
    rrect(ctx, -W / 2, -W * 0.2, W, L / 2 + W * 0.2, W / 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#e5452f';
    ctx.beginPath(); ctx.moveTo(0, -L / 2); ctx.lineTo(W * 0.85, W * 0.1); ctx.lineTo(-W * 0.85, W * 0.1); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#faf4e6';
    ctx.beginPath(); ctx.arc(0, 0, W * 0.34, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  });
  // 고정 극: 극 색 테두리 + 원형 배지 글자
  for (const pole of ['N', 'S']) {
    canvasTex(scene, `pole-${pole}`, TEX, TEX, (ctx) => {
      ctx.translate(TEX / 2, TEX / 2);
      const col = pole === 'N' ? '#e5452f' : '#2b59c3', r = s * 0.14;
      ctx.strokeStyle = col; ctx.lineWidth = s * 0.09;
      rrect(ctx, -h + s * 0.1, -h + s * 0.1, h * 2 - s * 0.2, h * 2 - s * 0.26, r * 0.7); ctx.stroke();
      ctx.fillStyle = col; ctx.strokeStyle = '#1f1d1a'; ctx.lineWidth = s * 0.045;
      ctx.beginPath(); ctx.arc(0, -s * 0.03, s * 0.22, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#faf4e6'; ctx.font = `900 ${s * 0.27}px system-ui, sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(pole, 0, -s * 0.015);
    });
  }
  canvasTex(scene, 'flash', TEX, TEX, (ctx) => {
    ctx.translate(TEX / 2, TEX / 2);
    ctx.fillStyle = '#fff'; rrect(ctx, -h, -h, h * 2, h * 2 + s * 0.01, s * 0.18); ctx.fill();
  });
  canvasTex(scene, 'shadow', TEX, TEX, (ctx) => {
    ctx.translate(TEX / 2, TEX / 2);
    ctx.fillStyle = 'rgba(31,29,26,0.55)'; rrect(ctx, -h, -h, h * 2, h * 2, s * 0.14); ctx.fill();
  });
  canvasTex(scene, 'shard', 16, 16, (ctx) => { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, 16, 16); });
  // 충격파 고리 (얇은 원)
  canvasTex(scene, 'ring', 128, 128, (ctx) => {
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 9;
    ctx.beginPath(); ctx.arc(64, 64, 56, 0, Math.PI * 2); ctx.stroke();
  });
  // 만화 폭발 딱지: 노란 별 + 빨간 속 + 잉크 외곽선
  canvasTex(scene, 'burst', 256, 256, (ctx) => {
    const star = (n: number, ro: number, ri: number, wob: number) => {
      ctx.beginPath();
      for (let i = 0; i < n * 2; i++) {
        const a = (i / (n * 2)) * Math.PI * 2 - Math.PI / 2, r = (i % 2 ? ri : ro) * (1 + Math.sin(i * 2.7) * wob);
        const x = 128 + Math.cos(a) * r, y = 128 + Math.sin(a) * r;
        if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y);
      }
      ctx.closePath();
    };
    ctx.lineJoin = 'round'; ctx.lineWidth = 8; ctx.strokeStyle = '#1f1d1a';
    star(13, 118, 74, 0.08); ctx.fillStyle = '#f5bf2a'; ctx.fill(); ctx.stroke();
    star(11, 72, 44, 0.1); ctx.fillStyle = '#e5452f'; ctx.fill(); ctx.lineWidth = 6; ctx.stroke();
  });
  // 카드 앞면 (2배 해상도로 굽고 0.5배로 그린다)
  for (const [name, col] of Object.entries(CARD_COLORS) as [CardColor, number][]) {
    canvasTex(scene, `card-${name}`, 256, 256, (ctx) => {
      ctx.translate(38, 0); // 2의 거듭제곱 크기 캔버스 가운데에 180x256 카드
      const hx = '#' + col.toString(16).padStart(6, '0');
      ctx.fillStyle = '#1f1d1a'; rrect(ctx, 12, 12, 164, 240, 16); ctx.fill();
      ctx.fillStyle = '#1f1d1a'; rrect(ctx, 2, 2, 164, 240, 16); ctx.fill();
      ctx.fillStyle = '#faf4e6'; rrect(ctx, 8, 8, 152, 228, 12); ctx.fill();
      ctx.fillStyle = hx; rrect(ctx, 16, 16, 136, 212, 8); ctx.fill();
      ctx.fillStyle = '#faf4e6'; ctx.strokeStyle = '#1f1d1a'; ctx.lineWidth = 5;
      ctx.beginPath(); ctx.arc(84, 112, 50, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    });
  }
  canvasTex(scene, 'card-shine', 256, 256, (ctx) => {
    ctx.translate(38, 0);
    const g = ctx.createLinearGradient(0, 0, 180, 256);
    g.addColorStop(0.3, 'rgba(255,255,255,0)'); g.addColorStop(0.48, 'rgba(255,255,255,0.55)'); g.addColorStop(0.62, 'rgba(255,255,255,0)');
    ctx.fillStyle = g; rrect(ctx, 16, 16, 136, 212, 8); ctx.fill();
  });
  // 언어 버튼용 지구본 아이콘 (흰색, 버튼에서 색을 입힌다)
  canvasTex(scene, 'globe', 128, 128, (ctx) => {
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 9;
    ctx.beginPath(); ctx.arc(64, 64, 52, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(64, 64, 22, 52, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(12, 64); ctx.lineTo(116, 64); ctx.stroke();
    ctx.lineWidth = 7;
    ctx.beginPath(); ctx.moveTo(22, 38); ctx.quadraticCurveTo(64, 46, 106, 38); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(22, 90); ctx.quadraticCurveTo(64, 82, 106, 90); ctx.stroke();
  });
  ensureSkin(scene, 'classic');
}
