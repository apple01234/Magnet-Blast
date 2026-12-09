// 도움말: 튜토리얼에서 배우는 규칙을 그림 카드로 넘겨 보는 창 (타이틀 ? 버튼, 일시정지 창)
import Phaser from 'phaser';
import { profile } from './save';
import { ensureCellAtlas } from './textures';
import { t, lang } from './i18n';
import { modal, text, button, C, BODY } from './ui';

type Tile = { x: number; y: number; c: number; pole?: 'N' | 'S'; d?: number; add?: boolean };
type Frame = { tiles: Tile[]; boom?: boolean; spun?: boolean };
interface Page { title: string; body: string; w: number; h: number; frames: Frame[]; hammer?: boolean; icon?: string }

const row = (n: number, y = 0, from = 0) => Array.from({ length: n }, (_, i) => ({ x: from + i, y, c: (i * 3) % 7 }));

const pages = (): Page[] => [
  { title: t('tut.1t'), body: t('help.1b'), w: 6, h: 1,
    frames: [{ tiles: [...row(5), { x: 5, y: 0, c: 2, add: true }] }, { tiles: [], boom: true }] },
  { title: t('tut.2t'), body: t('help.2b'), w: 3, h: 3,
    frames: [{ tiles: [{ x: 0, y: 0, c: 1 }, { x: 1, y: 1, c: 0, pole: 'N' }, { x: 2, y: 1, c: 4, pole: 'S', add: true }, { x: 0, y: 2, c: 3 }, { x: 1, y: 2, c: 5 }] },
      { tiles: [], boom: true }] },
  { title: t('tut.3t'), body: t('help.3b'), w: 4, h: 1,
    frames: [{ tiles: [{ x: 1, y: 0, c: 4, pole: 'N', add: true }, { x: 2, y: 0, c: 0, pole: 'N' }] },
      { tiles: [{ x: 0, y: 0, c: 4, pole: 'N' }, { x: 3, y: 0, c: 0, pole: 'N' }] }] },
  { title: t('tut.4t'), body: t('help.4b'), w: 3, h: 3,
    frames: [{ tiles: [{ x: 1, y: 1, c: 6, d: 0, add: true }, { x: 2, y: 1, c: 1, pole: 'S' }, { x: 0, y: 2, c: 3 }] },
      { tiles: [{ x: 1, y: 1, c: 6, d: 2 }, { x: 2, y: 1, c: 1, pole: 'S' }, { x: 0, y: 2, c: 3 }], spun: true },
      { tiles: [], boom: true }] },
  { title: t('tut.5t'), body: t('help.5b'), w: 2, h: 2, hammer: true,
    frames: [{ tiles: [{ x: 0, y: 0, c: 0 }, { x: 1, y: 0, c: 2 }, { x: 0, y: 1, c: 5 }, { x: 1, y: 1, c: 3 }] }, { tiles: [], boom: true }] },
  { title: t('help.6t'), body: t('help.6b'), w: 0, h: 0, frames: [], icon: 'gi-fire' },
];

export function openHelp(scene: Phaser.Scene, opts: { onTutorial?: () => void; onClose?: () => void } = {}) {
  const list = pages(), W = 620, H = 900, T = -H / 2;
  const m = modal(scene, W, H, 200);
  const close = () => { m.close(); opts.onClose?.(); };
  m.onBack(close);
  m.onOutside(close);
  const b = m.box;
  b.add(text(scene, 0, T + 60, t('help.title'), 46, C.text, { maxW: 520 }));
  const page = scene.add.container(0, 0);
  const dots = scene.add.graphics();
  b.add([page, dots]);
  const rtl = lang().rtl ? -1 : 1;
  let i = 0;
  const prev = button(scene, -230 * rtl, T + 722, 84, 76, '', () => show(i - 1), { color: C.card, icon: rtl < 0 ? 'k-right' : 'k-left', iconOnly: true }).setName('helpPrev');
  const next = button(scene, 230 * rtl, T + 722, 84, 76, '', () => show(i + 1), { color: C.yellow, icon: rtl < 0 ? 'k-left' : 'k-right', iconOnly: true }).setName('helpNext');
  b.add([prev, next]);
  const replay = opts.onTutorial
    ? button(scene, 0, T + 722, 300, 76, t('set.tutorial'), () => { m.close(); opts.onTutorial!(); }, { color: C.red, icon: 'k-question', size: 24 }).setName('helpTutorial')
    : null;
  if (replay) b.add(replay);
  b.add(button(scene, 0, T + 830, 240, 68, t('common.close'), close, { color: C.card, size: 24, sound: 'back' }).setName('helpClose'));

  const show = (n: number) => {
    i = Math.max(0, Math.min(list.length - 1, n));
    const p = list[i];
    page.removeAll(true);
    page.add(text(scene, 0, T + 140, p.title, 36, C.redS, { maxW: 540 }));
    if (p.icon) {
      page.add(scene.add.image(-50, T + 270, p.icon).setDisplaySize(120, 120).setTint(C.red));
      page.add(text(scene, 70, T + 270, '×2', 76, C.text, { shadow: true }));
    } else drawFrames(scene, page, p, T + 270);
    page.add(text(scene, 0, T + 380, p.body, 24, C.text, { font: BODY, bold: true, wrap: 540, lineSpacing: 10, origin: [0.5, 0] }));
    dots.clear();
    list.forEach((_, k) => {
      const x = (k - (list.length - 1) / 2) * 30 * rtl;
      dots.fillStyle(k === i ? C.yellow : C.paper2).lineStyle(3, C.ink).fillCircle(x, T + 662, 8).strokeCircle(x, T + 662, 8);
    });
    prev.setVisible(i > 0);
    next.setVisible(i < list.length - 1);
    replay?.setVisible(i === list.length - 1);
  };
  show(0);
  return m;
}

// 전 → 후 그림 (튜토리얼과 같은 칸 그림, 화살표로 잇는다)
function drawFrames(scene: Phaser.Scene, page: Phaser.GameObjects.Container, p: Page, y: number) {
  const n = p.frames.length, gap = 64;
  const size = Math.min(48, Math.floor((540 - gap * (n - 1)) / n / p.w), Math.floor(150 / p.h));
  const fw = p.w * size, total = n * fw + (n - 1) * gap, rtl = lang().rtl ? -1 : 1;
  const cells = ensureCellAtlas(scene, profile.skin);
  p.frames.forEach((f, k) => {
    const cx = (-total / 2 + fw / 2 + k * (fw + gap)) * rtl;
    const g = scene.add.graphics();
    const left = cx - fw / 2, top = y - (p.h * size) / 2;
    g.fillStyle(C.plate).fillRoundedRect(left - 6, top - 6, fw + 12, p.h * size + 12, 8);
    for (let r = 0; r < p.h; r++) for (let c = 0; c < p.w; c++) g.fillStyle(C.cellA).fillRoundedRect(left + c * size + 1, top + r * size + 1, size - 2, size - 2, 3);
    page.add(g);
    for (const tile of f.tiles) {
      const tx = left + (tile.x + 0.5) * size, ty = top + (tile.y + 0.5) * size, dim = size * 1.06;
      if (tile.add) g.fillStyle(C.yellow).fillRoundedRect(tx - size / 2, ty - size / 2, size, size, 4);
      page.add(scene.add.image(tx, ty, cells, String(tile.c)).setDisplaySize(dim, dim));
      if (tile.pole) page.add(scene.add.image(tx, ty, cells, `pole-${tile.pole}`).setDisplaySize(dim, dim));
      if (tile.d !== undefined) page.add(scene.add.image(tx, ty, cells, 'needle').setDisplaySize(dim, dim).setRotation(tile.d * Math.PI / 4));
      if (f.spun && tile.d !== undefined) {
        const r = size * 0.72;
        g.lineStyle(4, C.ink).beginPath().arc(tx, ty, r, Math.PI * 0.55, Math.PI * 1.45).strokePath();
      }
    }
    if (f.boom) {
      g.lineStyle(3, C.yellow, 0.9).strokeRoundedRect(left + 2, top + 2, fw - 4, p.h * size - 4, 4);
      g.fillStyle(C.yellow);
      for (const [fx, fy] of [[0.27, 0.33], [0.48, 0.72], [0.66, 0.32], [0.79, 0.64]]) g.fillRect(left + fw * fx, top + p.h * size * fy, 6, 6);
    }
    if (p.hammer && k === 0) page.add(scene.add.image(left + fw * 0.85, top + p.h * size * 0.2, 'gi-flat-hammer').setDisplaySize(60, 60));
    if (k > 0) {
      const ax = cx - (fw / 2 + gap / 2) * rtl, a = scene.add.graphics();
      a.fillStyle(C.ink).fillTriangle(ax + 12 * rtl, y, ax - 8 * rtl, y - 13, ax - 8 * rtl, y + 13).fillRect(Math.min(ax - 22 * rtl, ax - 8 * rtl), y - 4, 14, 8);
      page.add(a);
    }
  });
}
