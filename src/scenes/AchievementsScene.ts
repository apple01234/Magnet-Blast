// 업적 목록
import Phaser from 'phaser';
import { profile } from '../save';
import { ACHIEVEMENTS } from '../achievements';
import { Backdrop } from '../backdrop';
import { DW, C, BODY, text, button, inkBox, inkOn, fmt, setupView } from '../ui';

export class AchievementsScene extends Phaser.Scene {
  private backdrop!: Backdrop;
  constructor() { super('Achievements'); }

  create() {
    this.backdrop = new Backdrop(this);
    const r = this.add.container(0, 0);
    setupView(this, (ox, oy, vw, vh) => { r.setPosition(ox, oy); this.backdrop.resize(vw, vh); });
    r.add(button(this, 56, 56, 76, 68, '', () => this.scene.start('Title'), { color: C.card, icon: 'k-return', iconOnly: true, sound: 'back' }).setName('back'));
    const done = ACHIEVEMENTS.filter((a) => profile.achievements[a.id]).length;
    r.add(text(this, DW / 2, 56, `업적 ${done}/${ACHIEVEMENTS.length}`, 48, C.text));
    const t = profile.totals;
    r.add(text(this, DW / 2, 122, `${fmt(t.games)}판 했고, ${fmt(t.lines)}줄 지웠어요`, 20, C.dim, { font: BODY, bold: true }));
    ACHIEVEMENTS.forEach((a, i) => {
      const y = 200 + i * 76;
      const got = !!profile.achievements[a.id];
      r.add(inkBox(this.add.graphics(), 40, y - 30, DW - 84, 62, got ? C.yellow : C.card, { shadow: 4, line: 3 }));
      r.add(this.add.image(80, y, got ? 'k-trophy' : 'k-locked').setDisplaySize(36, 36).setTint(got ? parseInt(inkOn(C.yellow).slice(1), 16) : parseInt(C.dim.slice(1), 16)));
      r.add(text(this, 114, y - 11, a.name, 23, got ? inkOn(C.yellow) : C.dim, { origin: [0, 0.5] }));
      r.add(text(this, 114, y + 15, a.desc, 17, got ? inkOn(C.yellow) : C.dim, { origin: [0, 0.5], font: BODY, bold: true }));
      r.add(text(this, DW - 62, y, got ? '완료' : `+${a.reward}`, 22, got ? inkOn(C.yellow) : C.redS, { origin: [1, 0.5] }));
    });
  }

  update(_t: number, dt: number) { this.backdrop.update(dt); }
}
