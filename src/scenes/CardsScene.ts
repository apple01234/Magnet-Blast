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
import { checkAchievements, ctxFrom, achName } from '../achievements';
import { MagnetGame } from '../logic';

export class CardsScene extends Phaser.Scene {
  private backdrop!: Backdrop;
  constructor() { super('Cards'); }

  create(data: { leveled?: CardType; ach?: string[][] } = {}) {
    this.backdrop = new Backdrop(this);
    const r = this.add.container(0, 0);
    setupView(this, (ox, oy, vw, vh) => { r.setPosition(ox, oy); this.backdrop.resize(vw, vh); });
    r.add(button(this, 56, 56, 76, 68, '', () => this.scene.start('Title'), { color: C.card, icon: 'k-return', iconOnly: true, sound: 'back' }).setName('back'));
    r.add(text(this, DW / 2, 56, t('cards.title'), 48, C.text, { maxW: 320 }));
    r.add(coinPill(this, 600, 56, profile.coins));
    r.add(text(this, DW / 2, 122, t('cards.sub'), 19, C.dim, { font: BODY, bold: true, maxW: 640 }));
    CARD_TYPES.forEach((type, i) => {
      // 13장이 720x1280 한 화면에 들어가도록 줄 간격 82
      const y = 196 + i * 82, info = CARD_INFO[type];
      const xp = cardXp(type), lv = levelOf(type), max = lv >= CARD_MAX_LV, ready = canLevel(type);
      const row = this.add.container(0, y).setName('cardRow-' + type);
      row.add(inkBox(this.add.graphics(), 40, -38, DW - 84, 76, C.card, { shadow: 4, line: 3 }));
      row.add(this.add.image(86, 0, `card-${info.color}`).setScale(0.27));
      row.add(this.add.image(85, -3, info.icon).setDisplaySize(25, 25).setTint(C.ink));
      const nameT = text(this, 132, -20, t(`card.${type}` as Key), 22, C.text, { origin: [0, 0.5], maxW: 330 });
      row.add(nameT);
      const lvText = max ? t('cards.max') : ready ? t('cards.lvUp', { a: lv, b: lv + 1 }) : t('cards.lv', { n: lv });
      const lvT = text(this, DW - 62, -20, lvText, 24, C.redS, { origin: [1, 0.5], maxW: 150 }).setName('lv');
      row.add(lvT);
      // 경험치 바: 이번 레벨 구간에서 얼마나 찼는지
      const lo = CARD_XP[lv - 1], hi = max ? lo : CARD_XP[lv];
      const p = max ? 1 : Math.min(1, (xp - lo) / (hi - lo));
      const bar = this.add.graphics();
      roundRect(bar, 132, -5, 360, 12, 6, C.paper2);
      if (p > 0) roundRect(bar, 132, -5, Math.max(12, 360 * p), 12, 6, C.yellow);
      bar.lineStyle(3, C.ink).strokeRoundedRect(132, -5, 360, 12, 6);
      row.add(bar);
      // 횟수를 다 채웠으면 그 자리에 코인 버튼
      if (ready) {
        row.add(button(this, DW - 124, 17, 124, 32, fmt(levelCost(lv)), () => this.levelUp(type), { color: C.yellow, icon: 'gi-two-coins', size: 18, sound: null }).setName('levelUp-' + type));
      } else {
        row.add(text(this, DW - 62, 1, max ? String(xp) : t('cards.xp', { a: xp, b: hi }), 16, C.dim, { origin: [1, 0.5], font: BODY, bold: true, maxW: 150 }));
      }
      const w = ready ? 390 : 530;
      // 지금 강화와 다음 레벨에 생기는 것을 한 줄에 (지금 것 오른쪽에 흐리게)
      const next = nextPerk(type, lv);
      const now = text(this, 132, 22, perksAt(type, lv).join('  ·  '), 16, C.text, { origin: [0, 0.5], font: BODY, bold: true, maxW: next && !ready ? w * 0.58 : w });
      row.add(now);
      // 코인 버튼이 있으면 아래 줄에 자리가 없어서 이름 옆에
      const nx = ready ? 132 + nameT.displayWidth + 16 : 132 + now.displayWidth + 14;
      const nw = ready ? DW - 62 - lvT.displayWidth - 16 - nx : w - now.displayWidth - 14;
      if (next && nw > 80) row.add(text(this, nx, ready ? -19 : 22, '▸ ' + t('cards.next', { n: lv + 1, perk: next }), 14, C.dim, { origin: [0, 0.5], font: BODY, bold: true, maxW: nw }));
      r.add(row);
    });
    // 레벨을 올리면 화면을 다시 그리고 알림을 띄운다
    if (data.leveled) {
      const type = data.leveled, lv = levelOf(type), perks = perksAt(type, lv);
      toast(this, t('toast.cardLevel', { card: t(`card.${type}` as Key), n: lv }), perks[perks.length - 1], CARD_INFO[type].icon);
    }
    // 레벨 업으로 달성한 업적 (카드 알림 다음에)
    (data.ach ?? []).forEach((n, k) => this.time.delayedCall(2600 * (k + 1), () => { toast(this, n[0], n[1]); audio.sample('jingle_achieve', 0.7); }));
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
    const ach = checkAchievements(ctxFrom(MagnetGame.emptyStats(), 0)).map((a) => [achName(a), t('toast.achievement', { n: a.reward })]);
    this.scene.restart({ leveled: type, ach });
  }

  update(_t: number, dt: number) { this.backdrop.update(dt); }
}
