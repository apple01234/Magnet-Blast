// 런타임에 캔버스로 굽는 텍스처: 스킨별 블록, 자석 바늘, 고정 극 배지, 카드 앞면, 배경 그라데이션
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
  } else {
    // tile: 아래 두께(어두운 판) → 윗면 그라데이션 → 광택 → 외곽선
    const r = s * 0.18;
    ctx.fillStyle = shade(base, -0.45);
    rrect(ctx, -h, -h + s * 0.07, h * 2, h * 2, r); ctx.fill();
    const g = ctx.createLinearGradient(0, -h, 0, h);
    if (gold) { g.addColorStop(0, '#fff3b0'); g.addColorStop(0.5, GOLD); g.addColorStop(1, '#d9820b'); }
    else { g.addColorStop(0, shade(base, 0.22)); g.addColorStop(1, shade(base, -0.08)); }
    ctx.fillStyle = g; rrect(ctx, -h, -h, h * 2, h * 2 - s * 0.06, r); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    rrect(ctx, -h + s * 0.08, -h + s * 0.06, h * 1.3, s * 0.12, s * 0.06); ctx.fill();
    ctx.strokeStyle = shade(base, -0.5); ctx.lineWidth = Math.max(1, s * 0.045);
    rrect(ctx, -h, -h, h * 2, h * 2 - s * 0.06 + s * 0.07, r); ctx.stroke();
  }
  if (gold) {
    ctx.fillStyle = style === 'neon' ? GOLD : '#7a4a00';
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
export const blockKey = (skinId: string, color: number, gold: boolean) => `blk-${skinById(skinId).id}-${gold ? 'gold' : color}`;

export function makeBaseTextures(scene: Phaser.Scene) {
  const s = CELL_IN_TEX, h = s / 2 - s * 0.05;
  // 회전 자석: 나침반 바늘. 빨간 화살촉 = N극(위), 파란 꼬리 = S극. 눈이 덜 피로하도록 가늘게
  canvasTex(scene, 'needle', TEX, TEX, (ctx) => {
    ctx.translate(TEX / 2, TEX / 2);
    const L = s * 0.64, W = s * 0.15;
    ctx.fillStyle = 'rgba(20,24,52,0.28)';
    rrect(ctx, -W * 0.9, -L / 2 - W * 0.3, W * 1.8, L + W * 0.5, W * 0.9); ctx.fill();
    ctx.fillStyle = '#5b8fe0';
    rrect(ctx, -W / 2, 0, W, L / 2, W / 2); ctx.fill();
    ctx.fillStyle = '#ef5a68';
    ctx.beginPath(); ctx.moveTo(0, -L / 2); ctx.lineTo(W * 0.85, 0); ctx.lineTo(-W * 0.85, 0); ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.beginPath(); ctx.arc(0, 0, W * 0.32, 0, Math.PI * 2); ctx.fill();
  });
  // 고정 극: 극 색 테두리 + 원형 배지 글자
  for (const pole of ['N', 'S']) {
    canvasTex(scene, `pole-${pole}`, TEX, TEX, (ctx) => {
      ctx.translate(TEX / 2, TEX / 2);
      const col = pole === 'N' ? '#ef5a68' : '#5b8fe0', r = s * 0.18;
      ctx.strokeStyle = col; ctx.lineWidth = s * 0.08;
      rrect(ctx, -h + s * 0.06, -h + s * 0.06, h * 2 - s * 0.12, h * 2 - s * 0.12, r * 0.8); ctx.stroke();
      ctx.fillStyle = col;
      ctx.beginPath(); ctx.arc(0, 0, s * 0.22, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.font = `900 ${s * 0.26}px system-ui, sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(pole, 0, s * 0.015);
    });
  }
  canvasTex(scene, 'flash', TEX, TEX, (ctx) => {
    ctx.translate(TEX / 2, TEX / 2);
    ctx.fillStyle = '#fff'; rrect(ctx, -h, -h, h * 2, h * 2 + s * 0.01, s * 0.18); ctx.fill();
  });
  canvasTex(scene, 'shadow', TEX, TEX, (ctx) => {
    ctx.translate(TEX / 2, TEX / 2);
    ctx.fillStyle = 'rgba(0,0,0,0.38)'; rrect(ctx, -h, -h, h * 2, h * 2, s * 0.18); ctx.fill();
  });
  canvasTex(scene, 'shard', 16, 16, (ctx) => { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, 16, 16); });
  canvasTex(scene, 'bg-radial', 256, 256, (ctx) => {
    const g = ctx.createRadialGradient(128, 110, 0, 128, 110, 190);
    g.addColorStop(0, '#221a52'); g.addColorStop(1, '#0b0d1c');
    ctx.fillStyle = g; ctx.fillRect(0, 0, 256, 256);
  });
  // 카드 앞면 (2배 해상도로 굽고 0.5배로 그린다)
  for (const [name, col] of Object.entries(CARD_COLORS) as [CardColor, number][]) {
    canvasTex(scene, `card-${name}`, 180, 256, (ctx) => {
      const hex = '#' + col.toString(16).padStart(6, '0');
      ctx.fillStyle = 'rgba(0,0,0,0.35)'; rrect(ctx, 4, 12, 172, 240, 22); ctx.fill();
      ctx.fillStyle = '#fff'; rrect(ctx, 4, 4, 172, 240, 22); ctx.fill();
      const g = ctx.createLinearGradient(0, 10, 0, 238);
      g.addColorStop(0, shade(hex, 0.18)); g.addColorStop(1, shade(hex, -0.12));
      ctx.fillStyle = g; rrect(ctx, 11, 11, 158, 226, 16); ctx.fill();
      ctx.save(); ctx.translate(90, 112); ctx.rotate(0.49);
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.ellipse(0, 0, 50, 72, 0, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    });
  }
  canvasTex(scene, 'card-shine', 180, 256, (ctx) => {
    const g = ctx.createLinearGradient(0, 0, 180, 256);
    g.addColorStop(0.3, 'rgba(255,255,255,0)'); g.addColorStop(0.48, 'rgba(255,255,255,0.55)'); g.addColorStop(0.62, 'rgba(255,255,255,0)');
    ctx.fillStyle = g; rrect(ctx, 11, 11, 158, 226, 16); ctx.fill();
  });
  // 앱 아이콘·타이틀용 로고 블록
  ensureSkin(scene, 'classic');
}
