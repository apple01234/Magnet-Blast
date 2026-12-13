// 타이틀
import Phaser from 'phaser';
import { profile, dailyToday, isMenuTourActive } from '../save';
import { audio } from '../audio';
import { ads, iap, closeWebTutorial, openWebTutorial } from '../monetization';
import { ensureCellAtlas, ensureSkin, CELL_IN_TEX } from '../textures';
import { Backdrop } from '../backdrop';
import { openSettings, openLanguage, shouldAskRate, openRatePrompt } from '../settings';
import { auth } from '../auth';
import { openHelp } from '../help';
import { APP_VERSION } from '../config';
import { ACHIEVEMENTS } from '../achievements';
import { DW, C, BODY, text, button, coinPill, reduced, fmt, setupView, inkBox, inkOn, modal, applyTheme, toast } from '../ui';
import { GOLD_HEX } from '../logic';
import { totalStars } from './StageScene';
import { t, setLang, type Key } from '../i18n';
import { flushPending } from '../ranking';
import { missionsDone } from '../missions';
import { thisWeek, WEEKLY_REWARD } from '../weekly';
import { loginPending, openLogin } from '../login';
import { drawMenuGuide, finishMenuTour, menuTourStop, startMenuTour, tapCue, visitMenuStop, type MenuTourStop, type MenuTourTarget } from '../menuTour';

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

  create(data: { menuTour?: boolean; checkRate?: boolean; toast?: string } = {}) {
    this.sys.settings.data = {};
    if (data.menuTour) startMenuTour();
    closeWebTutorial();
    const cells = ensureCellAtlas(this, profile.skin);
    this.backdrop = new Backdrop(this);
    this.deco = [];
    const decoLayer = this.add.container(0, 0);
    const root = this.add.container(0, 0);
    const targets: Partial<Record<MenuTourStop, MenuTourTarget>> = {};
    let guide: Phaser.GameObjects.Container | undefined;
    const refreshGuide = () => {
      guide?.destroy();
      guide = undefined;
      const stop = menuTourStop();
      const target = stop && targets[stop];
      if (target) guide = drawMenuGuide(this, root, target, () => {
        finishMenuTour();
        refreshGuide();
        ads.init();
      });
    };
    const showLanguage = () => {
      guide?.setVisible(false);
      openLanguage(this, redraw);
    };

    const redraw = (toastMsg?: string) => this.scene.restart(toastMsg ? { toast: toastMsg } : {});
    const coins = coinPill(this, 110, 0, profile.coins).setName('titleCoins');
    const language = button(this, 565, 0, 84, 80, '', showLanguage, { color: C.blue, icon: 'globe', iconOnly: true }).setName('langOpen');
    const settings = button(this, 657, 0, 84, 80, '', () => {
      visitMenuStop('settings');
      guide?.setVisible(false);
      openSettings(this, { onTutorial: () => this.startGame('tutorial', true), onLanguage: redraw, onClose: refreshGuide });
    }, { color: C.blue, icon: 'k-gear', iconOnly: true }).setName('settings');
    targets.settings = { button: settings, label: t('set.title'), icon: 'k-gear' };
    const help = button(this, 473, 0, 84, 80, '', () => {
      guide?.setVisible(false);
      openHelp(this, { onTutorial: () => this.startGame('tutorial', true), onClose: refreshGuide });
    }, { color: C.blue, icon: 'k-question', iconOnly: true }).setName('helpOpen');
    const dailyGift = button(this, 381, 0, 84, 80, '', () => {
      guide?.setVisible(false);
      openLogin(this, redraw);
    }, { color: loginPending() ? C.yellow : C.card, icon: 'gi-calendar', iconOnly: true }).setName('loginOpen');
    if (loginPending()) {
      const dot = this.add.circle(26, -24, 9, C.red).setStrokeStyle(3, C.card);
      dailyGift.add(dot);
    }
    root.add([coins, dailyGift, help, language, settings]);
    setupView(this, (ox, oy, vw, vh) => {
      root.setPosition(ox, oy);
      this.backdrop.resize(vw, vh);
      this.vh = vh;
      decoLayer.setPosition(ox, 0);
      // The canvas already excludes the system bars. The header follows its top edge.
      const headerY = 58 - oy;
      coins.setY(headerY);
      dailyGift.setY(headerY);
      help.setY(headerY);
      language.setY(headerY);
      settings.setY(headerY);
      if (guide?.visible && menuTourStop() === 'settings') refreshGuide();
    });

    // 천천히 떨어지는 블록들
    for (let i = 0; i < 9; i++) {
      const c = this.add.container(Math.random() * DW, Math.random() * this.vh);
      c.add(this.add.image(0, 0, cells, String(i % 8)).setScale(60 / CELL_IN_TEX));
      if (i % 3 === 0) c.add(this.add.image(0, 0, cells, 'needle').setScale(60 / CELL_IN_TEX).setRotation(Math.random() * 6));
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

    if (profile.best) root.add(text(this, DW / 2, 604, `${t('common.best')}  ${fmt(profile.best)}`, 24, C.dim));

    const play = button(this, DW / 2, 700, 560, 116, profile.tutorialDone ? t('title.start') : t('title.startFirst'), () => {
      if (isMenuTourActive()) { finishMenuTour(); ads.init(); }
      this.startGame(profile.tutorialDone ? 'normal' : 'tutorial');
    }, { color: C.red, size: 52 });
    play.setName('play');
    targets.play = { button: play, label: t('title.start'), icon: 'gi-stairs-goal' };
    root.add(play);
    // 스테이지: 모은 별 딱지를 모서리에 붙인다
    const stage = button(this, DW / 2 - 143, 836, 270, 92, t('title.stage'), () => {
      visitMenuStop('stage');
      this.scene.start('Stage');
    }, { color: C.yellow, icon: 'gi-stairs-goal', size: 28 });
    stage.setName('stage');
    targets.stage = { button: stage, label: t('title.stage'), icon: 'gi-stairs-goal' };
    const sb = this.add.container(104, -46).setAngle(8);
    sb.add(inkBox(this.add.graphics(), -46, -18, 92, 36, C.card, { r: 18, shadow: 3, line: 3 }));
    sb.add(this.add.image(-24, 0, 'k-star').setDisplaySize(24, 24).setTint(GOLD_HEX));
    sb.add(text(this, 12, 0, String(totalStars()), 20, inkOn(C.card), { maxW: 50 }));
    stage.add(sb);
    // 모드: 일일·타임어택·주간·무한은 창 하나에 모았다
    const modes = button(this, DW / 2 + 143, 836, 270, 92, t('title.modes'), () => {
      const guided = menuTourStop() === 'modes';
      visitMenuStop('modes');
      guide?.setVisible(false);
      this.openModes(refreshGuide, guided);
    }, { color: C.blue, icon: 'gi-target-arrows', size: 28 });
    modes.setName('modes');
    targets.modes = { button: modes, label: t('title.modes'), icon: 'gi-target-arrows' };
    const wk = thisWeek();
    if (profile.weekly.week < wk.key || !profile.weekly.rewarded) modes.add(this.tag(`+${WEEKLY_REWARD}`, 108, -46));
    root.add([stage, modes]);

    // 아랫줄 아이콘: 상점 · 카드 · 미션 · 순위표 · 업적 (기록은 업적 화면 오른쪽 위에 있다)
    const done = Object.keys(profile.achievements).length;
    const dock: [MenuTourStop, string, number, string, string][] = [
      ['shop', t('title.shop'), C.yellow, 'k-shoppingCart', 'Shop'],
      ['cards', t('title.cards'), C.blue, 'gi-card-joker', 'Cards'],
      ['missions', t('title.missions', { a: missionsDone(), b: 3 }), C.yellow, 'gi-checklist', 'Missions'],
      ['rank', t('title.rank'), C.green, 'k-trophy', 'Rank'],
      ['achievements', t('title.achievements', { a: done, b: ACHIEVEMENTS.length }), C.red, 'gi-crown', 'Achievements'],
    ];
    dock.forEach(([name, label, color, icon, scene], i) => {
      const x = DW / 2 + (i - 2) * 132;
      const target = button(this, x, 1110, 104, 96, '', () => {
        // 카드 메뉴는 연습을 직접 열면 다음 안내로 넘어간다.
        if (name !== 'cards') visitMenuStop(name);
        this.scene.start(scene);
      }, { color, icon, iconOnly: true }).setName(name);
      targets[name] = { button: target, label, icon };
      root.add(target);
      root.add(text(this, x, 1186, label, 18, C.text, { font: BODY, bold: true, maxW: 128 }));
    });
    // 처음 켰을 때 언어 선택 → 직후 게스트/구글 계정 선택 (일반 로그인·회원가입 없음)
    root.add(text(this, 40, 1256, `v${APP_VERSION}`, 16, C.dim, { origin: [0, 0.5], font: BODY }));
    auth.onCloudLoaded(() => {
      if (!this.sys.isActive()) return;
      applyTheme(profile.skin);
      setLang(profile.settings.lang);
      ensureSkin(this, profile.skin);
      audio.updateVolumes();
      audio.music('title');
      redraw();
    });
    this.events.once('shutdown', () => auth.onCloudLoaded(null));
    // 시작 전 강제 팝업(언어·계정·메뉴 투어·자동 출석) 제거: 로컬 언어 자동 적용 + 비차단 자동 로그인 + 필요 시 헤더 버튼으로 접근
    if (data.checkRate && shouldAskRate()) this.time.delayedCall(reduced() ? 0 : 450, () => openRatePrompt(this));
    if (data.toast) toast(this, data.toast, '', 'k-checkmark');

    audio.music('title');
    flushPending();
    if (profile.tutorialDone) ads.init();
    iap.init().catch(() => {});
  }

  // 버튼 모서리 딱지
  private tag(str: string, x: number, y: number) {
    const tag = this.add.container(x, y).setAngle(10);
    tag.add(inkBox(this.add.graphics(), -32, -15, 64, 30, C.yellow, { r: 15, shadow: 2, line: 3 }));
    tag.add(text(this, 0, 0, str, 16, inkOn(C.yellow), { maxW: 56 }));
    return tag;
  }

  // 모드 창: 일일 도전 · 타임어택 · 주간 도전 · 무한 모드. 버튼 밑에 한 줄 설명(최고 기록)
  private openModes(onClose: () => void, guided: boolean) {
    const d = dailyToday(), wk = thisWeek();
    const rows: [string, string, number, string, string, 'daily' | 'time' | 'weekly' | 'zen'][] = [
      ['daily', t('title.daily'), C.blue, 'gi-calendar', d.plays ? t('title.dailyBest', { n: fmt(d.best) }) : t('title.dailySub'), 'daily'],
      ['timeAttack', t('title.time'), C.green, 'gi-stopwatch', profile.timeBest ? t('title.timeBest', { n: fmt(profile.timeBest) }) : t('title.timeSub'), 'time'],
      ['weekly', t('title.weekly'), C.red, 'gi-target-arrows', t(`weekly.r.${wk.rule.id}` as Key), 'weekly'],
      ['zen', t('title.zen'), C.card, 'gi-lotus', t('title.zenSub'), 'zen'],
    ];
    const H = 230 + rows.length * 160, T = -H / 2;
    const m = modal(this, 600, H);
    m.layer.setName('modesSheet');
    m.box.add(text(this, 0, T + 62, t('title.modes'), 46, C.text, { maxW: 520 }));
    rows.forEach(([name, label, color, icon, sub, mode], i) => {
      const y = T + 170 + i * 160;
      const b = button(this, 0, y, 500, 88, label, () => { m.close(); this.startGame(mode); }, { color, icon, size: 30 }).setName(name);
      if (mode === 'weekly' && (profile.weekly.week < wk.key || !profile.weekly.rewarded)) b.add(this.tag(`+${WEEKLY_REWARD}`, 226, -42));
      m.box.add([b, text(this, 0, y + 64, sub, 18, C.dim, { font: BODY, bold: true, maxW: 500 })]);
      if (guided && mode === 'zen') tapCue(this, m.box, b);
    });
    const close = () => { m.close(); onClose(); };
    m.onBack(close);
    m.box.add(button(this, 0, H / 2 - 64, 240, 72, t('common.close'), close, { color: C.card, size: 24, sound: 'back' }).setName('modesClose'));
  }

  private startGame(mode: 'normal' | 'daily' | 'tutorial' | 'time' | 'zen' | 'weekly', fullTutorial = false) {
    if (fullTutorial && openWebTutorial()) return;
    this.scene.start('Game', { mode, fullTutorial });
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
