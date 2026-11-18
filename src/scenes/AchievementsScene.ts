// 업적 목록
import Phaser from 'phaser';
import { profile } from '../save';
import { ACHIEVEMENTS, achName, achDesc } from '../achievements';
import { Backdrop } from '../backdrop';
import { DW, C, BODY, text, button, inkBox, inkOn, fmt, setupView } from '../ui';
import { t } from '../i18n';

export class AchievementsScene extends Phaser.Scene {
  private backdrop!: Backdrop;
  constructor() { super('Achievements'); }

  create() {
    this.backdrop = new Backdrop(this);
    const r = this.add.container(0, 0);
    setupView(this, (ox, oy, vw, vh) => { r.setPosition(ox, oy); this.backdrop.resize(vw, vh); });
    r.add(button(this, 56, 56, 76, 68, '', () => this.scene.start('Title'), { color: C.card, icon: 'k-return', iconOnly: true, sound: 'back' }).setName('back'));
    const done = ACHIEVEMENTS.filter((a) => profile.achievements[a.id]).length;
    r.add(text(this, DW / 2, 56, t('ach.title', { a: done, b: ACHIEVEMENTS.length }), 48, C.text, { maxW: 480 }));
    const tot = profile.totals;
    r.add(text(this, DW / 2, 122, t('ach.summary', { games: fmt(tot.games), lines: fmt(tot.lines) }), 20, C.dim, { font: BODY, bold: true, maxW: 640 }));
    ACHIEVEMENTS.forEach((a, i) => {
      const y = 200 + i * 76;
      const got = !!profile.achievements[a.id];
      r.add(inkBox(this.add.graphics(), 40, y - 30, DW - 84, 62, got ? C.yellow : C.card, { shadow: 4, line: 3 }));
      r.add(this.add.image(80, y, got ? 'k-trophy' : 'k-locked').setDisplaySize(36, 36).setTint(got ? parseInt(inkOn(C.yellow).slice(1), 16) : parseInt(C.dim.slice(1), 16)));
      r.add(text(this, 114, y - 11, achName(a), 23, got ? inkOn(C.yellow) : C.dim, { origin: [0, 0.5], maxW: 450 }));
      r.add(text(this, 114, y + 15, achDesc(a), 17, got ? inkOn(C.yellow) : C.dim, { origin: [0, 0.5], font: BODY, bold: true, maxW: 450 }));
      r.add(text(this, DW - 62, y, got ? t('ach.done') : `+${a.reward}`, 22, got ? inkOn(C.yellow) : C.redS, { origin: [1, 0.5] }));
    });
  }

  update(_t: number, dt: number) { this.backdrop.update(dt); }
}
