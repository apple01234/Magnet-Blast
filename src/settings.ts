// 설정, 언어, 크레딧, 별점 안내 창 (타이틀·일시정지에서 같이 씀)
import Phaser from 'phaser';
import { Capacitor } from '@capacitor/core';
import { profile, save, exportCode, importCode, clearSavedRun } from './save';
import { audio } from './audio';
import { ads, iap } from './monetization';
import { APP_VERSION, PRIVACY_URL, TERMS_URL, SUPPORT_EMAIL, PLAY_STORE_URL } from './config';
import { GOLD_HEX } from './logic';
import { t, LANGS, lang, setLang } from './i18n';
import { modal, text, button, slider, toggle, toast, C, BODY } from './ui';

function openUrl(url: string) {
  if (url.startsWith('mailto:')) { location.href = url; return; }
  window.open(url, '_blank', 'noopener');
}

export function openSettings(scene: Phaser.Scene, opts: { onTutorial?: () => void; onClose?: () => void; onLanguage?: () => void; onLayout?: () => void } = {}) {
  // 아래쪽 버튼 목록. 개수에 맞춰 창 높이를 정한다
  const items: [string, string, () => void, string?][] = [];
  if (opts.onLanguage) items.push(['langBtn', `${t('set.language')}: ${lang().name}`, () => { m.close(); openLanguage(scene, opts.onLanguage!); }, 'globe']);
  if (opts.onTutorial) items.push(['tutorialReplay', t('set.tutorial'), () => { m.close(); opts.onTutorial!(); }, 'k-question']);
  if (iap.available()) {
    items.push(['restoreBtn', t('set.restore'), async () => {
      const res = await iap.restore();
      if (!scene.sys.isActive()) return;
      if (res === 'restored') toast(scene, t('toast.restoreOk'), '', 'k-checkmark');
      else if (res === 'none') toast(scene, t('toast.restoreNone'), '', 'k-information');
      else toast(scene, t('toast.restoreFail'), '', 'k-cross');
    }]);
  }
  if (ads.privacyOptionsRequired()) {
    items.push(['adPrivacy', t('set.adPrivacy'), () => { void ads.showPrivacyOptions(); }]);
  }
  if (opts.onTutorial && PLAY_STORE_URL) {
    items.push(['rateBtn', t('set.rate'), () => { profile.rated = true; save(); openUrl(PLAY_STORE_URL); }, 'k-star']);
  }
  items.push(['backupBtn', t('set.backup'), () => openBackup(scene), 'k-return']);
  if (SUPPORT_EMAIL) {
    items.push(['supportBtn', t('set.support'), () => openUrl(`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(`Magnet Blast v${APP_VERSION}`)}`)]);
  }
  if (PRIVACY_URL) items.push(['privacy', t('set.privacy'), () => openUrl(PRIVACY_URL)]);
  if (TERMS_URL) items.push(['terms', t('set.terms'), () => openUrl(TERMS_URL)]);
  items.push(['creditsBtn', t('set.credits'), () => openCredits(scene), 'k-information']);

  const ROW = 62, startY = 140, gridY = startY + 7 * ROW + 10;
  const H = gridY + Math.ceil(items.length / 2) * 68 + 114, T = -H / 2;
  const m = modal(scene, 620, H, 200);
  const close = () => { m.close(); opts.onClose?.(); };
  m.onBack(close);
  const b = m.box;
  const st = profile.settings;
  b.add(text(scene, 0, T + 64, t('set.title'), 50, C.text, { maxW: 520 }));
  const row = (i: number, label: string) => b.add(text(scene, -260, T + startY + i * ROW, label, 25, C.text, { origin: [0, 0.5], maxW: 330 }));
  const flag = (i: number, label: string, key: 'vibrate' | 'reduceMotion' | 'lefty' | 'colorblind' | 'lowSpec', after?: (v: boolean) => void) => {
    row(i, label);
    b.add(toggle(scene, 210, T + startY + i * ROW, st[key], (v) => { st[key] = v; save(); after?.(v); }).setName(`set-${key}`));
  };
  row(0, t('set.music'));
  b.add(slider(scene, 0, T + startY, 240, st.bgm, (v) => { st.bgm = v; audio.updateVolumes(); save(); }));
  row(1, t('set.sfx'));
  b.add(slider(scene, 0, T + startY + ROW, 240, st.sfx, (v) => { st.sfx = v; save(); audio.play('pluck', 6); }));
  flag(2, t('set.vibrate'), 'vibrate', (v) => { if (v) audio.buzz(); });
  flag(3, t('set.reduceMotion'), 'reduceMotion');
  flag(4, t('set.lefty'), 'lefty', () => opts.onLayout?.());
  flag(5, t('set.colorblind'), 'colorblind');
  flag(6, t('set.lowSpec'), 'lowSpec');
  items.forEach(([name, label, fn, icon], i) => {
    const x = items.length % 2 && i === items.length - 1 ? 0 : i % 2 ? 140 : -140;
    const btn = button(scene, x, T + gridY + Math.floor(i / 2) * 68 + 28, 266, 58, label, fn, { color: C.card, icon, size: 20 });
    if (name) btn.setName(name);
    b.add(btn);
  });
  b.add(button(scene, 0, H / 2 - 58, 240, 68, t('common.close'), close, { color: C.strong, sound: 'back' }).setName('settingsClose'));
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
  // 바깥 여백이나 뒤로 가기를 누르면 지금 언어 그대로 닫는다 (처음 켰을 때도 다시 묻지 않는다)
  const keep = () => {
    profile.langChosen = true;
    save();
    m.close();
    onPicked();
  };
  m.onOutside(keep);
  m.onBack(keep);
  return m;
}

// 백업 코드: 기기를 바꿀 때 코인·스킨·기록을 옮긴다 (서버 없이 코드 한 줄로)
export function openBackup(scene: Phaser.Scene) {
  const m = modal(scene, 600, 560, 260);
  m.layer.setName('backup');
  const b = m.box;
  b.add(text(scene, 0, -206, t('backup.title'), 44, C.text, { maxW: 520 }));
  b.add(text(scene, 0, -100, t('backup.sub'), 22, C.dim, { font: BODY, bold: true, wrap: 520, maxW: 520, lineSpacing: 6 }));
  const copy = async () => {
    const code = exportCode();
    try {
      await navigator.clipboard.writeText(code);
      if (scene.sys.isActive()) toast(scene, t('toast.backupCopied'), '', 'k-checkmark');
    } catch {
      window.prompt(t('backup.title'), code); // 클립보드를 못 쓰면 직접 복사하게 보여 준다
    }
  };
  const restore = () => {
    const code = window.prompt(t('backup.prompt'));
    if (!code) return;
    if (!importCode(code)) { audio.ui('error'); toast(scene, t('toast.backupBad'), '', 'k-cross'); return; }
    clearSavedRun(true);
    toast(scene, t('toast.backupOk'), '', 'k-checkmark');
    scene.time.delayedCall(900, () => location.reload()); // 모든 화면·언어·스킨을 새 진행으로 다시 그린다
  };
  b.add(button(scene, 0, 30, 440, 76, t('backup.copy'), () => void copy(), { color: C.yellow, size: 26 }).setName('backupCopy'));
  b.add(button(scene, 0, 128, 440, 76, t('backup.restore'), restore, { color: C.card, size: 26 }).setName('backupRestore'));
  b.add(button(scene, 0, 226, 240, 68, t('common.close'), () => m.close(), { color: C.strong, sound: 'back' }).setName('backupClose'));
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
    `Magnet Blast v${APP_VERSION}`,
  ];
  m.box.add(text(scene, 0, -20, lines.join('\n'), 22, C.text, { font: BODY, bold: true, wrap: 560, lineSpacing: 14 }));
  m.box.add(button(scene, 0, 360, 240, 72, t('common.close'), () => m.close(), { color: C.strong, sound: 'back' }));
  return m;
}

// 정식 출시 별점 안내: 안드로이드에서 3판 이상 즐기고 좋은 기록을 냈을 때 조용히 한 번 제안한다
export function shouldAskRate(): boolean {
  if (Capacitor.getPlatform() !== 'android') return false;
  if (profile.rated || profile.totals.games < 3) return false;
  return Date.now() - (profile.ratePromptedAt || 0) >= 7 * 86400 * 1000;
}

export function openRatePrompt(scene: Phaser.Scene) {
  const m = modal(scene, 580, 560, 210);
  m.layer.setName('ratePrompt');
  const b = m.box;
  for (let i = 0; i < 5; i++) {
    b.add(scene.add.image((i - 2) * 58, -196, 'k-star').setDisplaySize(48, 48).setTint(GOLD_HEX));
  }
  b.add(text(scene, 0, -110, t('rate.title'), 38, C.text, { maxW: 510, wrap: 510 }));
  b.add(text(scene, 0, -28, t('rate.sub'), 22, C.dim, { font: BODY, bold: true, maxW: 500, wrap: 500, lineSpacing: 6 }));
  const later = () => {
    profile.ratePromptedAt = Date.now();
    save();
    m.close();
  };
  const never = () => {
    profile.rated = true;
    save();
    m.close();
  };
  const rateNow = () => {
    profile.rated = true;
    save();
    m.close();
    openUrl(PLAY_STORE_URL);
  };
  b.add(button(scene, 0, 88, 440, 80, t('rate.yes'), rateNow, { color: C.red, icon: 'k-star', size: 28 }).setName('rateYes'));
  b.add(button(scene, -115, 196, 210, 68, t('rate.later'), later, { color: C.card, size: 22, sound: 'back' }).setName('rateLater'));
  b.add(button(scene, 115, 196, 210, 68, t('rate.never'), never, { color: C.paper2, size: 20, sound: 'back' }).setName('rateNever'));
  m.onBack(later);
  return m;
}
