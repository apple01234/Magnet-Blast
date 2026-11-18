// 상점: 코인으로 블록 스킨 구매·장착 + (앱에서만) 인앱 결제
import Phaser from 'phaser';
import { profile, save, addCoins } from '../save';
import { audio } from '../audio';
import { iap } from '../monetization';
import { IAP_PRODUCTS } from '../config';
import { SKINS, type Skin } from '../skins';
import { ensureSkin, blockKey, CELL_IN_TEX } from '../textures';
import { checkAchievements, ctxFrom } from '../achievements';
import { MagnetGame } from '../logic';
import { Backdrop } from '../backdrop';
import { DW, C, BODY, text, button, coinPill, roundRect, toast, setupView } from '../ui';

export class ShopScene extends Phaser.Scene {
  private backdrop!: Backdrop;
  private root!: Phaser.GameObjects.Container;
  private pill!: ReturnType<typeof coinPill>;
  private grid!: Phaser.GameObjects.Container;

  constructor() { super('Shop'); }

  create() {
    this.backdrop = new Backdrop(this);
    this.root = this.add.container(0, 0);
    setupView(this, (ox, oy, vw, vh) => { this.root.setPosition(ox, oy); this.backdrop.resize(vw, vh); });
    const r = this.root;
    r.add(button(this, 56, 56, 76, 68, '', () => this.scene.start('Title'), { color: C.line, textColor: '#ffffff', icon: 'k-return', iconOnly: true, sound: 'back' }).setName('back'));
    r.add(text(this, DW / 2, 56, '상점', 52, '#ffffff', { shadow: true }));
    this.pill = coinPill(this, 600, 56, profile.coins);
    r.add(this.pill);
    r.add(text(this, DW / 2, 128, '블록 스킨은 보기만 바뀌어요. 규칙과 점수는 그대로!', 19, C.dim, { font: BODY, bold: true }));
    this.grid = this.add.container(0, 0);
    r.add(this.grid);
    this.drawGrid();
    if (iap.available()) this.drawIap();
  }

  private drawGrid() {
    this.grid.removeAll(true);
    SKINS.forEach((skin, i) => {
      const x = DW / 2 + (i % 2 ? 165 : -165), y = 290 + Math.floor(i / 2) * 250;
      this.grid.add(this.skinCard(skin, x, y));
    });
  }

  private skinCard(skin: Skin, x: number, y: number) {
    ensureSkin(this, skin.id);
    const owned = profile.skins.includes(skin.id), equipped = profile.skin === skin.id;
    const c = this.add.container(x, y);
    const g = this.add.graphics();
    roundRect(g, -150, -110, 300, 228, 20, 0x000000, 0.35);
    roundRect(g, -150, -116, 300, 228, 20, C.panel);
    g.lineStyle(3, equipped ? C.gold : C.line).strokeRoundedRect(-150, -116, 300, 228, 20);
    c.add(g);
    // 미리보기: 색 4개 + 자석 1개 + 황금
    const s = 50, k = s / CELL_IN_TEX;
    const cells: [number, number, number, boolean, boolean][] = [[-1.5, 0, 0, false, false], [-0.5, 0, 3, false, true], [0.5, 0, 4, false, false], [1.5, 0, 5, false, false], [-0.5, -1, 6, false, false], [0.5, -1, 0, true, false]];
    for (const [cx, cy, col, gold, mag] of cells) {
      const img = this.add.image(cx * s, -30 + cy * s, blockKey(skin.id, col, gold)).setScale(k);
      c.add(img);
      if (mag) c.add(this.add.image(cx * s, -30 + cy * s, 'needle').setScale(k).setRotation(0.8));
    }
    c.add(text(this, 0, 32, skin.name, 28, '#ffffff'));
    const label = equipped ? '사용 중' : owned ? '장착' : `${skin.price.toLocaleString()} 코인`;
    const btn = button(this, 0, 82, 220, 52, label, () => this.onSkin(skin), {
      color: equipped ? C.line : owned ? C.green : C.gold, textColor: equipped || owned ? '#ffffff' : '#1a1300', size: 22,
      icon: !owned ? 'gi-two-coins' : undefined, sound: null,
    });
    btn.setName(`skin-${skin.id}`);
    if (equipped) btn.setEnabled(false);
    c.add(btn);
    return c;
  }

  private onSkin(skin: Skin) {
    if (profile.skins.includes(skin.id)) {
      profile.skin = skin.id;
      audio.ui('toggle');
    } else {
      if (profile.coins < skin.price) { audio.ui('error'); toast(this, '코인이 부족해요', `${(skin.price - profile.coins).toLocaleString()} 코인 더 필요`, 'gi-two-coins'); return; }
      addCoins(-skin.price);
      profile.skins.push(skin.id);
      profile.skin = skin.id;
      audio.ui('buy');
      audio.sample('coin', 0.7);
      toast(this, `${skin.name} 스킨 획득!`, '바로 장착했어요', 'k-star');
      for (const a of checkAchievements(ctxFrom(MagnetGame.emptyStats(), 0))) toast(this, `업적 달성: ${a.name}`, `+${a.reward} 코인`);
    }
    save();
    this.pill.set(profile.coins);
    this.drawGrid();
  }

  private drawIap() {
    const y = 1080;
    this.root.add(text(this, DW / 2, y - 60, '스토어', 26, C.dim));
    const noAds = button(this, DW / 2 - 165, y, 300, 80, profile.removeAds ? '광고 제거됨' : `광고 제거 ${iap.price('removeAds')}`, async () => {
      if (profile.removeAds) return;
      if (await iap.buy('removeAds')) noAds.setLabel('결제 처리 중…');
    }, { color: C.purple, textColor: '#ffffff', size: 22 });
    if (profile.removeAds) noAds.setEnabled(false);
    const coins = button(this, DW / 2 + 165, y, 300, 80, `${IAP_PRODUCTS.coins1000.label} ${iap.price('coins1000')}`, () => { iap.buy('coins1000'); }, { color: C.gold, size: 22, icon: 'gi-two-coins' });
    this.root.add([noAds, coins]);
    const off = iap.onChange(() => {
      this.pill.set(profile.coins);
      if (profile.removeAds) noAds.setLabel('광고 제거됨').setEnabled(false);
      audio.sample('jingle_reward', 0.8);
    });
    this.events.once('shutdown', off);
  }

  update(_t: number, dt: number) { this.backdrop.update(dt); }
}
