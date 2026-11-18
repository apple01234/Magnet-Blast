// 설정, 크레딧 창 (타이틀·일시정지에서 같이 씀)
import Phaser from 'phaser';
import { profile, save } from './save';
import { audio } from './audio';
import { iap } from './monetization';
import { modal, text, button, slider, toggle, C, BODY } from './ui';

export function openSettings(scene: Phaser.Scene, opts: { onTutorial?: () => void; onClose?: () => void } = {}) {
  const m = modal(scene, 600, 760, 200);
  const b = m.box;
  b.add(text(scene, 0, -310, '설정', 52, C.text));
  const row = (y: number, label: string) => b.add(text(scene, -250, y, label, 26, C.text, { origin: [0, 0.5] }));
  row(-210, '음악');
  b.add(slider(scene, -20, -210, 240, profile.settings.bgm, (v) => { profile.settings.bgm = v; audio.updateVolumes(); save(); }));
  row(-130, '효과음');
  b.add(slider(scene, -20, -130, 240, profile.settings.sfx, (v) => { profile.settings.sfx = v; save(); audio.play('pluck', 6); }));
  row(-50, '진동');
  b.add(toggle(scene, 190, -50, profile.settings.vibrate, (v) => { profile.settings.vibrate = v; save(); if (v) audio.buzz(); }));
  row(30, '화면 흔들림 줄이기');
  b.add(toggle(scene, 190, 30, profile.settings.reduceMotion, (v) => { profile.settings.reduceMotion = v; save(); }));
  let y = 120;
  if (opts.onTutorial) {
    b.add(button(scene, 0, y, 400, 66, '튜토리얼 다시 하기', () => { m.close(); opts.onTutorial!(); }, { color: C.card, icon: 'k-question', size: 26 }));
    y += 88;
  }
  if (iap.available()) {
    b.add(button(scene, 0, y, 400, 66, '구매 복원', () => { iap.restore(); }, { color: C.card, size: 26 }));
    y += 88;
  }
  b.add(button(scene, 0, y, 400, 66, '만든 사람들', () => openCredits(scene), { color: C.card, icon: 'k-information', size: 26 }));
  b.add(button(scene, 0, 316, 240, 72, '닫기', () => { m.close(); opts.onClose?.(); }, { color: C.strong, sound: 'back' }));
  return m;
}

export function openCredits(scene: Phaser.Scene) {
  const m = modal(scene, 640, 880, 300);
  m.box.add(text(scene, 0, -380, '만든 사람들', 46, C.text));
  const lines = [
    '음악  Komiku (CC0)',
    '효과음  Kenney, rubberduck (CC0)',
    '파티클·아이콘  Kenney (CC0)',
    '카드 아이콘  Lorc, Delapouite',
    'game-icons.net (CC BY 3.0)',
    '글꼴  Black Han Sans (OFL)',
    '엔진  Phaser (MIT)',
    '',
    '에셋은 OpenGameArt.org, game-icons.net 에서 받았습니다.',
  ];
  m.box.add(text(scene, 0, -20, lines.join('\n'), 22, C.text, { font: BODY, bold: true, wrap: 560, lineSpacing: 14 }));
  m.box.add(button(scene, 0, 360, 240, 72, '닫기', () => m.close(), { color: C.strong, sound: 'back' }));
  return m;
}
