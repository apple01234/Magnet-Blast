// 업적 목록
import Phaser from 'phaser';
import { profile } from '../save';
import { ACHIEVEMENTS } from '../achievements';
import { Backdrop } from '../backdrop';
import { DW, C, BODY, text, button, roundRect, fmt, setupView } from '../ui';

export class AchievementsScene extends Phaser.Scene {
  private backdrop!: Backdrop;
  constructor() { super('Achievements'); }

  create() {
    this.backdrop = new Backdrop(this);
    const r = this.add.container(0, 0);
    setupView(this, (ox, oy, vw, vh) => { r.setPosition(ox, oy); this.backdrop.resize(vw, vh); });
    r.add(button(this, 56, 56, 76, 68, '', () => this.scene.start('Title'), { color: C.line, textColor: '#ffffff', icon: 'k-return', iconOnly: true, sound: 'back' }).setName('back'));
    const done = ACHIEVEMENTS.filter((a) => profile.achievements[a.id]).length;
    r.add(text(this, DW / 2, 56, `업적 ${done}/${ACHIEVEMENTS.length}`, 48, '#ffffff', { shadow: true }));
    const t = profile.totals;
    r.add(text(this, DW / 2, 122, `${fmt(t.games)}판 · ${fmt(t.lines)}줄 · 폭탄 ${fmt(t.bombs)} · 최고 ${fmt(profile.best)}점`, 19, C.dim, { font: BODY, bold: true }));
    ACHIEVEMENTS.forEach((a, i) => {
      const y = 200 + i * 76;
      const got = !!profile.achievements[a.id];
      const g = this.add.graphics();
      roundRect(g, 36, y - 32, DW - 72, 66, 14, got ? 0x231a4f : C.panel, 0.95);
      if (got) g.lineStyle(2, C.gold, 0.8).strokeRoundedRect(36, y - 32, DW - 72, 66, 14);
      r.add(g);
      r.add(this.add.image(80, y, got ? 'k-trophy' : 'k-locked').setDisplaySize(40, 40).setTint(got ? C.gold : 0x5d6390));
      r.add(text(this, 116, y - 12, a.name, 24, got ? '#ffffff' : '#9aa0c8', { origin: [0, 0.5] }));
      r.add(text(this, 116, y + 16, a.desc, 17, C.dim, { origin: [0, 0.5], font: BODY, bold: true }));
      r.add(text(this, DW - 56, y, got ? '완료' : `+${a.reward}`, 22, got ? '#69db7c' : '#ffd76a', { origin: [1, 0.5] }));
    });
  }

  update(_t: number, dt: number) { this.backdrop.update(dt); }
}
