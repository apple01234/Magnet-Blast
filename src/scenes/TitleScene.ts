// 타이틀: 로고, 플레이 / 데일리 챌린지 / 상점 / 업적 / 설정
import Phaser from 'phaser';
import { profile, dailyToday } from '../save';
import { audio } from '../audio';
import { ads, iap } from '../monetization';
import { ensureSkin, blockKey, CELL_IN_TEX } from '../textures';
import { Backdrop } from '../backdrop';
import { openSettings } from '../settings';
import { ACHIEVEMENTS } from '../achievements';
import { DAILY_PIECES } from '../data';
import { DW, C, BODY, text, button, coinPill, reduced, fmt, setupView } from '../ui';

export class TitleScene extends Phaser.Scene {
  private backdrop!: Backdrop;
  private deco: { img: Phaser.GameObjects.Container; vy: number; vr: number }[] = [];
  private vh = 1280;

  constructor() { super('Title'); }

  create() {
    ensureSkin(this, profile.skin);
    this.backdrop = new Backdrop(this);
    this.deco = [];
    const decoLayer = this.add.container(0, 0);
    const root = this.add.container(0, 0);
    setupView(this, (ox, oy, vw, vh) => { root.setPosition(ox, oy); this.backdrop.resize(vw, vh); this.vh = vh; decoLayer.setPosition(ox, 0); });

    // 천천히 떨어지는 블록·자석 장식
    for (let i = 0; i < 12; i++) {
      const c = this.add.container(Math.random() * DW, Math.random() * this.vh);
      c.add(this.add.image(0, 0, blockKey(profile.skin, i % 8, i === 5)).setScale(56 / CELL_IN_TEX));
      if (i % 3 === 0) c.add(this.add.image(0, 0, 'needle').setScale(56 / CELL_IN_TEX).setRotation(Math.random() * 6));
      c.setAlpha(0.35).setRotation(Math.random() * 6);
      decoLayer.add(c);
      this.deco.push({ img: c, vy: 20 + Math.random() * 40, vr: (Math.random() - 0.5) * 0.6 });
    }

    // 로고
    const logo = this.add.image(DW / 2, 230, 'gi-magnet-blast').setDisplaySize(170, 170).setTint(0xef5a68);
    root.add(logo);
    if (!reduced()) this.tweens.add({ targets: logo, angle: { from: -6, to: 6 }, duration: 1600, yoyo: true, repeat: -1, ease: 'Sine.InOut' });
    const words = ['마그넷', '블라스트'];
    words.forEach((w, row) => {
      const letters = [...w];
      letters.forEach((ch, i) => {
        const t = text(this, DW / 2 + (i - (letters.length - 1) / 2) * 92, 390 + row * 104, ch, 96, row ? '#ffc83d' : '#ffffff', { stroke: '#0a081e', strokeW: 10, shadow: true });
        root.add(t);
        if (!reduced()) {
          t.setScale(0).setAngle(-30);
          this.tweens.add({ targets: t, scale: 1, angle: 0, delay: 100 + (row * 3 + i) * 70, duration: 500, ease: 'Back.Out' });
          this.tweens.add({ targets: t, y: t.y - 8, delay: 700 + i * 120, duration: 900, yoyo: true, repeat: -1, ease: 'Sine.InOut' });
        }
      });
    });
    root.add(text(this, DW / 2, 590, '자석이 돌고, 붙고, 터진다', 24, C.dim, { font: BODY, bold: true }));

    // 상단: 코인 · 최고 기록
    root.add(coinPill(this, 120, 56, profile.coins));
    root.add(text(this, 684, 40, 'BEST', 16, C.dim, { origin: [1, 0.5] }));
    root.add(text(this, 684, 70, fmt(profile.best), 32, '#ffc83d', { origin: [1, 0.5] }));

    // 메뉴
    const play = button(this, DW / 2, 720, 440, 104, profile.tutorialDone ? '플레이' : '플레이 (튜토리얼)', () => this.startGame(profile.tutorialDone ? 'normal' : 'tutorial'), { size: 44 });
    play.setName('play');
    root.add(play);
    if (!reduced()) this.tweens.add({ targets: play, scale: 1.04, duration: 700, yoyo: true, repeat: -1, ease: 'Sine.InOut' });
    const d = dailyToday();
    const daily = button(this, DW / 2, 850, 440, 88, '데일리 챌린지', () => this.startGame('daily'), { color: C.chip, textColor: '#ffffff', icon: 'gi-calendar', size: 32 });
    daily.setName('daily');
    root.add(daily);
    root.add(text(this, DW / 2, 916, d.plays ? `오늘 최고 ${fmt(d.best)} · ${d.rewarded ? '보상 받음' : '완료 보상 대기'}` : `블록 ${DAILY_PIECES}개 · 매일 같은 판 · 첫 완료 보상`, 19, C.dim, { font: BODY, bold: true }));
    const shop = button(this, DW / 2 - 115, 1010, 210, 84, '상점', () => this.scene.start('Shop'), { color: C.purple, textColor: '#ffffff', icon: 'k-shoppingCart', size: 28 });
    shop.setName('shop');
    const done = Object.keys(profile.achievements).length;
    const ach = button(this, DW / 2 + 115, 1010, 210, 84, `업적 ${done}/${ACHIEVEMENTS.length}`, () => this.scene.start('Achievements'), { color: C.line, textColor: '#ffffff', icon: 'k-trophy', size: 24 });
    ach.setName('achievements');
    root.add([shop, ach]);
    root.add(button(this, 656, 1200, 80, 72, '', () => openSettings(this, { onTutorial: () => this.startGame('tutorial') }), { color: C.line, textColor: '#ffffff', icon: 'k-gear', iconOnly: true }));
    root.add(text(this, 40, 1200, 'v3.0 · Phaser 3', 16, '#5d6390', { origin: [0, 0.5], font: BODY }));

    audio.music('bgm_title');
    ads.init();
    iap.init().catch(() => {});
  }

  private startGame(mode: 'normal' | 'daily' | 'tutorial') {
    this.scene.start('Game', { mode });
  }

  update(_t: number, dt: number) {
    this.backdrop.update(dt);
    if (reduced()) return;
    for (const d of this.deco) {
      d.img.y += d.vy * dt / 1000;
      d.img.rotation += d.vr * dt / 1000;
      if (d.img.y > this.vh + 60) { d.img.y = -60; d.img.x = Math.random() * DW; }
    }
  }
}
