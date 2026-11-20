// 카드 레벨 목록: 카드마다 레벨, 경험치 바(쓴 횟수), 지금 강화, 다음 레벨에 생기는 것.
// 쓴 횟수를 다 채운 카드는 코인을 내고 레벨을 올린다
import Phaser from 'phaser';
import { CARD_INFO, CARD_TYPES, CARD_XP, CARD_MAX_LV, type CardType } from '../data';
import { cardXp, levelOf, perksAt, nextPerk, canLevel, levelCost, buyLevel } from '../cards';
import { profile } from '../save';
import { audio } from '../audio';
import { Backdrop } from '../backdrop';
import { DW, C, BODY, text, button, inkBox, roundRect, setupView, coinPill, toast, fmt } from '../ui';
import { t, type Key } from '../i18n';

export class CardsScene extends Phaser.Scene {
  private backdrop!: Backdrop;
  constructor() { super('Cards'); }

  create(data: { leveled?: CardType } = {}) {
    this.backdrop = new Backdrop(this);
    const r = this.add.container(0, 0);
    setupView(this, (ox, oy, vw, vh) => { r.setPosition(ox, oy); this.backdrop.resize(vw, vh); });
    r.add(button(this, 56, 56, 76, 68, '', () => this.scene.start('Title'), { color: C.card, icon: 'k-return', iconOnly: true, sound: 'back' }).setName('back'));
    r.add(text(this, DW / 2, 56, t('cards.title'), 48, C.text, { maxW: 320 }));
    r.add(coinPill(this, 600, 56, profile.coins));
    r.add(text(this, DW / 2, 122, t('cards.sub'), 19, C.dim, { font: BODY, bold: true, maxW: 640 }));
    CARD_TYPES.forEach((type, i) => {
      const y = 204 + i * 106, info = CARD_INFO[type];
      const xp = cardXp(type), lv = levelOf(type), max = lv >= CARD_MAX_LV, ready = canLevel(type);
      const row = this.add.container(0, y).setName('cardRow-' + type);
      row.add(inkBox(this.add.graphics(), 40, -48, DW - 84, 96, C.card, { shadow: 4, line: 3 }));
      row.add(this.add.image(88, 0, `card-${info.color}`).setScale(0.33));
      row.add(this.add.image(87, -4, info.icon).setDisplaySize(30, 30).setTint(C.ink));
      row.add(text(this, 132, -27, t(`card.${type}` as Key), 24, C.text, { origin: [0, 0.5], maxW: 330 }));
      const lvText = max ? t('cards.max') : ready ? t('cards.lvUp', { a: lv, b: lv + 1 }) : t('cards.lv', { n: lv });
      row.add(text(this, DW - 62, -26, lvText, 26, C.redS, { origin: [1, 0.5], maxW: 150 }).setName('lv'));
      // 경험치 바: 이번 레벨 구간에서 얼마나 찼는지
      const lo = CARD_XP[lv - 1], hi = max ? lo : CARD_XP[lv];
      const p = max ? 1 : Math.min(1, (xp - lo) / (hi - lo));
      const bar = this.add.graphics();
      roundRect(bar, 132, -9, 360, 16, 8, C.paper2);
      if (p > 0) roundRect(bar, 132, -9, Math.max(16, 360 * p), 16, 8, C.yellow);
      bar.lineStyle(3, C.ink).strokeRoundedRect(132, -9, 360, 16, 8);
      row.add(bar);
      // 횟수를 다 채웠으면 그 자리에 코인 버튼
      if (ready) {
        row.add(button(this, DW - 124, 12, 124, 40, fmt(levelCost(lv)), () => this.levelUp(type), { color: C.yellow, icon: 'gi-two-coins', size: 20, sound: null }).setName('levelUp-' + type));
      } else {
        row.add(text(this, DW - 62, -1, max ? String(xp) : t('cards.xp', { a: xp, b: hi }), 16, C.dim, { origin: [1, 0.5], font: BODY, bold: true, maxW: 150 }));
      }
      const w = ready ? 390 : 530;
      row.add(text(this, 132, 19, perksAt(type, lv).join('  ·  '), 17, C.text, { origin: [0, 0.5], font: BODY, bold: true, maxW: w }));
      const next = nextPerk(type, lv);
      if (next) row.add(text(this, 132, 37, t('cards.next', { n: lv + 1, perk: next }), 15, C.dim, { origin: [0, 0.5], font: BODY, bold: true, maxW: w }));
      r.add(row);
    });
    // 레벨을 올리면 화면을 다시 그리고 알림을 띄운다
    if (data.leveled) {
      const type = data.leveled, lv = levelOf(type), perks = perksAt(type, lv);
      toast(this, t('toast.cardLevel', { card: t(`card.${type}` as Key), n: lv }), perks[perks.length - 1], CARD_INFO[type].icon);
    }
  }

  private levelUp(type: CardType) {
    const cost = levelCost(levelOf(type));
    if (!buyLevel(type)) {
      audio.ui('error');
      toast(this, t('toast.noCoins'), t('toast.noCoinsSub', { n: fmt(cost - profile.coins) }), 'gi-two-coins');
      return;
    }
    audio.ui('buy');
    audio.sample('jingle_achieve', 0.6);
    this.scene.restart({ leveled: type });
  }

  update(_t: number, dt: number) { this.backdrop.update(dt); }
}
