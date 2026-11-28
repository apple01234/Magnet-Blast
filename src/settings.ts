// 설정, 언어, 크레딧 창 (타이틀·일시정지에서 같이 씀)
import Phaser from 'phaser';
import { profile, save } from './save';
import { audio } from './audio';
import { iap } from './monetization';
import { PRIVACY_URL } from './config';
import { t, LANGS, lang, setLang } from './i18n';
import { modal, text, button, slider, toggle, C, BODY } from './ui';

export function openSettings(scene: Phaser.Scene, opts: { onTutorial?: () => void; onClose?: () => void; onLanguage?: () => void; onLayout?: () => void } = {}) {
  // 아래쪽 버튼 목록. 개수에 맞춰 창 높이를 정한다
  const items: [string, string, () => void, string?][] = [];
  if (opts.onLanguage) items.push(['langBtn', `${t('set.language')}: ${lang().name}`, () => { m.close(); openLanguage(scene, opts.onLanguage!); }, 'globe']);
  if (opts.onTutorial) items.push(['tutorialReplay', t('set.tutorial'), () => { m.close(); opts.onTutorial!(); }, 'k-question']);
  if (iap.available()) items.push(['', t('set.restore'), () => { iap.restore(); }]);
  items.push(['', t('set.credits'), () => openCredits(scene), 'k-information']);
  if (PRIVACY_URL) items.push(['privacy', t('set.privacy'), () => { window.open(PRIVACY_URL, '_blank'); }]);
  const ROW = 70, gridY = 150 + 7 * ROW + 10;
  const H = gridY + Math.ceil(items.length / 2) * 80 + 130, T = -H / 2;
  const m = modal(scene, 620, H, 200);
  const b = m.box;
  const st = profile.settings;
  b.add(text(scene, 0, T + 70, t('set.title'), 52, C.text, { maxW: 520 }));
  const row = (i: number, label: string) => b.add(text(scene, -260, T + 150 + i * ROW, label, 26, C.text, { origin: [0, 0.5], maxW: 330 }));
  const flag = (i: number, label: string, key: 'vibrate' | 'reduceMotion' | 'lefty' | 'colorblind' | 'lowSpec', after?: (v: boolean) => void) => {
    row(i, label);
    b.add(toggle(scene, 210, T + 150 + i * ROW, st[key], (v) => { st[key] = v; save(); after?.(v); }).setName(`set-${key}`));
  };
  row(0, t('set.music'));
  b.add(slider(scene, 0, T + 150, 240, st.bgm, (v) => { st.bgm = v; audio.updateVolumes(); save(); }));
  row(1, t('set.sfx'));
  b.add(slider(scene, 0, T + 150 + ROW, 240, st.sfx, (v) => { st.sfx = v; save(); audio.play('pluck', 6); }));
  flag(2, t('set.vibrate'), 'vibrate', (v) => { if (v) audio.buzz(); });
  flag(3, t('set.reduceMotion'), 'reduceMotion');
  flag(4, t('set.lefty'), 'lefty', () => opts.onLayout?.());
  flag(5, t('set.colorblind'), 'colorblind');
  flag(6, t('set.lowSpec'), 'lowSpec');
  items.forEach(([name, label, fn, icon], i) => {
    const x = items.length % 2 && i === items.length - 1 ? 0 : i % 2 ? 140 : -140;
    const btn = button(scene, x, T + gridY + Math.floor(i / 2) * 80 + 30, 266, 64, label, fn, { color: C.card, icon, size: 22 });
    if (name) btn.setName(name);
    b.add(btn);
  });
  b.add(button(scene, 0, H / 2 - 64, 240, 72, t('common.close'), () => { m.close(); opts.onClose?.(); }, { color: C.strong, sound: 'back' }).setName('settingsClose'));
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
      audio.music(audio.musicKind()); // 언어별 노래가 있는 스킨이면 그 언어 노래로 바꾼다
      m.close();
      onPicked();
    }, { color: l.code === lang().code ? C.yellow : C.card, size: 26, font: `lang:${l.code}` });
    btn.setName(`lang-${l.code}`);
    m.box.add(btn);
  });
  // 바깥 여백을 누르면 지금 언어 그대로 닫는다 (처음 켰을 때도 다시 묻지 않는다)
  m.onOutside(() => {
    profile.langChosen = true;
    save();
    m.close();
    onPicked();
  });
  return m;
}

export function openCredits(scene: Phaser.Scene) {
  const m = modal(scene, 640, 880, 300);
  m.box.add(text(scene, 0, -380, t('cred.title'), 46, C.text));
  const lines = [
    `${t('cred.music')}  ElevenLabs Music`,
    `${t('cred.sfx')}  ElevenLabs Sound Effects`,
    `${t('cred.fx')}  Kenney (CC0)`,
    `${t('cred.cards')}  Lorc, Delapouite, Sbed`,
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
