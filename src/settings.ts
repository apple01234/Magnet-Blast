// 설정, 언어, 크레딧 창 (타이틀·일시정지에서 같이 씀)
import Phaser from 'phaser';
import { profile, save } from './save';
import { audio } from './audio';
import { iap } from './monetization';
import { t, LANGS, lang, setLang } from './i18n';
import { modal, text, button, slider, toggle, C, BODY } from './ui';

export function openSettings(scene: Phaser.Scene, opts: { onTutorial?: () => void; onClose?: () => void; onLanguage?: () => void } = {}) {
  const m = modal(scene, 600, 840, 200);
  const b = m.box;
  b.add(text(scene, 0, -350, t('set.title'), 52, C.text, { maxW: 520 }));
  const row = (y: number, label: string) => b.add(text(scene, -250, y, label, 26, C.text, { origin: [0, 0.5], maxW: 230 }));
  row(-250, t('set.music'));
  b.add(slider(scene, -10, -250, 240, profile.settings.bgm, (v) => { profile.settings.bgm = v; audio.updateVolumes(); save(); }));
  row(-170, t('set.sfx'));
  b.add(slider(scene, -10, -170, 240, profile.settings.sfx, (v) => { profile.settings.sfx = v; save(); audio.play('pluck', 6); }));
  row(-90, t('set.vibrate'));
  b.add(toggle(scene, 200, -90, profile.settings.vibrate, (v) => { profile.settings.vibrate = v; save(); if (v) audio.buzz(); }));
  row(-10, t('set.reduceMotion'));
  b.add(toggle(scene, 200, -10, profile.settings.reduceMotion, (v) => { profile.settings.reduceMotion = v; save(); }));
  let y = 80;
  if (opts.onLanguage) {
    b.add(button(scene, 0, y, 420, 66, `${t('set.language')}: ${lang().name}`, () => { m.close(); openLanguage(scene, opts.onLanguage!); }, { color: C.card, icon: 'globe', size: 26 }).setName('langBtn'));
    y += 86;
  }
  if (opts.onTutorial) {
    b.add(button(scene, 0, y, 420, 66, t('set.tutorial'), () => { m.close(); opts.onTutorial!(); }, { color: C.card, icon: 'k-question', size: 26 }));
    y += 86;
  }
  if (iap.available()) {
    b.add(button(scene, 0, y, 420, 66, t('set.restore'), () => { iap.restore(); }, { color: C.card, size: 26 }));
    y += 86;
  }
  b.add(button(scene, 0, y, 420, 66, t('set.credits'), () => openCredits(scene), { color: C.card, icon: 'k-information', size: 26 }));
  b.add(button(scene, 0, 356, 240, 72, t('common.close'), () => { m.close(); opts.onClose?.(); }, { color: C.strong, sound: 'back' }));
  return m;
}

// 언어 고르기. 고르면 저장하고 onPicked (보통 씬을 다시 그린다)
export function openLanguage(scene: Phaser.Scene, onPicked: () => void) {
  const rows = Math.ceil(LANGS.length / 2);
  const H = 190 + rows * 84;
  const m = modal(scene, 640, H, 250);
  m.layer.setName('langPicker');
  m.box.add(text(scene, 0, -H / 2 + 62, t('lang.title'), 46, C.text));
  LANGS.forEach((l, i) => {
    const x = i % 2 ? 150 : -150, y = -H / 2 + 150 + Math.floor(i / 2) * 84;
    const btn = button(scene, x, y, 280, 66, l.name, () => {
      profile.settings.lang = l.code;
      profile.langChosen = true;
      save();
      setLang(l.code);
      m.close();
      onPicked();
    }, { color: l.code === lang().code ? C.yellow : C.card, size: 26, font: `lang:${l.code}` });
    btn.setName(`lang-${l.code}`);
    m.box.add(btn);
  });
  return m;
}

export function openCredits(scene: Phaser.Scene) {
  const m = modal(scene, 640, 880, 300);
  m.box.add(text(scene, 0, -380, t('cred.title'), 46, C.text));
  const lines = [
    `${t('cred.music')}  Komiku (CC0)`,
    `${t('cred.sfx')}  Kenney, rubberduck (CC0)`,
    `${t('cred.fx')}  Kenney (CC0)`,
    `${t('cred.cards')}  Lorc, Delapouite`,
    'game-icons.net (CC BY 3.0)',
    `${t('cred.font')}  Black Han Sans (OFL)`,
    `${t('cred.engine')}  Phaser (MIT)`,
    '',
    t('cred.footer'),
  ];
  m.box.add(text(scene, 0, -20, lines.join('\n'), 22, C.text, { font: BODY, bold: true, wrap: 560, lineSpacing: 14 }));
  m.box.add(button(scene, 0, 360, 240, 72, t('common.close'), () => m.close(), { color: C.strong, sound: 'back' }));
  return m;
}
