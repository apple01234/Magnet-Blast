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

const rgba = (hex: string, k: number, a: number) => shade(hex, k).replace('rgb', 'rgba').replace(')', `,${a})`);
// 오목한 네 갈래 반짝이 별
function spark4(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
  ctx.beginPath(); ctx.moveTo(x, y - r);
  ctx.quadraticCurveTo(x, y, x + r, y); ctx.quadraticCurveTo(x, y, x, y + r);
  ctx.quadraticCurveTo(x, y, x - r, y); ctx.quadraticCurveTo(x, y, x, y - r);
  ctx.closePath();
}
function star5(ctx: CanvasRenderingContext2D, x: number, y: number, ro: number, ri: number) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 - Math.PI / 2, r = i % 2 ? ri : ro;
    if (i) ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); else ctx.moveTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
  }
  ctx.closePath();
}

// 마법소녀: 말랑한 젤리 + 은은한 빛 번짐 + 얇은 흰 테두리 + 네 갈래 반짝이 별
function drawMagical(ctx: CanvasRenderingContext2D, s: number, h: number, base: string, gold: boolean) {
  const r = s * 0.27, bh = h * 2 - s * 0.05;
  const body = () => rrect(ctx, -h, -h, h * 2, bh, r);
  ctx.shadowColor = rgba(base, 0.2, 0.9); ctx.shadowBlur = s * 0.07;
  ctx.fillStyle = shade(base, -0.38); rrect(ctx, -h, -h + s * 0.06, h * 2, bh, r); ctx.fill();
  ctx.shadowBlur = 0;
  const g = ctx.createRadialGradient(-h * 0.35, -h * 0.4, s * 0.04, 0, 0, h * 1.55);
  g.addColorStop(0, shade(base, 0.62)); g.addColorStop(0.45, shade(base, 0.12)); g.addColorStop(1, shade(base, -0.18));
  ctx.fillStyle = g; body(); ctx.fill();
  ctx.save(); body(); ctx.clip();
  ctx.strokeStyle = 'rgba(255,255,255,0.32)'; ctx.lineWidth = s * 0.12; body(); ctx.stroke(); // 안쪽 빛
  const rim = ctx.createRadialGradient(h * 0.55, h * 0.6, 0, h * 0.55, h * 0.6, h * 0.9);
  rim.addColorStop(0, 'rgba(255,255,255,0.35)'); rim.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = rim; ctx.fillRect(-h, -h, h * 2, h * 2);
  ctx.fillStyle = 'rgba(255,255,255,0.38)'; // 위쪽 광택
  ctx.beginPath(); ctx.ellipse(-h * 0.05, -h * 0.68, h * 0.78, h * 0.3, 0, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  ctx.strokeStyle = 'rgba(255,255,255,0.92)'; ctx.lineWidth = s * 0.024; body(); ctx.stroke();
  if (gold) {
    ctx.lineJoin = 'round';
    star5(ctx, 0, -s * 0.01, s * 0.27, s * 0.12);
    ctx.fillStyle = '#fffbe8'; ctx.fill();
    ctx.strokeStyle = '#b77a12'; ctx.lineWidth = s * 0.035; ctx.stroke();
    ctx.fillStyle = '#fff'; spark4(ctx, h * 0.52, -h * 0.55, s * 0.11); ctx.fill();
  } else {
    ctx.fillStyle = '#fff';
    spark4(ctx, -h * 0.45, -h * 0.4, s * 0.14); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    spark4(ctx, h * 0.48, h * 0.36, s * 0.065); ctx.fill();
    ctx.beginPath(); ctx.arc(-h * 0.08, -h * 0.68, s * 0.022, 0, Math.PI * 2); ctx.fill();
  }
}

// 8비트 도트: 10×10 도트. 검은 테두리(모서리 한 칸 비움), 왼쪽 위 밝은 도트, 오른쪽 아래 그림자 도트
const PIXEL_STAR = ['...#...', '..###..', '#######', '.#####.', '.##.##.', '.#...#.'];
function drawPixel(ctx: CanvasRenderingContext2D, h: number, base: string, gold: boolean) {
  const N = 10, u = (h * 2) / N;
  ctx.imageSmoothingEnabled = false;
  const px = (cx: number, cy: number, col: string) => {
    const x0 = Math.round(-h + cx * u), y0 = Math.round(-h + cy * u);
    ctx.fillStyle = col; ctx.fillRect(x0, y0, Math.round(-h + (cx + 1) * u) - x0, Math.round(-h + (cy + 1) * u) - y0);
  };
  const lite = shade(base, 0.45), dark = shade(base, -0.38);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const edge = x === 0 || y === 0 || x === N - 1 || y === N - 1;
    const corner = (x === 0 || x === N - 1) && (y === 0 || y === N - 1);
    if (corner) continue;
    if (edge) { px(x, y, '#000'); continue; }
    let col = base;
    if (y === N - 2 || x === N - 2) col = dark;
    else if (y === 1 || x === 1) col = lite;
    px(x, y, col);
  }
  if (gold) {
    PIXEL_STAR.forEach((row, y) => [...row].forEach((ch, x) => { if (ch === '#') px(x + 1, y + 2, '#6e3a00'); }));
  } else {
    px(2, 2, '#fff'); px(3, 2, '#fff'); px(2, 3, '#fff');
  }
}

// 수묵: 붓으로 그린 듯 살짝 삐뚤한 둥근 네모, 굵기가 바뀌는 먹 테두리, 가장자리가 짙어지는 물감 번짐
function drawInk(ctx: CanvasRenderingContext2D, s: number, h: number, base: string, gold: boolean) {
  let seed = [...base].reduce((a, c) => a * 31 + c.charCodeAt(0), 7) % 2147483647 || 1;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const M = 56, R = h * 0.97;
  let pts: [number, number, number][] = [];
  for (let i = 0; i < M; i++) {
    const a = (i / M) * Math.PI * 2 - Math.PI * 0.75; // 왼쪽 위에서 붓을 대기 시작
    const c = Math.cos(a), sn = Math.sin(a);
    const k = 1 + (rnd() - 0.5) * 0.07;
    pts.push([Math.sign(c) * Math.pow(Math.abs(c), 0.42) * R * k, Math.sign(sn) * Math.pow(Math.abs(sn), 0.42) * R * k, a]);
  }
  pts = pts.map((p, i) => { const q = pts[(i + M - 1) % M], n = pts[(i + 1) % M]; return [(q[0] + p[0] * 2 + n[0]) / 4, (q[1] + p[1] * 2 + n[1]) / 4, p[2]]; });
  const path = (dx = 0, dy = 0) => {
    ctx.beginPath();
    pts.forEach(([x, y], i) => { const n = pts[(i + 1) % M], mx = (x + n[0]) / 2 + dx, my = (y + n[1]) / 2 + dy; if (i) ctx.quadraticCurveTo(x + dx, y + dy, mx, my); else ctx.moveTo(mx, my); });
    ctx.closePath();
  };
  // 종이에 스민 옅은 그림자
  ctx.fillStyle = 'rgba(40,30,20,0.16)'; path(s * 0.035, s * 0.05); ctx.fill();
  // 물감: 먹선에서 살짝 어긋나게 칠하고 가장자리를 번지게 한다. 왼쪽 위가 옅고 오른쪽 아래가 짙게 고인다
  const wx = -s * 0.022, wy = s * 0.018;
  ctx.shadowColor = rgba(base, 0.1, 0.75); ctx.shadowBlur = s * 0.07;
  ctx.fillStyle = rgba(base, 0.2, 0.9); path(wx, wy); ctx.fill();
  ctx.shadowBlur = 0;
  ctx.save(); path(wx, wy); ctx.clip();
  const g = ctx.createLinearGradient(-h, -h, h, h);
  g.addColorStop(0, shade(base, 0.38)); g.addColorStop(0.5, shade(base, 0.06)); g.addColorStop(1, shade(base, -0.16));
  ctx.fillStyle = g; ctx.fillRect(-h * 1.2, -h * 1.2, h * 2.4, h * 2.4);
  for (let i = 0; i < 5; i++) { // 번진 얼룩
    ctx.fillStyle = rnd() < 0.5 ? rgba(base, 0.45, 0.22) : rgba(base, -0.25, 0.14);
    ctx.beginPath(); ctx.ellipse((rnd() - 0.5) * h * 1.4, (rnd() - 0.5) * h * 1.4, h * (0.2 + rnd() * 0.3), h * (0.15 + rnd() * 0.25), rnd() * 3, 0, Math.PI * 2); ctx.fill();
  }
  ctx.strokeStyle = rgba(base, -0.35, 0.4); ctx.lineWidth = s * 0.13; path(); ctx.stroke(); // 가장자리에 고인 물감
  ctx.strokeStyle = rgba(base, -0.45, 0.35); ctx.lineWidth = s * 0.05; path(); ctx.stroke();
  for (let i = 0; i < 70; i++) { // 한지 결
    ctx.fillStyle = rnd() < 0.6 ? 'rgba(255,250,235,0.28)' : rgba(base, -0.4, 0.25);
    ctx.fillRect((rnd() - 0.5) * h * 2, (rnd() - 0.5) * h * 2, 1 + rnd() * 2, 1 + rnd() * 2);
  }
  // 비백(飛白): 마른 붓이 스친 흰 결 몇 줄
  ctx.lineCap = 'butt';
  for (let j = 0; j < 4; j++) {
    const o = j * s * 0.045;
    ctx.strokeStyle = `rgba(255,252,240,${0.62 - j * 0.1})`; ctx.lineWidth = s * (0.032 - j * 0.005);
    ctx.setLineDash([s * (0.12 + rnd() * 0.2), s * (0.02 + rnd() * 0.05), s * 0.3, s * 0.04]);
    ctx.beginPath(); ctx.moveTo(-h * 0.78 + o, -h * 0.12 + o); ctx.lineTo(-h * 0.12 + o, -h * 0.78 + o); ctx.stroke();
  }
  ctx.setLineDash([]);
  ctx.restore();
  // 먹 테두리: 붓을 댄 왼쪽 위가 굵고 끝으로 갈수록 가늘어진다
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  for (let i = 0; i < M - 2; i++) { // 끝은 붓을 떼어 조금 비운다
    const p = pts[i], n = pts[(i + 1) % M], q = i / M;
    const w = s * (0.022 + 0.055 * Math.pow(1 - q, 1.4) + 0.01 * Math.sin(q * 19)) * (q > 0.9 ? (1 - q) * 8 : 1);
    ctx.strokeStyle = `rgba(22,18,15,${0.92 - q * 0.15})`; ctx.lineWidth = w;
    ctx.beginPath(); ctx.moveTo((p[0] + (pts[(i + M - 1) % M][0])) / 2, (p[1] + pts[(i + M - 1) % M][1]) / 2); ctx.quadraticCurveTo(p[0], p[1], (p[0] + n[0]) / 2, (p[1] + n[1]) / 2); ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(22,18,15,0.22)'; ctx.lineWidth = s * 0.012; path(s * 0.018, -s * 0.012); ctx.stroke(); // 마른 붓 결
  if (gold) {
    // 금박 가루 + 가운데 붉은 낙관과 별
    for (let i = 0; i < 18; i++) { ctx.fillStyle = 'rgba(255,248,200,0.75)'; ctx.fillRect((rnd() - 0.5) * h * 1.4, (rnd() - 0.5) * h * 1.4, 2 + rnd() * 3, 2 + rnd() * 3); }
    const q = s * 0.2;
    ctx.fillStyle = '#b8281e'; ctx.fillRect(-q, -q, q * 2, q * 2);
    ctx.strokeStyle = '#fbf3df'; ctx.lineWidth = s * 0.02; ctx.strokeRect(-q + s * 0.03, -q + s * 0.03, q * 2 - s * 0.06, q * 2 - s * 0.06);
    star5(ctx, 0, s * 0.008, q * 0.62, q * 0.26); ctx.fillStyle = '#fbf3df'; ctx.fill();
  }
}

// 다섯 장 꽃잎 (끝이 살짝 갈라진 벚꽃잎)
function sakuraFlower(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, petal: string, heart: string) {
  ctx.save(); ctx.translate(x, y);
  ctx.fillStyle = petal;
  for (let i = 0; i < 5; i++) {
    ctx.save(); ctx.rotate((i / 5) * Math.PI * 2);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.bezierCurveTo(-r * 0.62, -r * 0.3, -r * 0.5, -r * 0.98, -r * 0.14, -r);
    ctx.lineTo(0, -r * 0.84);
    ctx.lineTo(r * 0.14, -r);
    ctx.bezierCurveTo(r * 0.5, -r * 0.98, r * 0.62, -r * 0.3, 0, 0);
    ctx.fill();
    ctx.restore();
  }
  ctx.fillStyle = heart; ctx.beginPath(); ctx.arc(0, 0, r * 0.2, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

// 벚꽃 학원: 둥근 에나멜 배지 + 흰 테두리 + 왼쪽 위 벚꽃 한 송이, 오른쪽 아래로 날리는 꽃잎
function drawSakura(ctx: CanvasRenderingContext2D, s: number, h: number, base: string, gold: boolean) {
  const r = s * 0.22, bh = h * 2 - s * 0.05;
  ctx.fillStyle = shade(base, -0.42); rrect(ctx, -h, -h + s * 0.06, h * 2, bh, r); ctx.fill();
  const g = ctx.createLinearGradient(0, -h, 0, h);
  g.addColorStop(0, shade(base, 0.38)); g.addColorStop(0.55, base); g.addColorStop(1, shade(base, -0.12));
  ctx.fillStyle = g; rrect(ctx, -h, -h, h * 2, bh, r); ctx.fill();
  ctx.strokeStyle = 'rgba(255,247,250,0.95)'; ctx.lineWidth = s * 0.045;
  rrect(ctx, -h + s * 0.07, -h + s * 0.07, h * 2 - s * 0.14, bh - s * 0.14, r * 0.7); ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.32)';
  ctx.beginPath(); ctx.ellipse(h * 0.12, -h * 0.58, h * 0.55, h * 0.16, 0, 0, Math.PI * 2); ctx.fill();
  if (gold) {
    sakuraFlower(ctx, 0, -s * 0.01, s * 0.3, '#fff6f9', '#e05a8a');
    return;
  }
  sakuraFlower(ctx, -h * 0.5, -h * 0.47, s * 0.14, 'rgba(255,250,252,0.96)', shade(base, -0.3));
  ctx.fillStyle = 'rgba(255,240,246,0.8)';
  for (const [x, y, a] of [[h * 0.5, h * 0.38, 0.6], [h * 0.18, h * 0.62, -0.4]]) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(a);
    ctx.beginPath(); ctx.ellipse(0, 0, s * 0.06, s * 0.032, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
}

// 홀로그램 아이돌: 짙은 바탕 위 무지갯빛 필름 + 사선 광택 줄 + 네 갈래 반짝이와 하트
function drawHolo(ctx: CanvasRenderingContext2D, s: number, h: number, base: string, gold: boolean) {
  const r = s * 0.12, bh = h * 2 - s * 0.05;
  const body = () => rrect(ctx, -h, -h, h * 2, bh, r);
  ctx.fillStyle = '#0b0918'; rrect(ctx, -h, -h + s * 0.06, h * 2, bh, r); ctx.fill();
  const g = ctx.createLinearGradient(-h, -h, h, h);
  g.addColorStop(0, shade(base, 0.45)); g.addColorStop(0.5, base); g.addColorStop(1, shade(base, -0.3));
  ctx.fillStyle = g; body(); ctx.fill();
  ctx.save(); body(); ctx.clip();
  // 무지갯빛 필름: 옅은 색 띠가 사선으로 지나간다
  const film = ctx.createLinearGradient(-h, h, h, -h);
  ['rgba(120,255,240,0.34)', 'rgba(255,120,230,0.08)', 'rgba(255,240,140,0.3)', 'rgba(140,160,255,0.08)', 'rgba(200,170,255,0.2)']
    .forEach((c, i, a) => film.addColorStop(i / (a.length - 1), c));
  ctx.fillStyle = film; ctx.fillRect(-h, -h, h * 2, bh);
  ctx.fillStyle = 'rgba(255,255,255,0.34)';
  for (const o of [-0.55, 0.05]) {
    ctx.beginPath(); ctx.moveTo(-h + h * 2 * o, h); ctx.lineTo(-h + h * 2 * (o + 0.14), h);
    ctx.lineTo(h * 2 * (o + 0.14), -h); ctx.lineTo(h * 2 * o, -h); ctx.closePath(); ctx.fill();
  }
  ctx.restore();
  ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = s * 0.03; body(); ctx.stroke();
  ctx.strokeStyle = rgba(base, 0.55, 0.9); ctx.lineWidth = s * 0.02;
  rrect(ctx, -h + s * 0.06, -h + s * 0.06, h * 2 - s * 0.12, bh - s * 0.12, r * 0.6); ctx.stroke();
  if (gold) {
    ctx.shadowColor = '#fff2a8'; ctx.shadowBlur = s * 0.12;
    spark4(ctx, 0, -s * 0.01, s * 0.3); ctx.fillStyle = '#fffbe6'; ctx.fill();
    ctx.shadowBlur = 0;
    return;
  }
  ctx.fillStyle = 'rgba(255,255,255,0.95)';
  spark4(ctx, -h * 0.52, -h * 0.5, s * 0.11); ctx.fill();
  spark4(ctx, -h * 0.18, -h * 0.66, s * 0.045); ctx.fill();
  // 오른쪽 아래 작은 하트
  const hx = h * 0.5, hy = h * 0.45, k = s * 0.055;
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.beginPath(); ctx.moveTo(hx, hy + k * 0.9);
  ctx.bezierCurveTo(hx - k * 1.6, hy - k * 0.2, hx - k * 0.6, hy - k * 1.4, hx, hy - k * 0.4);
  ctx.bezierCurveTo(hx + k * 0.6, hy - k * 1.4, hx + k * 1.6, hy - k * 0.2, hx, hy + k * 0.9);
  ctx.fill();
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
  } else if (style === 'magical') {
    drawMagical(ctx, s, h, base, gold);
  } else if (style === 'pixel') {
    drawPixel(ctx, h, base, gold);
  } else if (style === 'tidal') {
    const rim = s * 0.06, radius = s * 0.13;
    ctx.fillStyle = '#071f2a';
    rrect(ctx, -h, -h, 2 * h, 2 * h + s * 0.05, radius); ctx.fill();
    const glass = ctx.createLinearGradient(-h, -h, h, h);
    glass.addColorStop(0, shade(base, 0.34));
    glass.addColorStop(0.45, base);
    glass.addColorStop(1, shade(base, -0.39));
    ctx.fillStyle = glass;
    rrect(ctx, -h + rim, -h + rim, 2 * (h - rim), 2 * (h - rim), radius * 0.7); ctx.fill();
    ctx.strokeStyle = rgba(base, 0.54, 0.8); ctx.lineWidth = s * 0.023; ctx.stroke();
    if (!gold) {
      ctx.strokeStyle = 'rgba(240,255,250,0.7)'; ctx.lineWidth = s * 0.031; ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-h * 0.69, -h * 0.32);
      ctx.quadraticCurveTo(-h * 0.47, -h * 0.77, h * 0.38, -h * 0.58);
      ctx.stroke();
      ctx.lineWidth = s * 0.021;
      ctx.beginPath(); ctx.arc(h * 0.44, h * 0.42, s * 0.061, 0, 2 * Math.PI); ctx.stroke();
      ctx.beginPath(); ctx.arc(h * 0.65, h * 0.15, s * 0.032, 0, 2 * Math.PI); ctx.stroke();
    }
  } else if (style === 'ink') {
    drawInk(ctx, s, h, base, gold);
  } else if (style === 'sakura') {
    drawSakura(ctx, s, h, base, gold);
  } else if (style === 'holo') {
    drawHolo(ctx, s, h, base, gold);
  } else if (style === 'phonk') {
    // 퐁크: 굵은 검정 외곽선 + 바깥에만 살짝 어긋난 청록·빨강(VHS 색 번짐) + 크롬 광택 + 사선 하이라이트.
    // 색면을 넓게 두어 색 구분이 먼저 보이게 한다
    const r = s * 0.08, o = s * 0.025, b = s * 0.05, th = s * 0.06;
    ctx.fillStyle = 'rgba(0,229,255,0.9)'; rrect(ctx, -h - o, -h, h * 2, h * 2 + th, r); ctx.fill();
    ctx.fillStyle = 'rgba(255,23,68,0.9)'; rrect(ctx, -h + o, -h, h * 2, h * 2 + th, r); ctx.fill();
    ctx.fillStyle = '#000'; rrect(ctx, -h, -h, h * 2, h * 2 + th, r); ctx.fill();
    const fx = -h + b, fy = -h + b, fw = h * 2 - b * 2, fh = h * 2 - b * 2 - th * 0.4;
    const g = ctx.createLinearGradient(0, fy, 0, fy + fh);
    g.addColorStop(0, shade(base, 0.32)); g.addColorStop(0.5, base); g.addColorStop(1, shade(base, -0.22));
    ctx.fillStyle = g; rrect(ctx, fx, fy, fw, fh, r * 0.7); ctx.fill();
    ctx.save();
    rrect(ctx, fx, fy, fw, fh, r * 0.7); ctx.clip();
    ctx.fillStyle = 'rgba(255,255,255,0.6)'; ctx.fillRect(fx, fy, fw, s * 0.05); // 크롬 윗변
    ctx.fillStyle = 'rgba(255,255,255,0.28)'; // 사선 하이라이트
    ctx.beginPath(); ctx.moveTo(fx, fy + fh * 0.42); ctx.lineTo(fx + fw * 0.42, fy); ctx.lineTo(fx + fw * 0.62, fy); ctx.lineTo(fx, fy + fh * 0.62); ctx.closePath(); ctx.fill();
    ctx.restore();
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
  if (gold && style !== 'magical' && style !== 'pixel' && style !== 'ink' && style !== 'sakura' && style !== 'holo') {
    ctx.fillStyle = style === 'neon' ? GOLD : '#1f1d1a';
    ctx.font = `900 ${s * 0.5}px system-ui, sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('★', 0, s * 0.03);
  }
}

// CC0 Kenney Puzzle Pack 타일을 8색 + 황금 블록 텍스처로 합성 (기본 'classic' 스킨)
const KENNEY_DIRECT: Record<string, string> = {
  '0': 'kn-tile-red',
  '2': 'kn-tile-yellow',
  '3': 'kn-tile-green',
  '4': 'kn-tile-blue',
  '5': 'kn-tile-purple',
};
function drawKenneyTile(scene: Phaser.Scene, ctx: CanvasRenderingContext2D, s: number, k: string, base: string, gold: boolean): boolean {
  const directKey = !gold && KENNEY_DIRECT[k];
  const srcKey = directKey && scene.textures.exists(directKey) ? directKey : 'kn-tile-grey';
  if (!scene.textures.exists(srcKey)) return false;
  const img = scene.textures.get(srcKey).getSourceImage() as CanvasImageSource;
  const pad = s * 0.04, size = s - pad * 2, half = size / 2;
  // 부드러운 바닥 그림자
  ctx.fillStyle = 'rgba(15, 23, 42, 0.28)';
  rrect(ctx, -half, -half + s * 0.05, size, size, s * 0.14);
  ctx.fill();
  // 오프스크린 캔버스에 Kenney 타일을 그린 뒤, 회색 베이스 타일은 선명하게 색상을 입힌다
  const off = document.createElement('canvas');
  off.width = TEX; off.height = TEX;
  const octx = off.getContext('2d')!;
  octx.imageSmoothingEnabled = true;
  octx.drawImage(img, (TEX - size) / 2, (TEX - size) / 2, size, size);
  if (srcKey === 'kn-tile-grey') {
    octx.globalCompositeOperation = 'multiply';
    octx.fillStyle = gold ? GOLD : base;
    octx.fillRect(0, 0, TEX, TEX);
    octx.globalCompositeOperation = 'destination-in';
    octx.drawImage(img, (TEX - size) / 2, (TEX - size) / 2, size, size);
    octx.globalCompositeOperation = 'source-over';
  }
  ctx.drawImage(off, -TEX / 2, -TEX / 2);
  if (gold) {
    ctx.fillStyle = '#fffbeb';
    ctx.strokeStyle = '#92400e';
    ctx.lineWidth = s * 0.04;
    star5(ctx, 0, 0, s * 0.25, s * 0.11);
    ctx.fill();
    ctx.stroke();
  }
  return true;
}

// 스킨 하나의 블록 텍스처 9장 (색 8 + 황금). 키: blk-<skin>-<0..7|gold>
export function ensureSkin(scene: Phaser.Scene, skinId: string) {
  const skin = skinById(skinId);
  const keys = [...skin.colors.map((_, i) => String(i)), 'gold'];
  for (const k of keys) {
    canvasTex(scene, `blk-${skin.id}-${k}`, TEX, TEX, (ctx) => {
      ctx.translate(TEX / 2, TEX / 2);
      const isGold = k === 'gold';
      const col = isGold ? GOLD : skin.colors[Number(k)];
      if (skin.id === 'classic' && drawKenneyTile(scene, ctx, CELL_IN_TEX, k, col, isGold)) return;
      drawBlock(ctx, CELL_IN_TEX, col, skin.style, isGold);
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
// 1.9.0 게임 판 전용 아틀라스: 블록 9장 + 바늘·극·얼음·사슬·돌 등을 한 장(1024x384)에 모은다.
// maxTextures 1 이라 칸마다 텍스처가 바뀌면 그때마다 그리기가 끊긴다. 한 장이면 판 전체가 몇 번에 그려진다
const ATLAS_PARTS = ['blk-stone', 'needle', 'pole-N', 'pole-S', 'flash', 'shadow', 'ov-ice', 'ov-chain', 'ov-fuse', 'mark'];
export function ensureCellAtlas(scene: Phaser.Scene, skinId: string) {
  const skin = skinById(skinId), key = `cells-${skin.id}`;
  ensureSkin(scene, skin.id);
  if (scene.textures.exists(key)) return key;
  const parts = [...skin.colors.map((_, i) => [`blk-${skin.id}-${i}`, String(i)]), [`blk-${skin.id}-gold`, 'gold'], ...ATLAS_PARTS.map((k) => [k, k])];
  const tex = scene.textures.createCanvas(key, TEX * 8, TEX * 3)!;
  const ctx = tex.getContext();
  const put = (src: string, name: string, x: number, y: number, size: number) => {
    ctx.drawImage(scene.textures.get(src).getSourceImage() as CanvasImageSource, x, y, size, size);
    tex.add(name, 0, x, y, size, size);
  };
  parts.forEach(([src, name], i) => put(src, name, (i % 8) * TEX, Math.floor(i / 8) * TEX, TEX));
  // 색약 무늬 8장(64px)은 남은 칸 두 개에 넷씩
  for (let i = 0; i < 8; i++) {
    const slot = parts.length + (i >> 2), j = i & 3;
    put(`pat-${i}`, `pat-${i}`, (slot % 8) * TEX + (j & 1) * 64, Math.floor(slot / 8) * TEX + (j >> 1) * 64, 64);
  }
  tex.refresh();
  return key;
}
// 배경 모눈 한 칸 (40px, 위·왼쪽 1px 선). 투명도는 TileSprite 쪽에서 준다
export function ensureGridTile(scene: Phaser.Scene, color: number) {
  const key = `grid-${color.toString(16)}`;
  canvasTex(scene, key, 40, 40, (ctx) => {
    ctx.fillStyle = '#' + color.toString(16).padStart(6, '0');
    ctx.fillRect(0, 0, 40, 1); ctx.fillRect(0, 0, 1, 40);
  });
  return key;
}
export const cellFrame = (b: { color: number; gold: boolean; stone?: boolean }) => b.stone ? 'blk-stone' : b.gold ? 'gold' : String(b.color);
export const blockKey = (skinId: string, color: number, gold: boolean) => `blk-${skinById(skinId).id}-${gold ? 'gold' : color}`;

// 튜토리얼 안내 손가락. 검지 끝(HAND_TIP)이 누를 곳에 닿는다.
export const HAND_TEX = { w: 220, h: 280, tipX: 80 / 220, tipY: 18 / 280 };
function drawGuideHand(ctx: CanvasRenderingContext2D) {
  ctx.scale(2, 2);
  ctx.translate(5, 5);
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  const ink = '#1f1d1a', glove = '#fffbf0', shadow = '#e4dccb';
  const part = (draw: () => void, fill = glove) => { draw(); ctx.fillStyle = fill; ctx.fill(); ctx.lineWidth = 6; ctx.strokeStyle = ink; ctx.stroke(); };
  // 아래로 어긋난 그림자: 버튼·카드의 잉크 그림자와 같은 결
  ctx.save(); ctx.translate(4, 4); ctx.fillStyle = 'rgba(31,29,26,0.35)';
  rrect(ctx, 22, 68, 70, 56, 20); ctx.fill(); rrect(ctx, 24, 4, 22, 76, 11); ctx.fill();
  ctx.restore();
  part(() => rrect(ctx, 22, 66, 70, 56, 20));
  part(() => rrect(ctx, 77, 58, 15, 30, 7.5));
  part(() => rrect(ctx, 62, 50, 17, 36, 8.5));
  part(() => rrect(ctx, 45, 42, 19, 42, 9.5));
  part(() => rrect(ctx, 24, 4, 22, 78, 11));
  // 엄지
  part(() => { ctx.save(); ctx.translate(34, 94); ctx.rotate(-0.95); rrect(ctx, -24, -10, 42, 20, 10); ctx.restore(); });
  // 장갑 소매
  part(() => rrect(ctx, 28, 112, 58, 18, 6), '#ffdf51');
  ctx.strokeStyle = shadow; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(30, 14); ctx.lineTo(30, 34); ctx.stroke();
}

export function makeBaseTextures(scene: Phaser.Scene) {
  canvasTex(scene, 'guide-hand', HAND_TEX.w, HAND_TEX.h, drawGuideHand);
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
  makeHazardTextures(scene);
  ensureSkin(scene, 'classic');
}

// 장애물 덧칠: 얼음 막, 돌 블록, 사슬, 시한폭탄 테두리, 바닥 표시, 색약 무늬 8종
function makeHazardTextures(scene: Phaser.Scene) {
  const s = CELL_IN_TEX, h = s / 2 - s * 0.05, ink = '#1f1d1a';
  canvasTex(scene, 'ov-ice', TEX, TEX, (ctx) => {
    ctx.translate(TEX / 2, TEX / 2);
    ctx.fillStyle = 'rgba(112,200,238,0.82)'; rrect(ctx, -h - 2, -h - 2, h * 2 + 4, h * 2 + 4, s * 0.16); ctx.fill();
    ctx.strokeStyle = '#103650'; ctx.lineWidth = s * 0.105;
    rrect(ctx, -h, -h, h * 2, h * 2, s * 0.15); ctx.stroke();
    ctx.strokeStyle = '#eaf8ff'; ctx.lineWidth = s * 0.045; rrect(ctx, -h + 2, -h + 2, h * 2 - 4, h * 2 - 4, s * 0.13); ctx.stroke();
    ctx.strokeStyle = '#154664'; ctx.lineWidth = s * 0.059; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-h * 0.7, -h * 0.15); ctx.lineTo(-h * 0.2, -h * 0.35); ctx.lineTo(h * 0.15, h * 0.05); ctx.lineTo(h * 0.65, -h * 0.2); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-h * 0.2, -h * 0.35); ctx.lineTo(-h * 0.35, h * 0.5); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.beginPath(); ctx.moveTo(-h * 0.75, -h * 0.55); ctx.lineTo(-h * 0.25, -h * 0.75); ctx.lineTo(-h * 0.45, -h * 0.5); ctx.closePath(); ctx.fill();
  });
  canvasTex(scene, 'joker-face', 128, 128, (ctx) => {
    const pixels = [
      '...YY.....YY....', '..YPPY...YPPY...', '..PPPPY.YPPPPY..', '.PPPPPPPBBBBBY..',
      '.YPPPPBBBBBBBB..', '..KPPBBBBBBBK...', '...KKKKKKKKK....', '...KWWWWWWWK....',
      '...KWKWWWKWK....', '...KWWWWWWWK....', '...KWKKKKKWK....', '....KWRRRWK.....',
      '.....KWWWK......', '......KKK.......',
    ];
    const colors: Record<string, string> = { Y: '#ffd25b', P: '#a042ad', B: '#3d61cc', K: '#211a2d', W: '#fff3db', R: '#e64c65' };
    pixels.forEach((row, y) => [...row].forEach((pixel, x) => {
      if (pixel === '.') return;
      ctx.fillStyle = colors[pixel];
      ctx.fillRect(8 + x * 7, 15 + y * 7, 7, 7);
    }));
  });
  canvasTex(scene, 'blk-stone', TEX, TEX, (ctx) => {
    ctx.translate(TEX / 2, TEX / 2);
    ctx.fillStyle = ink; rrect(ctx, -h, -h + s * 0.02, h * 2, h * 2 + s * 0.06, s * 0.1); ctx.fill();
    ctx.fillStyle = '#5d5850'; rrect(ctx, -h + s * 0.04, -h + s * 0.04, h * 2 - s * 0.08, h * 2 - s * 0.02, s * 0.08); ctx.fill();
    ctx.fillStyle = '#8f887c'; rrect(ctx, -h + s * 0.04, -h + s * 0.04, h * 2 - s * 0.08, h * 2 - s * 0.14, s * 0.08); ctx.fill();
    // 돌 결: 어긋난 금 두 줄과 자갈 점
    ctx.strokeStyle = '#4a463f'; ctx.lineWidth = s * 0.035; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-h * 0.8, -h * 0.1); ctx.lineTo(-h * 0.1, -h * 0.25); ctx.lineTo(h * 0.25, h * 0.3); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(h * 0.25, h * 0.3); ctx.lineTo(h * 0.8, h * 0.15); ctx.stroke();
    ctx.fillStyle = '#b8b0a2';
    for (const [x, y, r] of [[-0.5, -0.6, 0.09], [0.45, -0.5, 0.07], [-0.45, 0.5, 0.08], [0.55, 0.6, 0.06]]) { ctx.beginPath(); ctx.arc(x * h, y * h, r * s, 0, Math.PI * 2); ctx.fill(); }
  });
  canvasTex(scene, 'ov-chain', TEX, TEX, (ctx) => {
    ctx.translate(TEX / 2, TEX / 2);
    ctx.rotate(-Math.PI / 4);
    for (let i = -2; i <= 2; i++) {
      const vert = i % 2 !== 0;
      ctx.lineWidth = s * 0.11; ctx.strokeStyle = ink;
      ctx.beginPath(); ctx.ellipse(i * s * 0.2, 0, vert ? s * 0.08 : s * 0.15, vert ? s * 0.15 : s * 0.08, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.lineWidth = s * 0.05; ctx.strokeStyle = vert ? '#a9a39a' : '#d8d2c6';
      ctx.beginPath(); ctx.ellipse(i * s * 0.2, 0, vert ? s * 0.08 : s * 0.15, vert ? s * 0.15 : s * 0.08, 0, 0, Math.PI * 2); ctx.stroke();
    }
  });
  canvasTex(scene, 'ov-fuse', TEX, TEX, (ctx) => {
    ctx.translate(TEX / 2, TEX / 2);
    ctx.fillStyle = ink; ctx.beginPath(); ctx.arc(0, 0, s * 0.3, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#e8323c'; ctx.beginPath(); ctx.arc(0, 0, s * 0.25, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = ink; ctx.lineWidth = s * 0.06; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(s * 0.17, -s * 0.2); ctx.quadraticCurveTo(s * 0.3, -s * 0.42, s * 0.42, -s * 0.36); ctx.stroke();
    ctx.fillStyle = '#ffc83d'; spark4(ctx, s * 0.42, -s * 0.38, s * 0.1);
  });
  canvasTex(scene, 'mark', TEX, TEX, (ctx) => {
    ctx.translate(TEX / 2, TEX / 2);
    ctx.strokeStyle = '#ffc83d'; ctx.lineWidth = s * 0.07; ctx.setLineDash([s * 0.12, s * 0.08]);
    rrect(ctx, -h + 4, -h + 4, h * 2 - 8, h * 2 - 8, s * 0.12); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(255,200,61,0.28)'; rrect(ctx, -h + 4, -h + 4, h * 2 - 8, h * 2 - 8, s * 0.12); ctx.fill();
    ctx.fillStyle = '#ffc83d'; star5(ctx, 0, 0, s * 0.2, s * 0.09);
  });
  // 색약 무늬: 색 번호마다 다른 모양 (흰 바탕 + 잉크 테두리로 어느 색 위에서도 보이게)
  const pats: ((ctx: CanvasRenderingContext2D, r: number) => void)[] = [
    (c, r) => { c.beginPath(); c.arc(0, 0, r, 0, Math.PI * 2); },
    (c, r) => { c.beginPath(); c.moveTo(0, -r); c.lineTo(r, r * 0.8); c.lineTo(-r, r * 0.8); c.closePath(); },
    (c, r) => { c.beginPath(); c.rect(-r * 0.85, -r * 0.85, r * 1.7, r * 1.7); },
    (c, r) => { c.beginPath(); c.moveTo(0, -r); c.lineTo(r, 0); c.lineTo(0, r); c.lineTo(-r, 0); c.closePath(); },
    (c, r) => { const w = r * 0.38; c.beginPath(); c.rect(-w, -r, w * 2, r * 2); c.rect(-r, -w, r * 2, w * 2); },
    (c, r) => star5(c, 0, 0, r * 1.15, r * 0.5),
    (c, r) => { c.beginPath(); c.rect(-r, -r * 0.35, r * 2, r * 0.7); },
    (c, r) => { c.beginPath(); c.moveTo(-r, r * 0.7); c.lineTo(0, -r * 0.7); c.lineTo(r, r * 0.7); },
  ];
  pats.forEach((draw, i) => canvasTex(scene, `pat-${i}`, 64, 64, (ctx) => {
    ctx.translate(32, 32);
    ctx.lineJoin = 'round';
    draw(ctx, 15);
    ctx.lineWidth = 7; ctx.strokeStyle = ink; ctx.stroke();
    if (i !== 7) { ctx.fillStyle = '#faf4e6'; ctx.fill('evenodd'); } else { ctx.lineWidth = 3; ctx.strokeStyle = '#faf4e6'; ctx.stroke(); }
  }));
}
