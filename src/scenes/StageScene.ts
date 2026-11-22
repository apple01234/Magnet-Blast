// 스테이지 목록: 30칸 격자. 앞 스테이지를 깨면 다음 칸이 열린다. 칸을 누르면 목표 창 → 시작
import Phaser from 'phaser';
import { profile } from '../save';
import { audio } from '../audio';
import { Backdrop } from '../backdrop';
import { GOLD_HEX } from '../logic';
import { STAGES, STAGE_REWARD, stageGoalText, type StageDef } from '../stages';
import { DW, C, BODY, text, button, inkBox, inkOn, modal, reduced, setupView } from '../ui';
import { t } from '../i18n';

export const stageStars = (id: number) => profile.stages?.[String(id)] ?? 0;
export const stageUnlocked = (id: number) => id === 1 || stageStars(id - 1) > 0;
export const totalStars = () => STAGES.reduce((s, st) => s + stageStars(st.id), 0);

export class StageScene extends Phaser.Scene {
  private backdrop!: Backdrop;
  constructor() { super('Stage'); }

  create() {
    this.backdrop = new Backdrop(this);
    const r = this.add.container(0, 0);
    setupView(this, (ox, oy, vw, vh) => { r.setPosition(ox, oy); this.backdrop.resize(vw, vh); });
    r.add(button(this, 56, 56, 76, 68, '', () => this.scene.start('Title'), { color: C.card, icon: 'k-return', iconOnly: true, sound: 'back' }).setName('back'));
    r.add(text(this, DW / 2, 56, t('stage.title'), 48, C.text, { maxW: 400 }));
    // 모은 별 딱지
    const tot = totalStars();
    const badge = this.add.container(DW - 92, 56).setAngle(3);
    badge.add(inkBox(this.add.graphics(), -70, -26, 140, 52, C.yellow, { r: 26, shadow: 4, line: 3 }));
    badge.add(this.add.image(-40, 0, 'k-star').setDisplaySize(34, 34).setTint(C.ink));
    badge.add(text(this, 18, 0, `${tot}/${STAGES.length * 3}`, 24, inkOn(C.yellow), { maxW: 80 }).setName('starTotal'));
    r.add(badge);
    r.add(text(this, DW / 2, 128, t('stage.sub', { n: STAGE_REWARD.perStar, m: STAGE_REWARD.milestone }), 19, C.dim, { font: BODY, bold: true, maxW: 640 }));

    // 다음에 할 스테이지 (열렸는데 아직 못 깬 첫 칸)
    const current = STAGES.find((s) => stageUnlocked(s.id) && !stageStars(s.id))?.id ?? -1;
    const COLS = 5, TW = 112, TH = 132, GX = 22, GY = 20, X0 = (DW - (COLS * TW + (COLS - 1) * GX)) / 2, Y0 = 178;
    STAGES.forEach((st, i) => {
      const x = X0 + (i % COLS) * (TW + GX) + TW / 2, y = Y0 + Math.floor(i / COLS) * (TH + GY) + TH / 2;
      r.add(this.tile(st, x, y, TW, TH, st.id === current));
    });
  }

  private tile(st: StageDef, x: number, y: number, w: number, h: number, current: boolean) {
    const open = stageUnlocked(st.id), stars = stageStars(st.id), boss = st.id % 10 === 0;
    const fill = !open ? C.paper2 : current ? C.red : C.card;
    const fg = inkOn(fill);
    const c = this.add.container(x, y).setName('stage' + st.id);
    const g = this.add.graphics();
    const draw = (d: number) => { g.clear(); inkBox(g, -w / 2 + d, -h / 2 + d, w, h, fill, { r: 12, shadow: 5 - d, line: 4 }); };
    draw(0);
    const inner = this.add.container(0, 0);
    c.add([g, inner]);
    if (open) {
      inner.add(text(this, 0, -18, String(st.id), 46, boss && !current ? C.redS : fg));
      [-1, 0, 1].forEach((k, i) => this.star(inner, k * 30, 36 - (k ? 0 : 5), k ? 26 : 30, i < stars, current));
    } else {
      inner.add(this.add.image(0, -8, 'k-locked').setDisplaySize(40, 40).setTint(C.ink).setAlpha(0.5));
      inner.add(text(this, 0, 38, String(st.id), 20, C.dim));
    }
    // 10·20·30: 첫 성공 보너스 딱지
    if (boss && !stars) {
      const tag = this.add.container(w / 2 - 14, -h / 2 + 2).setAngle(10);
      tag.add(inkBox(this.add.graphics(), -30, -14, 60, 28, C.yellow, { r: 14, shadow: 2, line: 3 }));
      tag.add(text(this, 0, 0, `+${STAGE_REWARD.milestone}`, 16, inkOn(C.yellow), { maxW: 54 }));
      inner.add(tag);
    }
    if (current && !reduced()) this.tweens.add({ targets: c, angle: { from: -3, to: 3 }, duration: 700, yoyo: true, repeat: -1, ease: 'Sine.InOut' });
    c.setSize(w + 6, h + 6).setInteractive({ useHandCursor: true });
    let pressed = false;
    c.on('pointerdown', () => { pressed = true; draw(4); inner.setPosition(4, 4); });
    c.on('pointerout', () => { if (pressed) { pressed = false; draw(0); inner.setPosition(0, 0); } });
    c.on('pointerup', () => {
      if (!pressed) return;
      pressed = false; draw(0); inner.setPosition(0, 0);
      if (!open) { audio.ui('back'); this.tweens.add({ targets: c, x: x + 6, duration: 50, yoyo: true, repeat: 2 }); return; }
      audio.ui('click');
      this.intro(st);
    });
    return c;
  }

  // 별 하나: 딴 별은 금색 + 잉크 그림자, 못 딴 별은 빈 자리
  private star(c: Phaser.GameObjects.Container, x: number, y: number, s: number, on: boolean, onRed = false) {
    if (on) c.add(this.add.image(x + 3, y + 3, 'k-star').setDisplaySize(s, s).setTint(C.ink));
    c.add(this.add.image(x, y, 'k-star').setDisplaySize(s, s).setTint(on ? GOLD_HEX : onRed ? 0xffffff : C.ink).setAlpha(on ? 1 : onRed ? 0.4 : 0.18));
  }

  // 시작 전 창: 목표 · 블록 수 · 별 조건 · 요령
  private intro(st: StageDef) {
    const stars = stageStars(st.id);
    const H = st.hint ? 720 : 620, T = -H / 2;
    const m = modal(this, 580, H);
    m.layer.setName('stageIntro');
    const b = m.box;
    b.add(text(this, 0, T + 64, t('stage.hud', { n: st.id }), 56, C.redS, { stroke: C.inkS, strokeW: 8, shadow: 5, maxW: 500 }));
    // 목표 딱지
    const goal = this.add.container(0, T + 160).setAngle(-1.5);
    goal.add(inkBox(this.add.graphics(), -240, -42, 480, 84, C.yellow, { shadow: 5 }));
    goal.add(text(this, 0, -12, t('stage.goal'), 16, inkOn(C.yellow), { font: BODY, bold: true }));
    goal.add(text(this, 0, 14, stageGoalText(st), 30, inkOn(C.yellow), { maxW: 440 }).setName('goalText'));
    b.add(goal);
    b.add(text(this, 0, T + 245, t('stage.pieces', { n: st.pieces }), 26, C.text, { font: BODY, bold: true, maxW: 500 }));
    // 별 조건 3줄
    const rules = [t('stage.star1'), t('stage.starLeft', { n: st.stars[0] }), t('stage.starLeft', { n: st.stars[1] })];
    rules.forEach((s, i) => {
      const y = T + 310 + i * 48;
      for (let k = 0; k <= i; k++) this.star(b, -200 + k * 30, y, 28, i < stars);
      b.add(text(this, -110, y, s, 22, C.text, { origin: [0, 0.5], font: BODY, bold: true, maxW: 330 }));
    });
    if (st.hint) {
      const hy = T + 500;
      b.add(inkBox(this.add.graphics(), -250, hy - 46, 500, 92, C.paper2, { shadow: 0, line: 3 }));
      b.add(text(this, 0, hy, t(st.hint), 20, C.text, { font: BODY, bold: true, wrap: 460, maxW: 470, lineSpacing: 4 }));
    }
    b.add(button(this, 70, H / 2 - 74, 300, 88, t('stage.start'), () => this.scene.start('Game', { mode: 'stage', stage: st.id }), { color: C.red, size: 36 }).setName('stageStart'));
    b.add(button(this, -175, H / 2 - 74, 150, 88, t('common.close'), () => m.close(), { color: C.card, size: 24, sound: 'back' }).setName('stageClose'));
  }

  update(_t: number, dt: number) { this.backdrop.update(dt); }
}
