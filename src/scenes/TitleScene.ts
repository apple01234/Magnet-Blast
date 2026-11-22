// 타이틀
import Phaser from 'phaser';
import { profile, dailyToday } from '../save';
import { audio } from '../audio';
import { ads, iap } from '../monetization';
import { ensureSkin, blockKey, CELL_IN_TEX } from '../textures';
import { Backdrop } from '../backdrop';
import { openSettings, openLanguage } from '../settings';
import { ACHIEVEMENTS } from '../achievements';
import { DW, C, BODY, text, button, coinPill, reduced, fmt, setupView, inkBox, inkOn } from '../ui';
import { GOLD_HEX } from '../logic';
import { totalStars } from './StageScene';
import { t, lang, type Key } from '../i18n';
import { flushPending } from '../ranking';
import { missionsDone } from '../missions';
import { thisWeek, WEEKLY_REWARD } from '../weekly';
import { loginPending, openLogin } from '../login';
import { openStats } from '../stats';

// 말굽자석 로고: 잉크 외곽선, 어긋난 그림자, 빨강(N)/파랑(S) 끝
function drawMagnet(scene: Phaser.Scene, s: number) {
  const g = scene.add.graphics();
  const R = s * 0.36, W = s * 0.24, leg = s * 0.4;
  const body = (d: number, col: number, w: number, extra: number) => {
    g.lineStyle(w, col);
    g.beginPath(); g.arc(d, d, R, Math.PI, 0, false); g.strokePath();
    g.fillStyle(col);
    g.fillRect(d - R - w / 2, d, w, leg + extra);
    g.fillRect(d + R - w / 2, d, w, leg + extra);
  };
  body(9, C.ink, W + 10, 5);
  body(0, C.ink, W + 10, 5);
  body(0, 0xa39a8c, W, 0);
  g.fillStyle(C.red).fillRect(-R - W / 2, leg * 0.48, W, leg * 0.52);
  g.fillStyle(C.blue).fillRect(R - W / 2, leg * 0.48, W, leg * 0.52);
  g.lineStyle(5, C.ink);
  g.lineBetween(-R - W / 2, leg * 0.48, -R + W / 2, leg * 0.48);
  g.lineBetween(R - W / 2, leg * 0.48, R + W / 2, leg * 0.48);
  g.lineStyle(6, C.card, 0.85);
  g.beginPath(); g.arc(0, 0, R, Math.PI * 1.12, Math.PI * 1.42, false); g.strokePath();
  return [g, text(scene, -R, leg * 0.75, 'N', s * 0.16, C.light), text(scene, R, leg * 0.75, 'S', s * 0.16, C.light)];
}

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

    // 천천히 떨어지는 블록들
    for (let i = 0; i < 9; i++) {
      const c = this.add.container(Math.random() * DW, Math.random() * this.vh);
      c.add(this.add.image(0, 0, blockKey(profile.skin, i % 8, false)).setScale(60 / CELL_IN_TEX));
      if (i % 3 === 0) c.add(this.add.image(0, 0, 'needle').setScale(60 / CELL_IN_TEX).setRotation(Math.random() * 6));
      c.setAlpha(0.22).setRotation(Math.random() * 6);
      decoLayer.add(c);
      this.deco.push({ img: c, vy: 18 + Math.random() * 30, vr: (Math.random() - 0.5) * 0.4 });
    }

    // 로고: 말굽자석 + 판화처럼 살짝 어긋나게 찍힌 제목
    const logo = this.add.container(DW / 2, 230, drawMagnet(this, 200));
    root.add(logo);
    if (!reduced()) this.tweens.add({ targets: logo, angle: { from: -4, to: 4 }, duration: 1800, yoyo: true, repeat: -1, ease: 'Sine.InOut' });
    const title = (str: string, y: number, color: string, size: number) => {
      const back = text(this, DW / 2 + 5, y + 4, str, size, C.blueS);
      const front = text(this, DW / 2, y, str, size, color);
      root.add([back, front]);
      if (!reduced()) {
        [back, front].forEach((t) => t.setScale(1.3).setAlpha(0));
        this.tweens.add({ targets: [back, front], scale: 1, alpha: 1, duration: 260, delay: y > 450 ? 160 : 40, ease: 'Back.Out' });
      }
    };
    title(t('title.line1'), 410, C.text, 104);
    title(t('title.line2'), 520, C.redS, 104);

    root.add(coinPill(this, 110, 56, profile.coins));
    root.add(text(this, 684, 38, t('common.best'), 18, C.dim, { origin: [1, 0.5] }));
    root.add(text(this, 684, 70, fmt(profile.best), 32, C.text, { origin: [1, 0.5] }));

    const play = button(this, DW / 2 - 85, 690, 350, 100, profile.tutorialDone ? t('title.start') : t('title.startFirst'), () => this.startGame(profile.tutorialDone ? 'normal' : 'tutorial'), { color: C.red, size: 46 });
    play.setName('play');
    root.add(play);
    // 스테이지 모드: 모은 별 딱지를 모서리에 붙인다
    const stage = button(this, DW / 2 + 180, 690, 160, 100, t('title.stage'), () => this.scene.start('Stage'), { color: C.yellow, size: 26 });
    stage.setName('stage');
    const sb = this.add.container(58, -50).setAngle(8);
    sb.add(inkBox(this.add.graphics(), -46, -18, 92, 36, C.card, { r: 18, shadow: 3, line: 3 }));
    sb.add(this.add.image(-24, 0, 'k-star').setDisplaySize(24, 24).setTint(GOLD_HEX));
    sb.add(text(this, 12, 0, String(totalStars()), 20, inkOn(C.card), { maxW: 50 }));
    stage.add(sb);
    root.add(stage);
    const d = dailyToday(), wk = thisWeek();
    // 세 칸씩 네 줄: 모드 / 무한·상점·카드 / 업적·순위·기록
    const X3 = [DW / 2 - 222, DW / 2, DW / 2 + 222], W3 = 206;
    const daily = button(this, X3[0], 800, W3, 84, t('title.daily'), () => this.startGame('daily'), { color: C.blue, icon: 'gi-calendar', size: 24 }).setName('daily');
    const time = button(this, X3[1], 800, W3, 84, t('title.time'), () => this.startGame('time'), { color: C.green, icon: 'gi-stopwatch', size: 24 }).setName('timeAttack');
    const weekly = button(this, X3[2], 800, W3, 84, t('title.weekly'), () => this.startGame('weekly'), { color: C.red, icon: 'gi-target-arrows', size: 24 }).setName('weekly');
    root.add([daily, time, weekly]);
    const sub = (x: number, s: string) => root.add(text(this, x, 866, s, 16, C.dim, { font: BODY, bold: true, maxW: W3 + 8 }));
    sub(X3[0], d.plays ? t('title.dailyBest', { n: fmt(d.best) }) : t('title.dailySub'));
    sub(X3[1], profile.timeBest ? t('title.timeBest', { n: fmt(profile.timeBest) }) : t('title.timeSub'));
    sub(X3[2], t(`weekly.r.${wk.rule.id}` as Key));
    // 이번 주 규칙 딱지
    if (profile.weekly.week !== wk.key || !profile.weekly.rewarded) {
      const tag = this.add.container(W3 / 2 - 12, -44).setAngle(10);
      tag.add(inkBox(this.add.graphics(), -30, -14, 60, 28, C.yellow, { r: 14, shadow: 2, line: 3 }));
      tag.add(text(this, 0, 0, `+${WEEKLY_REWARD}`, 16, inkOn(C.yellow), { maxW: 54 }));
      weekly.add(tag);
    }
    const done = Object.keys(profile.achievements).length;
    root.add([
      button(this, X3[0], 958, W3, 78, t('title.zen'), () => this.startGame('zen'), { color: C.card, icon: 'gi-lotus', size: 24 }).setName('zen'),
      button(this, X3[1], 958, W3, 78, t('title.shop'), () => this.scene.start('Shop'), { color: C.yellow, icon: 'k-shoppingCart', size: 24 }).setName('shop'),
      button(this, X3[2], 958, W3, 78, t('title.cards'), () => this.scene.start('Cards'), { color: C.blue, icon: 'gi-card-joker', size: 24 }).setName('cards'),
      button(this, X3[0], 1066, W3, 78, t('title.achievements', { a: done, b: ACHIEVEMENTS.length }), () => this.scene.start('Achievements'), { color: C.card, icon: 'k-trophy', size: 21 }).setName('achievements'),
      button(this, X3[1], 1066, W3, 78, t('title.rank'), () => this.scene.start('Rank'), { color: C.green, icon: 'k-trophy', size: 24 }).setName('rank'),
      button(this, X3[2], 1066, W3, 78, t('title.stats'), () => openStats(this), { color: C.card, icon: 'gi-histogram', size: 24 }).setName('stats'),
    ]);
    const redraw = () => this.scene.restart();
    root.add(button(this, 650, 1200, 76, 70, '', () => openSettings(this, { onTutorial: () => this.startGame('tutorial'), onLanguage: redraw }), { color: C.card, icon: 'k-gear', iconOnly: true }).setName('settings'));
    root.add(button(this, 525, 1200, 150, 70, lang().code.toUpperCase(), () => openLanguage(this, redraw), { color: C.card, icon: 'globe', size: 22 }).setName('langOpen'));
    // 처음 켰을 때 한 번 언어를 고르게 한다 (기본은 영어)
    if (!profile.langChosen) openLanguage(this, redraw);
    else if (profile.tutorialDone && loginPending()) this.time.delayedCall(reduced() ? 0 : 350, () => openLogin(this, redraw));
    root.add(button(this, 200, 1200, 300, 70, t('title.missions', { a: missionsDone(), b: 3 }), () => this.scene.start('Missions'), { color: C.yellow, icon: 'gi-checklist', size: 24 }).setName('missions'));
    root.add(text(this, 40, 1256, 'v1.4', 16, C.dim, { origin: [0, 0.5], font: BODY }));

    audio.music('title');
    flushPending();
    ads.init();
    iap.init().catch(() => {});
  }

  private startGame(mode: 'normal' | 'daily' | 'tutorial' | 'time' | 'zen' | 'weekly') {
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
