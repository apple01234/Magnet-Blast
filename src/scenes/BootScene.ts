// 에셋 로딩, 텍스처 굽기
import Phaser from 'phaser';
import { SAMPLE_KEYS, bgmKey } from '../audio';
import { makeBaseTextures, ensureSkin } from '../textures';
import { profile, loadSavedRun } from '../save';
import { SKINS } from '../skins';
import { applyTheme } from '../ui';
import { setLang } from '../i18n';
import { ads, iap, webTutorialRequested } from '../monetization';
import { flushPending } from '../ranking';

const FX = ['spark_04', 'star_06', 'circle_05', 'light_02', 'flare_01', 'smoke_04', 'magic_02', 'trace_01'];
const KENNEY_TILES: [string, string][] = [
  ['kn-tile-red', 'element_red_square_glossy'],
  ['kn-tile-yellow', 'element_yellow_square_glossy'],
  ['kn-tile-green', 'element_green_square_glossy'],
  ['kn-tile-blue', 'element_blue_square_glossy'],
  ['kn-tile-purple', 'element_purple_square'],
  ['kn-tile-grey', 'element_grey_square_glossy'],
];
const KENNEY_UI: [string, string][] = [
  ['kn-btn-red', 'red_button00'],
  ['kn-btn-red-dn', 'red_button01'],
  ['kn-btn-blue', 'blue_button00'],
  ['kn-btn-blue-dn', 'blue_button01'],
  ['kn-btn-yellow', 'yellow_button00'],
  ['kn-btn-yellow-dn', 'yellow_button01'],
  ['kn-btn-green', 'green_button00'],
  ['kn-btn-green-dn', 'green_button01'],
  ['kn-btn-grey', 'grey_button00'],
  ['kn-btn-grey-dn', 'grey_button01'],
  ['kn-panel-grey', 'grey_panel'],
  ['kn-panel-blue', 'blue_panel'],
];
const K_ICONS = ['gear', 'pause', 'home', 'musicOn', 'musicOff', 'audioOn', 'audioOff', 'star', 'locked', 'checkmark', 'trophy', 'shoppingCart', 'question', 'video', 'return', 'information', 'cross', 'medal1', 'right', 'left'];
const GI_ICONS = ['unlit-bomb', 'cross-mark', 'flat-hammer', 'paint-bucket', 'card-joker', 'falling-boulder', 'cycle', 'clockwise-rotation', 'magnet', 'trophy', 'two-coins', 'calendar', 'stopwatch', 'locked-chest', 'crystal-growth', 'fire', 'checklist', 'tornado', 'vortex', 'laser-blast', 'magnet-blast', 'tesla-coil', 'fission', 'teleport',
  'backpack', 'backward-time', 'calendar-half-year', 'crossed-chains', 'crown', 'evil-minion', 'frozen-orb', 'histogram', 'ice-cube', 'light-bulb', 'lotus', 'sands-of-time', 'splash', 'stairs-goal', 'stone-pile', 'target-arrows', 'thunder-struck', 'time-bomb', 'two-shadows'];

export class BootScene extends Phaser.Scene {
  constructor() { super('Boot'); }

  preload() {
    applyTheme(profile.skin);
    setLang(profile.settings.lang);
    const progress = document.querySelector<HTMLProgressElement>('#boot-progress');
    if (progress) this.load.on('progress', (value: number) => { progress.value = value; });
    const base = 'assets/';
    for (const k of FX) this.load.image(k, `${base}fx/${k}.png`);
    for (const [key, file] of KENNEY_TILES) this.load.image(key, `${base}kenney/${file}.png`);
    for (const [key, file] of KENNEY_UI) this.load.image(key, `${base}kenney/${file}.png`);
    for (const k of K_ICONS) this.load.image(`k-${k}`, `${base}icons/k-${k}.png`);
    for (const k of GI_ICONS) this.load.svg(`gi-${k}`, `${base}icons/gi-${k}.svg`, { width: 128, height: 128 });
    for (const k of SAMPLE_KEYS) this.load.audio(k, `${base}audio/${k}.mp3`);
    for (const { audioSprite } of SKINS) {
      if (audioSprite) this.load.audioSprite(audioSprite, `${base}audio/${audioSprite}.json`, [`${base}audio/${audioSprite}.mp3`]);
    }
    // 배경음악은 지금 스킨 것만 먼저 받는다. 다른 스킨 곡은 스킨을 바꿀 때 받는다
    for (const k of new Set([bgmKey(profile.skin, 'title'), bgmKey(profile.skin, 'game')])) this.load.audio(k, `${base}audio/${k}.mp3`);
  }

  create() {
    makeBaseTextures(this);
    ensureSkin(this, profile.skin);
    document.getElementById('boot')?.remove();
    if (webTutorialRequested()) { this.scene.start('Game', { mode: 'tutorial', fullTutorial: true }); return; }
    // 앱·탭이 중간에 강제 종료됐으면 저장해 둔 진행 중인 판으로 바로 이어서 시작한다
    const saved = loadSavedRun();
    if (saved) {
      flushPending();
      if (profile.tutorialDone) ads.init();
      iap.init().catch(() => {});
      this.scene.start('Game', { mode: saved.mode, stage: saved.stageId, resume: saved });
      return;
    }
    // 바로 인게임 시작 (기본값 ON): 첫 실행은 튜토리얼, 이후엔 곧바로 일반 8x8 판으로 진입
    if (profile.settings.directStart) {
      flushPending();
      if (profile.tutorialDone) ads.init();
      iap.init().catch(() => {});
      this.scene.start('Game', { mode: profile.tutorialDone ? 'normal' : 'tutorial' });
      return;
    }
    this.scene.start('Title');
  }
}
