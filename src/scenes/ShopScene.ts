// 상점: 스킨(블록 모양 + 화면 테마)을 코인으로 산다. 앱에서는 인앱 결제도
import Phaser from 'phaser';
import { profile, save, addCoins, ownsSkin } from '../save';
import { audio } from '../audio';
import { iap } from '../monetization';
import { SKINS, type Skin } from '../skins';
import { ensureSkin, blockKey, CELL_IN_TEX } from '../textures';
import { checkAchievements, ctxFrom, achName } from '../achievements';
import { MagnetGame } from '../logic';
import { Backdrop } from '../backdrop';
import { DW, C, BODY, text, button, coinPill, inkBox, toast, setupView, applyTheme } from '../ui';
import { t, type Key } from '../i18n';

export class ShopScene extends Phaser.Scene {
  private backdrop!: Backdrop;
  private root!: Phaser.GameObjects.Container;
  private pill!: ReturnType<typeof coinPill>;
  private grid!: Phaser.GameObjects.Container;

  constructor() { super('Shop'); }

  create(data: { notices?: [string, string][] } = {}) {
    this.backdrop = new Backdrop(this);
    this.root = this.add.container(0, 0);
    setupView(this, (ox, oy, vw, vh) => { this.root.setPosition(ox, oy); this.backdrop.resize(vw, vh); });
    const r = this.root;
    r.add(button(this, 56, 56, 76, 68, '', () => this.scene.start('Title'), { color: C.card, icon: 'k-return', iconOnly: true, sound: 'back' }).setName('back'));
    r.add(text(this, DW / 2, 56, t('shop.title'), 52, C.text, { maxW: 360 }));
    this.pill = coinPill(this, 600, 56, profile.coins);
    r.add(this.pill);
    r.add(text(this, DW / 2, 128, t('shop.sub'), 19, C.dim, { font: BODY, bold: true, maxW: 640 }));
    this.grid = this.add.container(0, 0);
    r.add(this.grid);
    this.drawGrid();
    if (iap.available()) this.drawIap();
    // 스킨을 바꾸면 테마를 다시 그리려고 씬을 다시 여는데, 그 뒤에 알림을 띄운다
    (data.notices ?? []).forEach(([a, b], i) => this.time.delayedCall(i * 2500, () => toast(this, a, b, 'k-star')));
  }

  private drawGrid() {
    this.grid.removeAll(true);
    // 값 순서로 세 칸씩 놓고, 하나 남으면 마지막 스킨(가장 비싼 퐁크)은 가로로 넓은 특별 카드
    const list = SKINS.filter((skin) => !skin.hidden).sort((a, b) => a.price - b.price);
    list.forEach((skin, i) => {
      const last = i === list.length - 1 && i % 3 === 0;
      const x = last ? DW / 2 : DW / 2 + ((i % 3) - 1) * 227, y = 264 + Math.floor(i / 3) * 228;
      this.grid.add(this.skinCard(skin, x, y, last));
    });
  }

  private skinCard(skin: Skin, x: number, y: number, wide = false) {
    ensureSkin(this, skin.id);
    const owned = ownsSkin(skin.id), equipped = profile.skin === skin.id;
    const c = this.add.container(x, y);
    const th = skin.theme;
    // 카드 바탕 = 그 스킨의 배경색, 블록 뒤 = 그 스킨의 보드 색
    // 넓은 카드: 왼쪽에 블록, 오른쪽에 이름·설명·버튼
    const W = wide ? 666 : 212, px = wide ? -170 : 0;
    const g = inkBox(this.add.graphics(), -W / 2, -110, W, 216, th.paper, { r: 12, line: equipped ? 7 : 4 });
    if (wide) g.fillStyle(th.plate).fillRoundedRect(px - 145, -97, 290, 190, 10).fillStyle(th.cellA).fillRoundedRect(px - 139, -91, 278, 178, 6);
    else g.fillStyle(th.plate).fillRoundedRect(-94, -98, 188, 96, 10).fillStyle(th.cellA).fillRoundedRect(-89, -93, 178, 86, 6);
    c.add(g);
    // 블록 두 줄을 보드 색 판(-98 ~ -2) 안 가운데에 둔다
    const s = wide ? 56 : 38, k = s / CELL_IN_TEX, midY = wide ? -2 : -50;
    const cells: [number, number, number, boolean, boolean][] = [[-1.5, 0, 0, false, false], [-0.5, 0, 3, false, true], [0.5, 0, 4, false, false], [1.5, 0, 5, false, false], [-0.5, -1, 6, false, false], [0.5, -1, 0, true, false]];
    for (const [cx, cy, col, gold, mag] of cells) {
      const by = midY + (cy + 0.5) * s;
      c.add(this.add.image(px + cx * s, by, blockKey(skin.id, col, gold)).setScale(k));
      if (mag) c.add(this.add.image(px + cx * s, by, 'needle').setScale(k).setRotation(0.8));
    }
    const tx = wide ? 160 : 0;
    // 좁은 카드에서는 '내 언어로 부르는 노래'를 이름 아래 작게 (스킨이 3의 배수면 퐁크도 좁은 카드가 된다)
    const song = skin.langMusic && !wide;
    c.add(text(this, tx, wide ? -62 : song ? 12 : 22, t(`skin.${skin.id}` as Key), wide ? 40 : song ? 22 : 24, th.text, { maxW: wide ? 280 : 192 }));
    if (skin.langMusic) c.add(text(this, tx, wide ? -18 : 36, t('shop.langSong'), wide ? 20 : 14, th.dim, { font: BODY, bold: true, maxW: wide ? 280 : 196 }));
    const label = equipped ? t('shop.inUse') : owned ? t('shop.use') : skin.price.toLocaleString('en-US');
    const btn = button(this, tx, wide ? 48 : song ? 74 : 70, wide ? 220 : 184, wide ? 50 : 48, label, () => this.onSkin(skin), {
      color: equipped ? C.card : owned ? C.green : C.red, size: 22,
      icon: !owned ? 'gi-two-coins' : undefined, sound: null,
    });
    btn.setName(`skin-${skin.id}`);
    if (equipped) btn.setEnabled(false);
    c.add(btn);
    return c;
  }

  private onSkin(skin: Skin) {
    const notices: [string, string][] = [];
    if (ownsSkin(skin.id)) {
      profile.skin = skin.id;
      audio.ui('toggle');
    } else {
      if (profile.coins < skin.price) { audio.ui('error'); toast(this, t('toast.noCoins'), t('toast.noCoinsSub', { n: (skin.price - profile.coins).toLocaleString('en-US') }), 'gi-two-coins'); return; }
      addCoins(-skin.price);
      profile.skins.push(skin.id);
      profile.skin = skin.id;
      audio.ui('buy');
      audio.sample('coin', 0.7);
      notices.push([t('toast.skin', { name: t(`skin.${skin.id}` as Key) }), t('toast.skinSub')]);
      for (const a of checkAchievements(ctxFrom(MagnetGame.emptyStats(), 0))) notices.push([achName(a), t('toast.achievement', { n: a.reward })]);
    }
    save();
    // 테마가 바뀌었으니 화면을 새 색으로 다시 그린다
    applyTheme(skin.id);
    audio.music(audio.musicKind()); // 지금 듣던 곡 자리(타이틀/게임)에 새 스킨 곡을 튼다
    this.scene.restart({ notices });
  }

  private drawIap() {
    const y = 1172;
    this.root.add(text(this, DW / 2, y - 66, t('shop.buy'), 24, C.dim));
    let busyNoAds = false, busyCoins = false;
    const noAdsLabel = () => (profile.removeAds ? t('shop.adsRemoved') : t('shop.removeAds', { price: iap.price('removeAds') }));
    const coinsLabel = () => t('shop.coins', { price: iap.price('coins1000') });
    const noAds = button(this, DW / 2 - 165, y, 300, 80, noAdsLabel(), async () => {
      if (profile.removeAds || busyNoAds) return;
      busyNoAds = true;
      noAds.setLabel(t('shop.processing')).setEnabled(false);
      const res = await iap.buy('removeAds');
      busyNoAds = false;
      if (!noAds.scene) return;
      if (res === 'error') toast(this, t('toast.purchaseFail'), t('toast.purchaseFailSub'), 'k-cross');
      noAds.setLabel(noAdsLabel()).setEnabled(!profile.removeAds);
    }, { color: C.strong, size: 22 });
    if (profile.removeAds) noAds.setEnabled(false);
    const coins = button(this, DW / 2 + 165, y, 300, 80, coinsLabel(), async () => {
      if (busyCoins) return;
      busyCoins = true;
      coins.setLabel(t('shop.processing')).setEnabled(false);
      const res = await iap.buy('coins1000');
      busyCoins = false;
      if (!coins.scene) return;
      if (res === 'error') toast(this, t('toast.purchaseFail'), t('toast.purchaseFailSub'), 'k-cross');
      coins.setLabel(coinsLabel()).setEnabled(true);
    }, { color: C.yellow, size: 22, icon: 'gi-two-coins' });
    this.root.add([noAds, coins]);
    const off = iap.onChange((purchased) => {
      if (!noAds.scene) return;
      if (!busyNoAds) noAds.setLabel(noAdsLabel()).setEnabled(!profile.removeAds);
      if (!busyCoins) coins.setLabel(coinsLabel());
      if (purchased) {
        this.pill.set(profile.coins);
        audio.sample('jingle_reward', 0.8);
      }
    });
    this.events.once('shutdown', off);
    void iap.init();
  }

  update(_t: number, dt: number) { this.backdrop.update(dt); }
}
