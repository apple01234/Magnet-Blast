// 에셋 로딩, 텍스처 굽기
import Phaser from 'phaser';
import { SAMPLE_KEYS, bgmKey } from '../audio';
import { makeBaseTextures, ensureSkin } from '../textures';
import { profile } from '../save';
import { ZOOM, DW, C, applyTheme } from '../ui';
import { setLang } from '../i18n';
import { webTutorialRequested } from '../monetization';

const FX = ['spark_04', 'star_06', 'circle_05', 'light_02', 'flare_01', 'smoke_04', 'magic_02', 'trace_01'];
const K_ICONS = ['gear', 'pause', 'home', 'musicOn', 'musicOff', 'audioOn', 'audioOff', 'star', 'locked', 'checkmark', 'trophy', 'shoppingCart', 'question', 'video', 'return', 'information', 'cross', 'medal1', 'right', 'left'];
const GI_ICONS = ['unlit-bomb', 'cross-mark', 'flat-hammer', 'paint-bucket', 'card-joker', 'falling-boulder', 'cycle', 'clockwise-rotation', 'magnet', 'trophy', 'two-coins', 'calendar', 'stopwatch', 'locked-chest', 'crystal-growth', 'fire', 'checklist', 'tornado', 'vortex', 'laser-blast',
  'backpack', 'backward-time', 'calendar-half-year', 'crossed-chains', 'crown', 'evil-minion', 'frozen-orb', 'histogram', 'ice-cube', 'light-bulb', 'lotus', 'sands-of-time', 'splash', 'stairs-goal', 'stone-pile', 'target-arrows', 'thunder-struck', 'time-bomb', 'two-shadows'];

export class BootScene extends Phaser.Scene {
  constructor() { super('Boot'); }

  preload() {
    applyTheme(profile.skin);
    setLang(profile.settings.lang);
    this.cameras.main.setZoom(ZOOM).setOrigin(0, 0);
    const vw = this.scale.width / ZOOM, vh = this.scale.height / ZOOM;
    const bar = this.add.graphics();
    const w = Math.min(DW, vw) * 0.6, x = (vw - w) / 2, y = vh / 2;
    this.load.on('progress', (p: number) => {
      bar.clear();
      bar.fillStyle(C.paper2).fillRoundedRect(x, y - 8, w, 16, 8);
      bar.fillStyle(C.red).fillRoundedRect(x, y - 8, Math.max(16, w * p), 16, 8);
      bar.lineStyle(3, C.ink).strokeRoundedRect(x, y - 8, w, 16, 8);
    });
    const base = 'assets/';
    for (const k of FX) this.load.image(k, `${base}fx/${k}.png`);
    for (const k of K_ICONS) this.load.image(`k-${k}`, `${base}icons/k-${k}.png`);
    for (const k of GI_ICONS) this.load.svg(`gi-${k}`, `${base}icons/gi-${k}.svg`, { width: 128, height: 128 });
    for (const k of SAMPLE_KEYS) this.load.audio(k, `${base}audio/${k}.mp3`);
    // 배경음악은 지금 스킨 것만 먼저 받는다. 다른 스킨 곡은 스킨을 바꿀 때 받는다
    for (const k of new Set([bgmKey(profile.skin, 'title'), bgmKey(profile.skin, 'game')])) this.load.audio(k, `${base}audio/${k}.mp3`);
  }

  create() {
    makeBaseTextures(this);
    ensureSkin(this, profile.skin);
    document.getElementById('boot')?.remove();
    if (webTutorialRequested()) this.scene.start('Game', { mode: 'tutorial', fullTutorial: true });
    else this.scene.start('Title');
  }
}
