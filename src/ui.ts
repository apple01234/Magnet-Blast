// 공용 UI: 화면 배치(720x1280 설계 좌표), 글자, 버튼, 모달, 토스트, 슬라이더, 토글
import Phaser from 'phaser';
import { audio } from './audio';
import { profile } from './save';

export const DW = 720, DH = 1280; // 설계 해상도 (월드 좌표)
// 고해상도 화면(DPR ≥ 1.5)에서는 캔버스를 1.5배로 그려 선명하게, 일반 모니터는 1배로 가볍게
export const ZOOM = typeof window !== 'undefined' && (window.devicePixelRatio || 1) >= 1.5 ? 1.5 : 1;
export const FONT = '"Black Han Sans", "Apple SD Gothic Neo", "Noto Sans KR", sans-serif';
export const BODY = 'system-ui, -apple-system, "Segoe UI", "Apple SD Gothic Neo", "Noto Sans KR", sans-serif';
export const C = {
  bg: 0x0b0d1c, panel: 0x151935, cell: 0x1c2145, line: 0x2b3160,
  text: '#f2f0ff', dim: '#9aa0c8', chip: 0x2f7bff, mult: 0xff3d55, gold: 0xffc83d, purple: 0x7a3cff, green: 0x26a345,
};
export const reduced = () => profile.settings.reduceMotion;
export const fmt = (n: number) => Math.round(n).toLocaleString();
export const easeOut = (p: number) => 1 - Math.pow(1 - p, 3);

// 카메라를 설계 좌표에 맞추고, 화면 비율이 달라도 가운데 720x1280 영역을 기준으로 놓는다
export function setupView(scene: Phaser.Scene, onResize: (ox: number, oy: number, vw: number, vh: number) => void) {
  const cam = scene.cameras.main;
  cam.setZoom(ZOOM).setOrigin(0, 0);
  const apply = () => {
    const vw = scene.scale.width / ZOOM, vh = scene.scale.height / ZOOM;
    cam.setSize(scene.scale.width, scene.scale.height);
    onResize((vw - DW) / 2, (vh - DH) / 2, vw, vh);
  };
  scene.scale.on('resize', apply);
  scene.events.once('shutdown', () => scene.scale.off('resize', apply));
  apply();
}

export interface TextOpts { font?: string; stroke?: string; strokeW?: number; origin?: [number, number]; wrap?: number; align?: string; bold?: boolean; shadow?: boolean; lineSpacing?: number }
export function text(scene: Phaser.Scene, x: number, y: number, str: string, size: number, color = C.text, o: TextOpts = {}) {
  const t = scene.add.text(x, y, str, {
    fontFamily: o.font ?? FONT, fontSize: `${size}px`, color, align: o.align ?? 'center',
    fontStyle: o.bold ? '800' : undefined,
    stroke: o.stroke, strokeThickness: o.strokeW ?? (o.stroke ? Math.max(3, size * 0.12) : 0),
    wordWrap: o.wrap ? { width: o.wrap, useAdvancedWrap: true } : undefined,
    lineSpacing: o.lineSpacing ?? 0,
    resolution: 2,
    padding: { x: 2, y: 4 },
  });
  if (o.shadow) t.setShadow(0, Math.max(2, size * 0.08), 'rgba(0,0,0,0.5)', 0, true, true);
  t.setOrigin(...(o.origin ?? [0.5, 0.5]));
  return t;
}

export function roundRect(g: Phaser.GameObjects.Graphics, x: number, y: number, w: number, h: number, r: number, fill: number, alpha = 1) {
  g.fillStyle(fill, alpha);
  g.fillRoundedRect(x, y, w, h, r);
  return g;
}

export interface ButtonOpts { color?: number; textColor?: string; icon?: string; size?: number; shadow?: number; iconOnly?: boolean; sound?: 'click' | 'back' | 'toggle' | null; font?: string }
export type Button = Phaser.GameObjects.Container & { setEnabled(on: boolean): Button; setLabel(s: string): Button; label: Phaser.GameObjects.Text | null };

// 두툼한 버튼: 눌리면 아래로 3px 내려가고, 손을 떼면 콜백
export function button(scene: Phaser.Scene, x: number, y: number, w: number, h: number, label: string, onClick: () => void, o: ButtonOpts = {}): Button {
  const color = o.color ?? C.gold;
  const dark = Phaser.Display.Color.IntegerToColor(color).darken(35).color;
  const c = scene.add.container(x, y) as Button;
  const g = scene.add.graphics();
  const draw = (down: boolean) => {
    g.clear();
    const r = Math.min(18, h / 2);
    roundRect(g, -w / 2, -h / 2 + 5, w, h, r, o.shadow ?? dark);
    roundRect(g, -w / 2, -h / 2 + (down ? 4 : 0), w, h, r, color);
    g.fillStyle(0xffffff, 0.18);
    g.fillRoundedRect(-w / 2 + 6, -h / 2 + (down ? 4 : 0) + 4, w - 12, h * 0.32, { tl: r - 4, tr: r - 4, bl: 4, br: 4 });
  };
  draw(false);
  c.add(g);
  const inner = scene.add.container(0, 0);
  c.add(inner);
  let lx = 0;
  if (o.icon) {
    const isz = o.iconOnly ? h * 0.56 : h * 0.5;
    const img = scene.add.image(o.iconOnly ? 0 : -w / 2 + h * 0.5, 0, o.icon).setDisplaySize(isz, isz);
    img.setTint(o.textColor ? Phaser.Display.Color.HexStringToColor(o.textColor).color : 0x1a1300);
    inner.add(img);
    lx = h * 0.22;
  }
  c.label = null;
  if (!o.iconOnly) {
    c.label = text(scene, lx, 0, label, o.size ?? Math.round(h * 0.42), o.textColor ?? '#1a1300', { font: o.font });
    inner.add(c.label);
  }
  c.setSize(w, h + 5);
  c.setInteractive({ useHandCursor: true });
  let pressed = false, enabled = true;
  c.on('pointerdown', () => { if (!enabled) return; pressed = true; draw(true); inner.y = 4; });
  c.on('pointerout', () => { if (pressed) { pressed = false; draw(false); inner.y = 0; } });
  c.on('pointerup', () => {
    if (!pressed) return;
    pressed = false; draw(false); inner.y = 0;
    if (o.sound !== null) audio.ui(o.sound ?? 'click');
    onClick();
  });
  c.setEnabled = (on: boolean) => { enabled = on; c.setAlpha(on ? 1 : 0.45); return c; };
  c.setLabel = (s: string) => { c.label?.setText(s); return c; };
  return c;
}

// 화면 전체를 덮는 모달. 바깥 탭은 막고, 안쪽 패널이 튀어나오며 열린다
export function modal(scene: Phaser.Scene, w: number, h: number, depth = 100) {
  const vw = scene.scale.width / ZOOM, vh = scene.scale.height / ZOOM;
  const layer = scene.add.container(0, 0).setDepth(depth);
  const dim = scene.add.rectangle(0, 0, vw, vh, 0x05060f, 0.8).setOrigin(0).setInteractive();
  layer.add(dim);
  const box = scene.add.container(vw / 2, vh / 2);
  const g = scene.add.graphics();
  roundRect(g, -w / 2, -h / 2 + 10, w, h, 22, 0x000000, 0.4);
  roundRect(g, -w / 2, -h / 2, w, h, 22, C.panel);
  g.lineStyle(3, C.line); g.strokeRoundedRect(-w / 2, -h / 2, w, h, 22);
  box.add(g);
  layer.add(box);
  if (!reduced()) {
    box.setScale(0.6).setAlpha(0);
    scene.tweens.add({ targets: box, scale: 1, alpha: 1, duration: 380, ease: 'Back.Out' });
  }
  dim.setAlpha(0);
  scene.tweens.add({ targets: dim, alpha: 1, duration: 200 });
  return {
    layer, box,
    close() { layer.destroy(); },
  };
}

// 상단에서 내려오는 알림 (업적 달성 등)
export function toast(scene: Phaser.Scene, title: string, sub = '', icon = 'k-trophy') {
  const vw = scene.scale.width / ZOOM;
  const c = scene.add.container(vw / 2, -60).setDepth(500);
  const g = scene.add.graphics();
  roundRect(g, -250, -42, 500, 84, 18, 0x000000, 0.4);
  roundRect(g, -250, -46, 500, 84, 18, 0x231a4f);
  g.lineStyle(3, C.gold); g.strokeRoundedRect(-250, -46, 500, 84, 18);
  c.add(g);
  c.add(scene.add.image(-205, -4, icon).setDisplaySize(52, 52).setTint(C.gold));
  c.add(text(scene, -165, sub ? -20 : -4, title, 26, '#ffffff', { origin: [0, 0.5] }));
  if (sub) c.add(text(scene, -165, 14, sub, 18, C.dim, { font: BODY, bold: true, origin: [0, 0.5] }));
  scene.tweens.add({ targets: c, y: 70, duration: 420, ease: 'Back.Out', hold: 2000, yoyo: true, onComplete: () => c.destroy() });
  return c;
}

export function slider(scene: Phaser.Scene, x: number, y: number, w: number, value: number, onChange: (v: number) => void) {
  const c = scene.add.container(x, y);
  const g = scene.add.graphics();
  const knob = scene.add.circle(0, 0, 20, 0xffffff).setStrokeStyle(4, C.gold);
  let v = value;
  const draw = () => {
    g.clear();
    roundRect(g, 0, -7, w, 14, 7, C.line);
    roundRect(g, 0, -7, Math.max(14, w * v), 14, 7, C.gold);
    knob.x = w * v;
  };
  draw();
  const zone = scene.add.zone(w / 2, 0, w + 40, 60).setInteractive({ useHandCursor: true });
  const set = (p: Phaser.Input.Pointer) => {
    v = Phaser.Math.Clamp((p.worldX - c.getWorldTransformMatrix().tx) / w, 0, 1);
    draw();
    onChange(v);
  };
  let drag = false;
  zone.on('pointerdown', (p: Phaser.Input.Pointer) => { drag = true; set(p); });
  const move = (p: Phaser.Input.Pointer) => { if (drag && p.isDown) set(p); };
  const up = () => { if (drag) { drag = false; audio.ui('toggle'); } };
  scene.input.on('pointermove', move);
  scene.input.on('pointerup', up);
  c.once('destroy', () => { scene.input.off('pointermove', move); scene.input.off('pointerup', up); });
  c.add([g, knob, zone]);
  return c;
}

export function toggle(scene: Phaser.Scene, x: number, y: number, value: boolean, onChange: (v: boolean) => void) {
  const c = scene.add.container(x, y);
  const g = scene.add.graphics();
  const knob = scene.add.circle(0, 0, 18, 0xffffff);
  let v = value;
  const draw = () => {
    g.clear();
    roundRect(g, -36, -22, 72, 44, 22, v ? C.green : C.line);
    knob.x = v ? 14 : -14;
  };
  draw();
  c.add([g, knob]);
  c.setSize(80, 50).setInteractive({ useHandCursor: true });
  c.on('pointerup', () => { v = !v; draw(); audio.ui('toggle'); onChange(v); });
  return c;
}

// 코인 표시 (아이콘 + 숫자)
export function coinPill(scene: Phaser.Scene, x: number, y: number, amount: number) {
  const c = scene.add.container(x, y);
  const g = scene.add.graphics();
  roundRect(g, -82, -22, 164, 44, 22, 0x000000, 0.35);
  c.add(g);
  c.add(scene.add.image(-58, 0, 'gi-two-coins').setDisplaySize(32, 32).setTint(C.gold));
  const t = text(scene, 14, 0, fmt(amount), 24, '#ffd76a');
  c.add(t);
  return Object.assign(c, { set(n: number) { t.setText(fmt(n)); } });
}
