// 공용 UI. 크림색 종이 + 검은 잉크 테두리 + 어긋난 그림자(인쇄물 느낌)로 통일한다.
import Phaser from 'phaser';
import { audio } from './audio';
import { profile } from './save';
import { skinById } from './skins';
import { lang, LANGS } from './i18n';
import { HAND_TEX } from './textures';

export const DW = 720, DH = 1280; // 설계 해상도
// 고해상도 화면에서만 1.5배로 그린다
export const ZOOM = typeof window !== 'undefined' && (window.devicePixelRatio || 1) >= 1.5 ? 1.5 : 1;
// 글꼴 표시자. 실제 글꼴은 text() 가 현재 언어에 맞춰 고른다 (언어별 문자·굵기가 다름)
export const FONT = 'display';
export const BODY = 'body';
const BODY_STACK = 'system-ui, -apple-system, "Segoe UI", Roboto, "Apple SD Gothic Neo", "Noto Sans KR", "Noto Sans", sans-serif';

// 색 토큰. 지금 쓰는 스킨의 테마로 채워진다 (applyTheme). 씬은 create 때 이 값을 읽는다
export const C = {
  paper: 0, paper2: 0, card: 0, ink: 0, plate: 0, cellA: 0, cellB: 0, rivet: 0, grid: 0,
  red: 0, blue: 0, yellow: 0, green: 0, strong: 0,
  text: '', dim: '', light: '', inkS: '', redS: '', blueS: '', yellowS: '',
  themeId: '',
};
export function applyTheme(skinId: string) {
  const sk = skinById(skinId);
  Object.assign(C, sk.theme, { themeId: sk.id });
  // 진한 버튼 색: 밝은 테마는 잉크, 어두운 테마는 패널색 (잉크가 바탕에 묻히므로)
  C.strong = isLight(hex(C.paper)) ? C.ink : C.card;
  C.inkS = hex(C.ink); C.redS = hex(C.red); C.blueS = hex(C.blue); C.yellowS = hex(C.yellow);
  if (typeof document !== 'undefined') {
    document.body.style.background = hex(C.paper); // 넓은 화면에서 캔버스 바깥 여백
    document.body.style.color = C.text; // 여백의 사이트 안내 글자
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', hex(C.paper));
  }
}
export const reduced = () => profile.settings.reduceMotion;
export const lowSpec = () => profile.settings.lowSpec;
export const fmt = (n: number) => Math.round(n).toLocaleString('en-US');
export const easeOut = (p: number) => 1 - Math.pow(1 - p, 3);
export function hex(n: number) { return '#' + n.toString(16).padStart(6, '0'); }

// 밝은 바탕이면 진한 글자, 어두운 바탕이면 밝은 글자
export function inkOn(fill: number) {
  const r = fill >> 16, g = (fill >> 8) & 255, b = fill & 255;
  if (0.299 * r + 0.587 * g + 0.114 * b <= 150) return C.light;
  // 어두운 테마는 기본 글자색이 밝으므로, 밝은 바탕 위에는 테두리색(거의 검정)을 쓴다
  return isLight(C.text) ? C.inkS : C.text;
}
function isLight(css: string) { const n = parseInt(css.slice(1), 16); return 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255) > 150; }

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

// font: FONT(제목용) | BODY(본문) | 'lang:<code>' (그 언어의 제목 글꼴, 언어 선택창용)
// maxW: 이보다 넓으면 글자 크기를 줄여 맞춘다 (번역 문구 길이가 언어마다 달라서)
export interface TextOpts { font?: string; stroke?: string; strokeW?: number; origin?: [number, number]; wrap?: number; align?: string; bold?: boolean; shadow?: boolean | number; lineSpacing?: number; maxW?: number }
function fontFor(o: TextOpts) {
  const f = o.font ?? FONT;
  const L = f.startsWith('lang:') ? (LANGS.find((l) => l.code === f.slice(5)) ?? lang()) : lang();
  if (f === BODY) return { family: BODY_STACK, style: o.bold ? 'bold' : '' };
  return { family: L.display, style: L.weight };
}
export function fitText(t: Phaser.GameObjects.Text, maxW: number, size: number) {
  let s = size;
  t.setFontSize(s);
  while (t.width > maxW && s > 10) { s = Math.floor(s * 0.92); t.setFontSize(s); }
  return t;
}
export function text(scene: Phaser.Scene, x: number, y: number, str: string, size: number, color = C.text, o: TextOpts = {}) {
  const F = fontFor(o);
  // 번지지 않은 잉크 그림자. 만들 때 함께 넣어야 글자 텍스처를 한 번 덜 올린다
  const sd = o.shadow ? (typeof o.shadow === 'number' ? o.shadow : Math.max(2, Math.round(size * 0.06))) : 0;
  const t = scene.add.text(x, y, str, {
    fontFamily: F.family, fontSize: `${size}px`, color, align: o.align ?? 'center',
    // rtl 옵션은 쓰지 않는다: Phaser 4 에서 켜면 글자가 캔버스 밖에 그려진다. 아랍 문자 방향·연결은 브라우저가 처리
    fontStyle: F.style || undefined,
    stroke: o.stroke, strokeThickness: o.strokeW ?? (o.stroke ? Math.max(3, size * 0.12) : 0),
    wordWrap: o.wrap ? { width: o.wrap, useAdvancedWrap: true } : undefined,
    lineSpacing: o.lineSpacing ?? 0,
    resolution: 2,
    padding: { x: 4, y: 6 },
    shadow: sd ? { offsetX: sd, offsetY: sd, color: hex(C.ink), blur: 0, stroke: true, fill: true } : undefined,
  });
  t.setOrigin(...(o.origin ?? [0.5, 0.5]));
  if (o.maxW) { fitText(t, o.maxW, size); t.setData('fit', [o.maxW, size]); }
  return t;
}

export function roundRect(g: Phaser.GameObjects.Graphics, x: number, y: number, w: number, h: number, r: number, fill: number, alpha = 1) {
  g.fillStyle(fill, alpha);
  g.fillRoundedRect(x, y, w, h, r);
  return g;
}

// 움직이지 않는 Graphics 를 한 번만 텍스처로 구워 Image 로 바꾼다. Graphics 는 그리기 명령을 매 프레임 다시 처리해서
// 휴대폰에서 무겁다. (x, y, w, h) = 구울 영역(g 의 좌표), 화면 배율(ZOOM)만큼 크게 구워 선명하게 둔다. g 는 없어진다
let baked = 0;
export function bakeGraphics(scene: Phaser.Scene, g: Phaser.GameObjects.Graphics, x: number, y: number, w: number, h: number) {
  const key = `baked-${++baked}`;
  const tex = scene.textures.addDynamicTexture(key, Math.ceil(w * ZOOM), Math.ceil(h * ZOOM))!;
  g.setScale(ZOOM);
  tex.draw(g, -x * ZOOM, -y * ZOOM).render();
  g.destroy();
  const img = scene.add.image(x, y, key).setOrigin(0).setScale(1 / ZOOM);
  img.once('destroy', () => scene.textures.remove(key));
  return img;
}

// 잉크 테두리 상자 + 오른쪽 아래로 어긋난 그림자
export function inkBox(g: Phaser.GameObjects.Graphics, x: number, y: number, w: number, h: number, fill: number, o: { r?: number; shadow?: number; line?: number; alpha?: number } = {}) {
  const r = o.r ?? 10, sh = o.shadow ?? 6, line = o.line ?? 4;
  if (sh) roundRect(g, x + sh, y + sh, w, h, r, C.ink);
  roundRect(g, x, y, w, h, r, fill, o.alpha ?? 1);
  if (line) g.lineStyle(line, C.ink).strokeRoundedRect(x, y, w, h, r);
  return g;
}

// 안내 손가락: 검지 끝이 누를 칸이나 버튼에 닿는다. 휴대폰에서 실제로 누르는 손 모양이다.
export const HAND_SIZE = { w: 88, h: 112 };
export function guideHand(scene: Phaser.Scene) {
  return scene.add.image(0, 0, 'guide-hand').setOrigin(HAND_TEX.tipX, HAND_TEX.tipY)
    .setDisplaySize(HAND_SIZE.w, HAND_SIZE.h).setRotation(-0.32);
}
// 손가락이 닿는 순간 퍼지는 물결 (k: 0 → 1)
export function drawTapRipple(g: Phaser.GameObjects.Graphics, x: number, y: number, k: number) {
  const a = 1 - k;
  g.lineStyle(7, C.ink, 0.55 * a).strokeCircle(x, y, 10 + 26 * k);
  g.lineStyle(4, C.yellow, a).strokeCircle(x, y, 10 + 26 * k);
}

export interface ButtonOpts { color?: number; icon?: string; size?: number; iconOnly?: boolean; sound?: 'click' | 'back' | 'toggle' | null; font?: string }
export type Button = Phaser.GameObjects.Container & { setEnabled(on: boolean): Button; setLabel(s: string): Button; label: Phaser.GameObjects.Text | null };

// 색상 토큰에 가장 잘 맞는 CC0 Kenney UI Pack 버튼 키 선택
function kenneyBtnKey(color: number): string {
  if (color === C.red) return 'kn-btn-red';
  if (color === C.blue) return 'kn-btn-blue';
  if (color === C.green) return 'kn-btn-green';
  if (color === C.yellow) return 'kn-btn-yellow';
  return 'kn-btn-grey';
}

// 누르면 눌려 들어가는 버튼 (CC0 Kenney UI Pack 9-slice 우선 사용, 미로드 시 그래픽 폴백)
export function button(scene: Phaser.Scene, x: number, y: number, w: number, h: number, label: string, onClick: () => void, o: ButtonOpts = {}): Button {
  const color = o.color ?? C.yellow;
  const knKey = kenneyBtnKey(color);
  const useKenney = scene.textures.exists(knKey) && scene.textures.exists(`${knKey}-dn`);
  const fg = useKenney
    ? (knKey === 'kn-btn-grey' ? '#1e293b' : knKey === 'kn-btn-yellow' ? '#1e293b' : '#ffffff')
    : inkOn(color);
  const SH = useKenney ? 4 : 6;
  const c = scene.add.container(x, y) as Button;
  let draw: (down: boolean) => void;
  if (useKenney) {
    const up = scene.add.nineslice(0, 0, knKey, undefined, w, h, 12, 12, 12, 14);
    const dn = scene.add.nineslice(0, 2, `${knKey}-dn`, undefined, w, h - 2, 12, 12, 12, 12).setVisible(false);
    if (knKey === 'kn-btn-grey' && color !== C.card && color !== C.paper2) {
      up.setTint(color); dn.setTint(color);
    }
    c.add([up, dn]);
    draw = (down: boolean) => { up.setVisible(!down); dn.setVisible(down); };
  } else {
    const g = scene.add.graphics();
    draw = (down: boolean) => {
      g.clear();
      const d = down ? SH - 1 : 0;
      roundRect(g, -w / 2 + SH, -h / 2 + SH, w, h, 10, C.ink);
      inkBox(g, -w / 2 + d, -h / 2 + d, w, h, color, { shadow: 0 });
    };
    draw(false);
    c.add(g);
  }
  const inner = scene.add.container(0, 0);
  c.add(inner);
  let lx = 0;
  if (o.icon) {
    const isz = o.iconOnly ? h * 0.56 : h * 0.48;
    const img = scene.add.image(o.iconOnly ? 0 : -w / 2 + h * 0.48, 0, o.icon).setDisplaySize(isz, isz);
    img.setTint(Phaser.Display.Color.HexStringToColor(fg).color);
    inner.add(img);
    lx = h * 0.22;
  }
  c.label = null;
  if (!o.iconOnly) {
    const size = o.size ?? Math.round(h * 0.42);
    c.label = text(scene, lx, 0, label, size, fg, { font: o.font, maxW: w - (o.icon ? h * 0.9 : 0) - 20 });
    inner.add(c.label);
  }
  c.setSize(w + SH, h + SH);
  c.setInteractive({ useHandCursor: true });
  let pressed = false, enabled = true;
  const release = () => { pressed = false; draw(false); inner.setPosition(0, 0); };
  c.on('pointerdown', () => { if (!enabled) return; pressed = true; draw(true); inner.setPosition(SH - 1, SH - 1); });
  c.on('pointerout', () => { if (pressed) release(); });
  c.on('pointerup', () => {
    if (!pressed) return;
    release();
    if (o.sound !== null) audio.ui(o.sound ?? 'click');
    onClick();
  });
  c.setEnabled = (on: boolean) => { enabled = on; c.setAlpha(on ? 1 : 0.45); return c; };
  c.setLabel = (s: string) => {
    if (c.label) { c.label.setText(s); const f = c.label.getData('fit'); if (f) fitText(c.label, f[0], f[1]); }
    return c;
  };
  return c;
}

// 열려 있는 모달 스택 (안드로이드 뒤로 가기가 가장 위 창부터 닫는다)
const modalStack: { layer: Phaser.GameObjects.Container; back: () => void }[] = [];

export function popModal(): boolean {
  while (modalStack.length) {
    const top = modalStack[modalStack.length - 1];
    if (!top.layer.scene) { modalStack.pop(); continue; }
    top.back();
    return true;
  }
  return false;
}

// 화면 전체를 덮는 창. 바깥은 눌리지 않는다
export function modal(scene: Phaser.Scene, w: number, h: number, depth = 100) {
  const vw = scene.scale.width / ZOOM, vh = scene.scale.height / ZOOM;
  const layer = scene.add.container(0, 0).setDepth(depth);
  const dim = scene.add.rectangle(0, 0, vw, vh, C.ink, 0.55).setOrigin(0).setInteractive();
  layer.add(dim);
  const box = scene.add.container(vw / 2, vh / 2);
  if (scene.textures.exists('kn-panel-grey')) {
    const sh = scene.add.graphics();
    roundRect(sh, -w / 2 + 6, -h / 2 + 8, w, h, 16, 0x0f172a, 0.25);
    const panel = scene.add.nineslice(0, 0, 'kn-panel-grey', undefined, w, h, 16, 16, 16, 16).setTint(C.card);
    box.add([sh, panel]);
  } else {
    box.add(inkBox(scene.add.graphics(), -w / 2, -h / 2, w, h, C.card, { r: 14, shadow: 10, line: 5 }));
  }
  layer.add(box);
  if (!reduced()) {
    box.setScale(0.85).setAlpha(0).setAngle(-2);
    scene.tweens.add({ targets: box, scale: 1, alpha: 1, angle: 0, duration: 260, ease: 'Back.Out' });
  }
  dim.setAlpha(0);
  scene.tweens.add({ targets: dim, alpha: 1, duration: 160 });
  const close = () => { if (layer.scene) layer.destroy(); };
  const entry = { layer, back: close };
  modalStack.push(entry);
  layer.once('destroy', () => {
    const i = modalStack.indexOf(entry);
    if (i >= 0) modalStack.splice(i, 1);
  });
  return {
    layer, box, close,
    // 안드로이드 뒤로 가기 시 실행할 동작을 지정한다 (기본은 창 닫기)
    onBack(fn: () => void) { entry.back = fn; },
    // 창 바깥(어두운 여백)을 누르면 onOutside. 창 안의 빈 곳을 누른 건 무시한다
    onOutside(fn: () => void) {
      dim.on('pointerdown', (p: Phaser.Input.Pointer) => {
        if (Math.abs(p.worldX - vw / 2) > w / 2 || Math.abs(p.worldY - vh / 2) > h / 2) fn();
      });
    },
  };
}

// 위에서 떨어지는 노란 딱지 (업적 등)
export function toast(scene: Phaser.Scene, title: string, sub = '', icon = 'k-trophy') {
  const vw = scene.scale.width / ZOOM;
  const c = scene.add.container(vw / 2, -70).setDepth(500).setAngle(-1.5);
  c.add(inkBox(scene.add.graphics(), -240, -42, 480, 84, C.yellow, { shadow: 6 }));
  const fg = inkOn(C.yellow);
  c.add(scene.add.image(-196, 0, icon).setDisplaySize(46, 46).setTint(parseInt(fg.slice(1), 16)));
  c.add(text(scene, -160, sub ? -15 : 0, title, 26, fg, { origin: [0, 0.5], maxW: 380 }));
  if (sub) c.add(text(scene, -160, 17, sub, 18, fg, { font: BODY, bold: true, origin: [0, 0.5], maxW: 380 }));
  scene.tweens.add({ targets: c, y: 160, duration: 360, ease: 'Back.Out', hold: 2000, yoyo: true, onComplete: () => c.destroy() });
  return c;
}

export function slider(scene: Phaser.Scene, x: number, y: number, w: number, value: number, onChange: (v: number) => void) {
  const c = scene.add.container(x, y);
  const g = scene.add.graphics();
  const knob = scene.add.circle(0, 0, 17, C.card).setStrokeStyle(4, C.ink);
  let v = value;
  const draw = () => {
    g.clear();
    roundRect(g, 0, -8, w, 16, 8, C.paper2);
    roundRect(g, 0, -8, Math.max(16, w * v), 16, 8, C.red);
    g.lineStyle(3, C.ink).strokeRoundedRect(0, -8, w, 16, 8);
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
  const knob = scene.add.circle(0, 0, 14, C.card).setStrokeStyle(4, C.ink);
  let v = value;
  const draw = () => {
    g.clear();
    roundRect(g, -36, -20, 72, 40, 20, v ? C.green : C.paper2);
    g.lineStyle(4, C.ink).strokeRoundedRect(-36, -20, 72, 40, 20);
    knob.x = v ? 16 : -16;
  };
  draw();
  c.add([g, knob]);
  c.setSize(80, 50).setInteractive({ useHandCursor: true });
  c.on('pointerup', () => { v = !v; draw(); audio.ui('toggle'); onChange(v); });
  return c;
}

export function coinPill(scene: Phaser.Scene, x: number, y: number, amount: number) {
  const c = scene.add.container(x, y);
  c.add(inkBox(scene.add.graphics(), -80, -22, 160, 44, C.card, { r: 22, shadow: 4, line: 3 }));
  c.add(scene.add.circle(-56, 0, 15, C.yellow).setStrokeStyle(3, C.ink));
  c.add(text(scene, -56, 0, 'C', 16, inkOn(C.yellow)));
  const t = text(scene, 14, 0, fmt(amount), 24, inkOn(C.card));
  c.add(t);
  return Object.assign(c, { set(n: number) { t.setText(fmt(n)); } });
}
