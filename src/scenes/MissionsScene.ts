// 오늘의 미션 목록
import Phaser from 'phaser';
import { todayMissions, missionState, missionText, MISSION_BONUS } from '../missions';
import { Backdrop } from '../backdrop';
import { DW, C, BODY, text, button, inkBox, inkOn, fmt, setupView } from '../ui';
import { t } from '../i18n';

export class MissionsScene extends Phaser.Scene {
  private backdrop!: Backdrop;
  constructor() { super('Missions'); }

  create() {
    this.backdrop = new Backdrop(this);
    const r = this.add.container(0, 0);
    setupView(this, (ox, oy, vw, vh) => { r.setPosition(ox, oy); this.backdrop.resize(vw, vh); });
    r.add(button(this, 56, 56, 76, 68, '', () => this.scene.start('Title'), { color: C.card, icon: 'k-return', iconOnly: true, sound: 'back' }).setName('back'));
    r.add(text(this, DW / 2, 56, t('mis.title'), 48, C.text, { maxW: 480 }));
    r.add(text(this, DW / 2, 130, t('mis.sub'), 20, C.dim, { font: BODY, bold: true, maxW: 620, align: 'center', wrap: 620 }));
    const st = missionState();
    todayMissions().forEach((m, i) => {
      const y = 290 + i * 190, done = st.claimed[i];
      const fill = done ? C.yellow : C.card, fg = done ? inkOn(C.yellow) : C.text;
      r.add(inkBox(this.add.graphics(), 40, y - 75, DW - 84, 150, fill, { shadow: 5, line: 4 }));
      r.add(this.add.image(96, y - 22, done ? 'k-checkmark' : 'gi-checklist').setDisplaySize(52, 52).setTint(parseInt(fg.slice(1), 16)));
      r.add(text(this, 140, y - 26, missionText(m), 28, fg, { origin: [0, 0.5], maxW: 400 }).setName('mission' + i));
      r.add(text(this, DW - 66, y - 26, done ? t('mis.done') : `+${m.reward}`, 28, done ? fg : C.redS, { origin: [1, 0.5] }));
      // 진행 막대
      const bx = 72, bw = DW - 220, p = Math.min(1, st.progress[i] / m.goal);
      const bar = this.add.graphics();
      inkBox(bar, bx, y + 22, bw, 30, C.paper2, { r: 15, shadow: 3, line: 3 });
      if (p > 0) bar.fillStyle(done ? C.green : C.blue).fillRoundedRect(bx + 4, y + 26, Math.max(22, (bw - 8) * p), 22, 11);
      r.add(bar);
      r.add(text(this, DW - 66, y + 37, `${fmt(st.progress[i])}/${fmt(m.goal)}`, 22, fg, { origin: [1, 0.5] }));
    });
    // 셋 다 채우면 보너스
    const y = 900;
    r.add(inkBox(this.add.graphics(), 40, y - 50, DW - 84, 100, st.bonus ? C.green : C.paper2, { shadow: 5, line: 4 }));
    const fg = st.bonus ? inkOn(C.green) : C.text;
    r.add(this.add.image(96, y, 'gi-two-coins').setDisplaySize(52, 52).setTint(parseInt(fg.slice(1), 16)));
    r.add(text(this, 140, y, st.bonus ? t('mis.bonusDone', { n: MISSION_BONUS }) : t('mis.bonus', { n: MISSION_BONUS }), 24, fg, { origin: [0, 0.5], maxW: 520 }));
    r.add(button(this, DW / 2, 1100, 420, 96, t('title.start'), () => this.scene.start('Game', { mode: 'normal' }), { color: C.red, size: 40 }).setName('missionPlay'));
  }

  update(_t: number, dt: number) { this.backdrop.update(dt); }
}
