// 업적 목록
import Phaser from 'phaser';
import { profile, save } from '../save';
import { openStats } from '../stats';
import { ACHIEVEMENTS, achName, achDesc, checkAchievements, ctxFrom } from '../achievements';
import { MagnetGame } from '../logic';
import { audio } from '../audio';
import { Backdrop } from '../backdrop';
import { DW, C, BODY, text, button, inkBox, inkOn, setupView, toast } from '../ui';
import { t } from '../i18n';

const PER = 12;

export class AchievementsScene extends Phaser.Scene {
  private backdrop!: Backdrop;
  constructor() { super('Achievements'); }

  create() {
    this.backdrop = new Backdrop(this);
    // 판 밖에서 채운 업적(스테이지 별, 카드 레벨 등)은 여기서도 확인해 보상한다
    const got = checkAchievements(ctxFrom(MagnetGame.emptyStats(), 0));
    const r = this.add.container(0, 0);
    setupView(this, (ox, oy, vw, vh) => { r.setPosition(ox, oy); this.backdrop.resize(vw, vh); });
    r.add(button(this, 56, 56, 76, 68, '', () => this.scene.start('Title'), { color: C.card, icon: 'k-return', iconOnly: true, sound: 'back' }).setName('back'));
    const done = ACHIEVEMENTS.filter((a) => profile.achievements[a.id]).length;
    r.add(text(this, DW / 2, 56, t('ach.title', { a: done, b: ACHIEVEMENTS.length }), 48, C.text, { maxW: 480 }));
    r.add(button(this, DW - 56, 56, 76, 68, '', () => openStats(this), { color: C.card, icon: 'gi-histogram', iconOnly: true }).setName('achStats'));
    // 칭호: 달성한 업적을 누르면 순위표 이름 옆에 단다
    const titleLine = text(this, DW / 2, 122, '', 20, C.dim, { font: BODY, bold: true, maxW: 640 });
    r.add(titleLine);
    const setTitleLine = () => {
      const cur = ACHIEVEMENTS.find((a) => a.id === profile.title);
      titleLine.setText(cur ? t('ach.titleNow', { n: achName(cur) }) : t('ach.titleHint'));
    };
    setTitleLine();
    // 한 쪽에 PER 개씩. 화살표·좌우로 밀기·마우스 휠로 넘긴다
    const pages = Math.ceil(ACHIEVEMENTS.length / PER);
    const list = this.add.container(0, 0);
    r.add(list);
    let page = 0;
    const show = (p: number) => {
      page = Phaser.Math.Clamp(p, 0, pages - 1);
      list.removeAll(true);
      ACHIEVEMENTS.slice(page * PER, page * PER + PER).forEach((a, i) => {
        const y = 200 + i * 76;
        const got = !!profile.achievements[a.id], worn = profile.title === a.id;
        const box = inkBox(this.add.graphics(), 40, y - 30, DW - 84, 62, got ? C.yellow : C.card, { shadow: 4, line: worn ? 6 : 3 });
        list.add(box);
        if (got) {
          const hit = this.add.zone(DW / 2, y, DW - 84, 62).setInteractive({ useHandCursor: true }).setName('ach-' + a.id);
          hit.on('pointerup', (p: Phaser.Input.Pointer) => {
            if (Math.abs(p.upX - p.downX) > 20) return;
            profile.title = worn ? '' : a.id;
            save();
            audio.ui('toggle');
            setTitleLine();
            show(page);
          });
          list.add(hit);
        }
        if (worn) {
          const tag = this.add.container(DW - 150, y - 30).setAngle(-6);
          const tt = text(this, 0, 0, t('ach.titleTag'), 15, '#faf4e6', { maxW: 90 });
          tag.add([inkBox(this.add.graphics(), -tt.width / 2 - 10, -13, tt.width + 20, 26, 0xd8323f, { r: 4, shadow: 2, line: 2 }), tt]);
          list.add(tag);
        }
        list.add(this.add.image(80, y, got ? 'k-trophy' : 'k-locked').setDisplaySize(36, 36).setTint(got ? parseInt(inkOn(C.yellow).slice(1), 16) : parseInt(C.dim.slice(1), 16)));
        list.add(text(this, 114, y - 11, achName(a), 23, got ? inkOn(C.yellow) : C.dim, { origin: [0, 0.5], maxW: 450 }));
        list.add(text(this, 114, y + 15, achDesc(a), 17, got ? inkOn(C.yellow) : C.dim, { origin: [0, 0.5], font: BODY, bold: true, maxW: 450 }));
        list.add(text(this, DW - 62, y, got ? t('ach.done') : `+${a.reward}`, 22, got ? inkOn(C.yellow) : C.redS, { origin: [1, 0.5] }));
      });
      pageText.setText(`${page + 1} / ${pages}`);
      prev.setEnabled(page > 0);
      next.setEnabled(page < pages - 1);
    };
    const flip = (d: number) => { if (page + d >= 0 && page + d < pages) { audio.ui('click'); show(page + d); } };
    const py = 1150;
    const pageText = text(this, DW / 2, py, '', 30, C.text).setName('achPage');
    const prev = button(this, DW / 2 - 150, py, 96, 76, '', () => show(page - 1), { color: C.card, icon: 'k-left', iconOnly: true }).setName('achPrev');
    const next = button(this, DW / 2 + 150, py, 96, 76, '', () => show(page + 1), { color: C.card, icon: 'k-right', iconOnly: true }).setName('achNext');
    r.add([pageText, prev, next]);
    const swipe = (p: Phaser.Input.Pointer) => {
      const dx = p.upX - p.downX, dy = p.upY - p.downY;
      if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) flip(dx < 0 ? 1 : -1);
    };
    this.input.on('pointerup', swipe);
    this.input.on('pointerupoutside', swipe);
    let wheelAt = 0;
    this.input.on('wheel', (_p: unknown, _o: unknown, _dx: number, dy: number) => {
      if (Math.abs(dy) < 4 || this.time.now - wheelAt < 350) return;
      wheelAt = this.time.now;
      flip(dy > 0 ? 1 : -1);
    });
    show(0);
    got.forEach((a, k) => this.time.delayedCall(400 + k * 2600, () => {
      toast(this, achName(a), t('toast.achievement', { n: a.reward }));
      audio.sample('jingle_achieve', 0.7);
    }));
  }

  update(_t: number, dt: number) { this.backdrop.update(dt); }
}
