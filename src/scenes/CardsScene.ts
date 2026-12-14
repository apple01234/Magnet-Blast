// 카드 레벨 목록: 카드마다 레벨, 경험치 바(쓴 횟수), 지금 강화, 다음 레벨에 생기는 것.
// 쓴 횟수를 다 채운 카드는 코인을 내고 레벨을 올린다
import Phaser from 'phaser';
import { CARD_INFO, CARD_TYPES, CARD_XP, CARD_MAX_LV, BOMB_LINES, perkTier, type CardType } from '../data';
import { cardXp, levelOf, perksAt, nextPerk, canLevel, levelCost, buyLevel, bulkUpgradePlan, buyBulkLevels } from '../cards';
import { profile } from '../save';
import { audio } from '../audio';
import { Backdrop } from '../backdrop';
import { DW, ZOOM, C, BODY, text, button, inkBox, roundRect, setupView, coinPill, toast, fmt, modal } from '../ui';
import { t, type Key } from '../i18n';
import { checkAchievements, ctxFrom, achName } from '../achievements';
import { MagnetGame } from '../logic';
import { openCardPractice } from '../cardPractice';
import { menuTourStop, tapCue, visitMenuStop } from '../menuTour';

function cardDesc(type: CardType, lv: number): string {
  if (type === 'bomb') return t('sel.bomb', { m: BOMB_LINES[perkTier(lv)], n: 0 }).replace(/\s*[（(]0\/\d+[)）]\s*$/, '');
  if (CARD_INFO[type].pick) return t(`sel.${type}` as Key);
  return t(`cardHint.${type}` as Key);
}

export class CardsScene extends Phaser.Scene {
  private backdrop!: Backdrop;
  private moved = false; // 목록을 끌어서 밀었으면 그 손떼기로 버튼을 누르지 않는다
  private inertia: (dt: number) => void = () => {};
  private scrollPos = () => 0;
  constructor() { super('Cards'); }

  create(data: { leveled?: CardType; bulk?: number; ach?: string[][]; scroll?: number } = {}) {
    // Phaser 는 다음에 데이터 없이 이 화면을 열 때 지난 데이터를 다시 넘긴다. 레벨 업 알림·스크롤 위치가 되살아나지 않게 비운다
    this.sys.settings.data = {};
    this.backdrop = new Backdrop(this);
    const r = this.add.container(0, 0);
    // 카드 목록은 위아래로 밀어서 본다(손가락으로 끌기·마우스 휠). 제목 줄은 위에 고정하고 목록이 그 밑으로 지나간다
    const list = this.add.container(0, 0);
    const head = this.add.container(0, 0);
    const headBg = this.add.graphics();
    head.add(headBg);
    r.add([list, head]);
    const TOP = 216, ROW = 172; // 칸 높이 148 + 사이 여백 // 목록이 시작하는 높이, 줄 간격
    let viewH = 1280, scroll = 0, vel = 0, maxScroll = 0;
    const clamp = () => { scroll = Phaser.Math.Clamp(scroll, 0, maxScroll); list.y = -scroll; };
    setupView(this, (ox, oy, vw, vh) => {
      r.setPosition(ox, oy);
      this.backdrop.resize(vw, vh);
      // 제목 줄 배경: 화면 맨 위부터 TOP 까지 가린다(위로 올라간 카드가 비치지 않게). 아래쪽 이중 잉크 선
      headBg.clear().fillStyle(C.paper, 1).fillRect(-ox, -oy, vw, oy + TOP - 8);
      headBg.lineStyle(4, C.ink, 1).lineBetween(-ox, TOP - 8, vw - ox, TOP - 8);
      headBg.lineStyle(1.5, C.ink, 0.2).lineBetween(-ox, TOP - 14, vw - ox, TOP - 14);
      viewH = vh - oy; // 화면 아래 끝 (r 좌표)
      maxScroll = Math.max(0, TOP + 16 + CARD_TYPES.length * ROW + 24 - viewH); // 맨 아래 여백 24
      clamp();
    });
    headBg.setInteractive(new Phaser.Geom.Rectangle(-2000, -2000, 6000, 2000 + TOP - 8), Phaser.Geom.Rectangle.Contains); // 제목 줄 밑의 카드 버튼이 눌리지 않게
    head.add(button(this, 56, 56, 76, 68, '', () => this.scene.start('Title'), { color: C.card, icon: 'k-return', iconOnly: true, sound: 'back' }).setName('back'));
    head.add(text(this, DW / 2, 56, t('cards.title'), 48, C.text, { maxW: 320 }));
    head.add(coinPill(this, 600, 56, profile.coins));
    head.add(text(this, DW / 2, 107, t('cards.sub'), 20, C.dim, { font: BODY, bold: true, maxW: 650 }));
    let practicing = false;
    const practiceCue = this.add.container();
    const openPractice = (type: CardType) => {
      if (practicing) return;
      practicing = true;
      vel = 0;
      visitMenuStop('cards');
      practiceCue.setVisible(false);
      openCardPractice(this, type, () => { practicing = false; });
    };
    const practice = button(this, 207, 164, 306, 64, t('cards.practice'), () => openPractice('hammer'),
      { color: C.yellow, icon: 'gi-flat-hammer', size: 25 }).setName('cardsPractice');
    const bulk = button(this, 520, 164, 282, 64, t('cards.bulk'), () => {
      if (practicing) return;
      practicing = true;
      vel = 0;
      this.confirmBulk(() => { practicing = false; });
    }, { color: C.blue, icon: 'gi-two-coins', size: 25 }).setName('bulkUpgrade');
    bulk.setEnabled(bulkUpgradePlan().count > 0);
    head.add([practice, bulk, practiceCue]);
    if (menuTourStop() === 'cards') tapCue(this, practiceCue, practice);

    // 끌어서 밀기. 10px 넘게 움직였으면 손을 뗄 때 버튼이 눌리지 않게 한다
    let downY = 0, lastY = 0, lastT = 0, dragging = false;
    this.moved = false;
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => { if (!practicing) { downY = lastY = p.y; lastT = this.time.now; dragging = true; this.moved = false; vel = 0; } });
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      if (practicing || !dragging || !p.isDown) return;
      if (Math.abs(p.y - downY) > 10) this.moved = true;
      const dy = (p.y - lastY) / ZOOM, dt = Math.max(1, this.time.now - lastT);
      scroll -= dy; vel = -dy / dt; lastY = p.y; lastT = this.time.now;
      clamp();
    });
    this.input.on('pointerup', () => { dragging = false; });
    this.input.on('wheel', (_p: unknown, _o: unknown, _dx: number, dy: number) => { if (!practicing) { scroll += dy; vel = 0; clamp(); } });
    this.inertia = (dt: number) => {
      if (dragging || Math.abs(vel) < 0.01) return;
      scroll += vel * dt; vel *= Math.pow(0.995, dt);
      clamp();
    };

    CARD_TYPES.forEach((type, i) => {
      const y = TOP + 16 + ROW / 2 + i * ROW, info = CARD_INFO[type];
      const xp = cardXp(type), lv = levelOf(type), max = lv >= CARD_MAX_LV, ready = canLevel(type);
      const row = this.add.container(0, y).setName('cardRow-' + type);
      row.add(inkBox(this.add.graphics(), 36, -74, DW - 78, 148, C.card, { r: 14, shadow: 5, line: 3 }));
      row.add(button(this, 98, 0, 88, 92, '', () => { if (!this.moved) openPractice(type); },
        { color: C.paper2, icon: info.icon, iconOnly: true }).setName('try-' + type));
      const nameT = text(this, 166, -46, t(`card.${type}` as Key), 28, C.text, { origin: [0, 0.5], maxW: 280 });
      row.add(nameT);
      row.add(text(this, 166, -18, cardDesc(type, lv), 16, C.dim, { origin: [0, 0.5], font: BODY, bold: true, maxW: 320 }));
      const lvText = max ? t('cards.max') : ready ? t('cards.lvUp', { a: lv, b: lv + 1 }) : t('cards.lv', { n: lv });
      const lvT = text(this, DW - 64, -46, lvText, 28, C.redS, { origin: [1, 0.5], maxW: 160 }).setName('lv');
      row.add(lvT);
      // 경험치 바: 이번 레벨 구간에서 얼마나 찼는지
      const lo = CARD_XP[lv - 1], hi = max ? lo : CARD_XP[lv];
      const p = max ? 1 : Math.min(1, (xp - lo) / (hi - lo));
      const BW = 300;
      const bar = this.add.graphics();
      roundRect(bar, 166, -4, BW, 16, 8, C.paper2);
      if (p > 0) roundRect(bar, 166, -4, Math.max(16, BW * p), 16, 8, C.yellow);
      bar.lineStyle(3, C.ink).strokeRoundedRect(166, -4, BW, 16, 8);
      row.add(bar);
      // 횟수를 다 채웠으면 그 자리에 코인 버튼
      if (ready) {
        row.add(button(this, DW - 132, 16, 136, 42, fmt(levelCost(lv)), () => { if (!this.moved) this.levelUp(type); }, { color: C.yellow, icon: 'gi-two-coins', size: 22, sound: null }).setName('levelUp-' + type));
      } else {
        row.add(text(this, DW - 64, 4, max ? String(xp) : t('cards.xp', { a: xp, b: hi }), 19, C.dim, { origin: [1, 0.5], font: BODY, bold: true, maxW: 170 }));
      }
      // 지금 강화와 다음 레벨에 생기는 것 (한 줄씩)
      const next = nextPerk(type, lv);
      row.add(text(this, 166, 32, perksAt(type, lv).join('  ·  '), 18, C.text, { origin: [0, 0.5], font: BODY, bold: true, maxW: ready ? 300 : 470 }));
      if (next) row.add(text(this, 166, 54, '▸ ' + t('cards.next', { n: lv + 1, perk: next }), 15, C.dim, { origin: [0, 0.5], font: BODY, bold: true, maxW: ready ? 300 : 470 }));
      list.add(row);
    });
    // 레벨을 올린 뒤 다시 그릴 때 보던 자리 그대로
    scroll = data.scroll ?? 0;
    clamp();
    this.scrollPos = () => scroll;
    // 레벨을 올리면 화면을 다시 그리고 알림을 띄운다
    if (data.leveled) {
      const type = data.leveled, lv = levelOf(type), perks = perksAt(type, lv);
      toast(this, t('toast.cardLevel', { card: t(`card.${type}` as Key), n: lv }), perks[perks.length - 1], CARD_INFO[type].icon);
    }
    if (data.bulk) toast(this, t('cards.bulkApplied', { n: data.bulk }));
    // 레벨 업으로 달성한 업적 (카드 알림 다음에)
    (data.ach ?? []).forEach((n, k) => this.time.delayedCall(2600 * (k + 1), () => { toast(this, n[0], n[1]); audio.sample('jingle_achieve', 0.7); }));
  }

  private confirmBulk(onClose: () => void) {
    const plan = bulkUpgradePlan();
    const m = modal(this, 610, 375, 160);
    const close = () => { m.close(); onClose(); };
    m.onBack(close);
    const price = t('cards.bulkCost', { n: plan.count, coins: fmt(plan.cost) });
    const missing = Math.max(0, plan.cost - profile.coins);
    m.box.add([
      text(this, 0, -110, t('cards.bulkConfirm'), 34, C.text, { wrap: 520, maxW: 540 }),
      text(this, 0, -4, price, 28, C.text, { maxW: 530 }),
      button(this, -136, 108, 230, 68, t('common.close'), close, { color: C.paper2, size: 24 }).setName('bulkCancel'),
      button(this, 136, 108, 230, 68, t('cards.confirm'), () => {
        if (!buyBulkLevels(plan)) {
          m.close();
          if (bulkUpgradePlan().count) this.confirmBulk(onClose);
          else onClose();
          return;
        }
        close();
        audio.ui('buy');
        audio.sample('jingle_achieve', 0.6);
        this.scene.restart({ bulk: plan.count, ach: this.upgradeAchievements(), scroll: this.scrollPos() });
      }, { color: C.yellow, size: 24 }).setName('bulkConfirm').setEnabled(!missing),
    ]);
    if (missing) m.box.add(text(this, 0, 40, t('toast.noCoinsSub', { n: fmt(missing) }), 22, C.redS, { maxW: 510 }));
  }

  private upgradeAchievements() {
    return checkAchievements(ctxFrom(MagnetGame.emptyStats(), 0)).map((a) => [achName(a), t('toast.achievement', { n: a.reward })]);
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
    this.scene.restart({ leveled: type, ach: this.upgradeAchievements(), scroll: this.scrollPos() });
  }

  update(_t: number, dt: number) { this.backdrop.update(dt); this.inertia(dt); }
}
