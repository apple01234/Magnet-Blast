// 설정·크레딧 모달 (타이틀과 일시정지 화면에서 같이 쓴다)
import Phaser from 'phaser';
import { profile, save } from './save';
import { audio } from './audio';
import { iap } from './monetization';
import { modal, text, button, slider, toggle, C, BODY } from './ui';

export function openSettings(scene: Phaser.Scene, opts: { onTutorial?: () => void; onClose?: () => void } = {}) {
  const m = modal(scene, 600, 760, 200);
  const b = m.box;
  b.add(text(scene, 0, -320, '설정', 52, '#ffffff', { shadow: true }));
  const row = (y: number, label: string) => b.add(text(scene, -250, y, label, 26, C.text, { origin: [0, 0.5] }));
  row(-220, '배경음악');
  b.add(slider(scene, -20, -220, 240, profile.settings.bgm, (v) => { profile.settings.bgm = v; audio.updateVolumes(); save(); }));
  row(-140, '효과음');
  b.add(slider(scene, -20, -140, 240, profile.settings.sfx, (v) => { profile.settings.sfx = v; save(); audio.play('pluck', 6); }));
  row(-60, '진동');
  b.add(toggle(scene, 190, -60, profile.settings.vibrate, (v) => { profile.settings.vibrate = v; save(); if (v) audio.buzz(); }));
  row(20, '흔들림·번쩍임 줄이기');
  b.add(toggle(scene, 190, 20, profile.settings.reduceMotion, (v) => { profile.settings.reduceMotion = v; save(); }));
  let y = 110;
  if (opts.onTutorial) {
    b.add(button(scene, 0, y, 420, 68, '튜토리얼 다시 보기', () => { m.close(); opts.onTutorial!(); }, { color: C.chip, textColor: '#ffffff', icon: 'k-question', size: 26 }));
    y += 90;
  }
  if (iap.available()) {
    b.add(button(scene, 0, y, 420, 68, '구매 복원', () => { iap.restore(); }, { color: C.line, textColor: '#ffffff', size: 26 }));
    y += 90;
  }
  b.add(button(scene, 0, y, 420, 68, '크레딧', () => openCredits(scene), { color: C.line, textColor: '#ffffff', icon: 'k-information', size: 26 }));
  b.add(button(scene, 0, 320, 260, 76, '닫기', () => { m.close(); opts.onClose?.(); }, { sound: 'back' }));
  return m;
}

export function openCredits(scene: Phaser.Scene) {
  const m = modal(scene, 640, 900, 300);
  m.box.add(text(scene, 0, -390, '크레딧', 48, '#ffffff', { shadow: true }));
  const lines = [
    '게임 디자인·개발: 마그넷 블라스트 팀',
    '엔진: Phaser 3 (MIT)',
    '',
    '음악 (CC0): Komiku — Chill Out Theme, Get Ready',
    '효과음 (CC0): Kenney — Interface Sounds, Digital SFX, Music Jingles',
    '효과음 (CC0): rubberduck — Breaking/Falling/Hit SFX',
    '파티클·UI 아이콘 (CC0): Kenney — Particle Pack, Game Icons',
    '카드 아이콘 (CC BY 3.0): Lorc, Delapouite — game-icons.net',
    '글꼴 (OFL): Black Han Sans — Zess Type',
    '',
    '모든 에셋은 OpenGameArt.org · game-icons.net 에서 받았습니다.',
  ];
  m.box.add(text(scene, 0, -10, lines.join('\n'), 21, C.text, { font: BODY, bold: true, wrap: 560, lineSpacing: 10 }));
  m.box.add(button(scene, 0, 380, 240, 72, '닫기', () => m.close(), { sound: 'back' }));
  return m;
}
