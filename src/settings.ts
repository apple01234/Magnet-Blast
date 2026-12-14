// 설정, 언어, 크레딧, 별점 안내 창 (타이틀·일시정지에서 같이 씀)
import Phaser from 'phaser';
import { Capacitor } from '@capacitor/core';
import { profile, save } from './save';
import { auth } from './auth';
import { ensureSkin } from './textures';
import { audio } from './audio';
import { ads, iap } from './monetization';
import { APP_VERSION, PRIVACY_URL, TERMS_URL, SUPPORT_EMAIL, PLAY_STORE_URL } from './config';
import { GOLD_HEX } from './logic';
import { t, LANGS, lang, setLang } from './i18n';
import { openHelp } from './help';
import { modal, text, button, slider, toggle, toast, applyTheme, printRule, C, BODY } from './ui';

function openUrl(url: string) {
  if (url.startsWith('mailto:')) { location.href = url; return; }
  window.open(url, '_blank', 'noopener');
}

export function openSettings(scene: Phaser.Scene, opts: { onTutorial?: () => void; onClose?: () => void; onLanguage?: (toastMsg?: string) => void; onLayout?: () => void } = {}) {
  // 핵심 버튼만 2x2로 두고 약관·문의·복원 등은 정보(크레딧) 창으로 모았다
  const items: [string, string, () => void, string?][] = [];
  if (opts.onLanguage) items.push(['langBtn', `${t('set.language')}: ${lang().name}`, () => { m.close(); openLanguage(scene, opts.onLanguage!); }, 'globe']);
  items.push(['accountBtn', t('set.account'), () => openAccount(scene, (msg) => {
    if (opts.onLanguage) opts.onLanguage(msg);
    else scene.scene.start('Title', msg ? { toast: msg } : {});
  }), auth.isSignedIn() ? 'k-checkmark' : 'gi-two-shadows']);
  items.push(['helpBtn', t('help.title'), () => {
    m.close();
    openHelp(scene, { onTutorial: opts.onTutorial, onClose: opts.onClose });
  }, 'k-question']);
  items.push(['creditsBtn', t('set.credits'), () => openCredits(scene, !!opts.onTutorial), 'k-information']);

  const ROW = 56, startY = 136, gridY = startY + 7 * ROW + 14;
  const H = gridY + Math.ceil(items.length / 2) * 68 + 102, T = -H / 2;
  const m = modal(scene, 620, H, 200);
  const close = () => { m.close(); opts.onClose?.(); };
  m.onBack(close);
  m.onOutside(close);
  const b = m.box;
  const st = profile.settings;
  b.add(text(scene, 0, T + 56, t('set.title'), 44, C.text, { maxW: 520 }));
  b.add(printRule(scene, 0, T + 94, 520, 0.22));
  const row = (i: number, label: string) => b.add(text(scene, -260, T + startY + i * ROW, label, 24, C.text, { origin: [0, 0.5], maxW: 330 }));
  const flag = (i: number, label: string, key: 'vibrate' | 'reduceMotion' | 'colorblind' | 'lowSpec' | 'directStart', after?: (v: boolean) => void) => {
    row(i, label);
    b.add(toggle(scene, 210, T + startY + i * ROW, st[key], (v) => { st[key] = v; save(); after?.(v); }).setName(`set-${key}`));
  };
  row(0, t('set.music'));
  b.add(slider(scene, 0, T + startY, 240, st.bgm, (v) => { st.bgm = v; audio.updateVolumes(); save(); }));
  row(1, t('set.sfx'));
  b.add(slider(scene, 0, T + startY + ROW, 240, st.sfx, (v) => { st.sfx = v; save(); audio.play('pluck', 6); }));
  flag(2, t('set.vibrate'), 'vibrate', (v) => { if (v) audio.buzz(); });
  flag(3, t('set.reduceMotion'), 'reduceMotion');
  flag(4, t('set.colorblind'), 'colorblind');
  flag(5, t('set.lowSpec'), 'lowSpec');
  flag(6, t('set.directStart'), 'directStart');
  b.add(printRule(scene, 0, T + gridY - 12, 520, 0.22));
  items.forEach(([name, label, fn, icon], i) => {
    const x = items.length % 2 && i === items.length - 1 ? 0 : i % 2 ? 140 : -140;
    const btn = button(scene, x, T + gridY + Math.floor(i / 2) * 68 + 28, 266, 58, label, fn, { color: C.card, icon, size: 20 });
    if (name) btn.setName(name);
    b.add(btn);
  });
  b.add(button(scene, 0, H / 2 - 56, 240, 66, t('common.close'), close, { color: C.strong, sound: 'back' }).setName('settingsClose'));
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

// 구글 클라우드 기록을 불러온 뒤 스킨·언어·음악을 즉시 새 프로필에 맞춘다
function applyLoadedProfile(scene: Phaser.Scene) {
  applyTheme(profile.skin);
  setLang(profile.settings.lang);
  ensureSkin(scene, profile.skin);
  audio.updateVolumes();
  audio.music(audio.musicKind());
}

// 첫 실행(언어 선택 직후): 일반 로그인·회원가입 없이 1. 게스트로 플레이하기 / 2. 구글 계정 연동하기 2가지만 제시
export function openAccountChoice(scene: Phaser.Scene, onDone: (toastMsg?: string) => void) {
  const m = modal(scene, 600, 520, 260);
  m.layer.setName('accountChoice');
  const b = m.box;
  b.add(text(scene, 0, -186, t('auth.startTitle'), 42, C.text, { maxW: 520 }));
  b.add(text(scene, 0, -86, t('auth.startSub'), 22, C.dim, { font: BODY, bold: true, wrap: 510, maxW: 510, lineSpacing: 8 }));
  const errTxt = text(scene, 0, 228, '', 14, C.redS, { font: BODY, bold: true, wrap: 520, maxW: 520, lineSpacing: 3 });
  b.add(errTxt);
  let busy = false;
  const pickGuest = () => {
    if (busy) return;
    profile.accountChosen = true;
    save();
    m.close();
    onDone();
  };
  const pickGoogle = async () => {
    if (busy) return;
    busy = true;
    errTxt.setText('');
    const res = await auth.signInWithGoogle();
    busy = false;
    if (!scene.sys.isActive()) return;
    if (!res.ok) {
      if (res.reason === 'not_configured') toast(scene, t('toast.authSetup'), '', 'k-information');
      else if (res.reason !== 'cancelled' && res.reason !== 'redirect') {
        const detail = (res.detail ?? '').slice(0, 120);
        errTxt.setText(detail);
        audio.ui('error');
        toast(scene, t('toast.authFail'), detail.slice(0, 64), 'k-cross');
      }
      return;
    }
    let toastMsg: string | undefined;
    if (res.source === 'cloud') {
      applyLoadedProfile(scene);
      toastMsg = t('toast.authLoaded');
    } else {
      toastMsg = t('toast.authLinked');
    }
    m.close();
    onDone(toastMsg);
  };
  b.add(button(scene, 0, 52, 460, 82, t('auth.guest'), pickGuest, { color: C.yellow, size: 26 }).setName('authGuest'));
  b.add(button(scene, 0, 160, 460, 82, t('auth.google'), () => void pickGoogle(), { color: C.blue, icon: 'globe', size: 26 }).setName('authGoogle'));
  m.onOutside(pickGuest);
  m.onBack(pickGuest);
  return m;
}

// 설정 → 구글 계정: 게스트 상태에서는 2가지 선택(게스트 / 구글 연동), 연동 상태에서는 동기화·로그아웃·클라우드 데이터 삭제
export function openAccount(scene: Phaser.Scene, onRefresh: (toastMsg?: string) => void) {
  const user = auth.user();
  if (!user) {
    const m = modal(scene, 600, 600, 260);
    m.layer.setName('account');
    const b = m.box;
    b.add(text(scene, 0, -228, t('auth.title'), 44, C.text, { maxW: 520 }));
    b.add(text(scene, 0, -168, t('auth.statusGuest'), 22, C.redS, { font: BODY, bold: true, maxW: 500 }));
    b.add(text(scene, 0, -92, t('auth.guestSub'), 21, C.dim, { font: BODY, bold: true, wrap: 510, maxW: 510, lineSpacing: 7 }));
    const errTxt = text(scene, 0, 184, '', 14, C.redS, { font: BODY, bold: true, wrap: 520, maxW: 520, lineSpacing: 3 });
    b.add(errTxt);
    let busy = false;
    const stayGuest = () => {
      if (busy) return;
      profile.accountChosen = true;
      save();
      m.close();
    };
    const linkGoogle = async () => {
      if (busy) return;
      busy = true;
      errTxt.setText('');
      const res = await auth.signInWithGoogle();
      busy = false;
      if (!scene.sys.isActive()) return;
      if (!res.ok) {
        if (res.reason === 'not_configured') toast(scene, t('toast.authSetup'), '', 'k-information');
        else if (res.reason !== 'cancelled' && res.reason !== 'redirect') {
          const detail = (res.detail ?? '').slice(0, 120);
          errTxt.setText(detail);
          audio.ui('error');
          toast(scene, t('toast.authFail'), detail.slice(0, 64), 'k-cross');
        }
        return;
      }
      if (res.source === 'cloud') {
        applyLoadedProfile(scene);
        const msg = t('toast.authLoaded');
        m.close();
        onRefresh(msg);
        return;
      }
      toast(scene, t('toast.authLinked'), '', 'k-checkmark');
      m.close();
      openAccount(scene, onRefresh);
    };
    b.add(button(scene, 0, 18, 450, 76, t('auth.guest'), stayGuest, { color: C.yellow, size: 25 }).setName('authGuest'));
    b.add(button(scene, 0, 114, 450, 76, t('auth.google'), () => void linkGoogle(), { color: C.blue, icon: 'globe', size: 25 }).setName('authGoogle'));
    b.add(button(scene, 0, 242, 240, 68, t('common.close'), stayGuest, { color: C.strong, sound: 'back' }).setName('accountClose'));
    m.onBack(stayGuest);
    return m;
  }

  const m = modal(scene, 600, 630, 260);
  m.layer.setName('account');
  const b = m.box;
  b.add(text(scene, 0, -244, t('auth.title'), 44, C.text, { maxW: 520 }));
  b.add(text(scene, 0, -178, t('auth.statusGoogle'), 24, C.blueS, { font: BODY, bold: true, maxW: 500 }));
  b.add(text(scene, 0, -128, user.email || user.displayName || user.uid, 22, C.dim, { font: BODY, bold: true, maxW: 520 }));
  const errTxt = text(scene, 0, 200, '', 14, C.redS, { font: BODY, bold: true, wrap: 520, maxW: 520, lineSpacing: 3 });
  b.add(errTxt);
  let busy = false;
  const doSync = async () => {
    if (busy) return;
    busy = true;
    errTxt.setText('');
    const ok = await auth.syncNow();
    busy = false;
    if (!scene.sys.isActive()) return;
    if (ok) toast(scene, t('toast.authSynced'), '', 'k-checkmark');
    else {
      const detail = auth.lastError().slice(0, 120);
      errTxt.setText(detail);
      audio.ui('error');
      toast(scene, t('toast.authFail'), detail.slice(0, 64), 'k-cross');
    }
  };
  const doSignOut = async () => {
    if (busy) return;
    busy = true;
    await auth.signOutGoogle();
    busy = false;
    if (!scene.sys.isActive()) return;
    toast(scene, t('toast.authSignedOut'), '', 'k-information');
    m.close();
    openAccount(scene, onRefresh);
  };
  const askDelete = () => {
    if (busy) return;
    const c = modal(scene, 560, 380, 290);
    c.layer.setName('accountDeleteConfirm');
    c.box.add(text(scene, 0, -112, t('auth.deleteData'), 34, C.redS, { maxW: 480 }));
    c.box.add(text(scene, 0, -20, t('auth.deleteConfirm'), 21, C.text, { font: BODY, bold: true, wrap: 480, maxW: 480, lineSpacing: 7 }));
    const cancel = () => c.close();
    c.onBack(cancel);
    c.box.add(button(scene, -124, 118, 216, 68, t('common.close'), cancel, { color: C.card, size: 24, sound: 'back' }).setName('authDeleteCancel'));
    c.box.add(button(scene, 124, 118, 216, 68, t('auth.deleteYes'), async () => {
      if (busy) return;
      busy = true;
      const ok = await auth.deleteCloudAccount();
      busy = false;
      if (!scene.sys.isActive()) return;
      c.close();
      if (ok) {
        toast(scene, t('toast.authDeleted'), '', 'k-checkmark');
        m.close();
        openAccount(scene, onRefresh);
      } else {
        const detail = auth.lastError().slice(0, 120);
        errTxt.setText(detail);
        audio.ui('error');
        toast(scene, t('toast.authFail'), detail.slice(0, 64), 'k-cross');
      }
    }, { color: C.red, size: 24 }).setName('authDeleteConfirm'));
  };
  b.add(button(scene, 0, -38, 440, 74, t('auth.syncNow'), () => void doSync(), { color: C.yellow, size: 25 }).setName('authSync'));
  b.add(button(scene, 0, 52, 440, 74, t('auth.signOut'), () => void doSignOut(), { color: C.card, size: 24 }).setName('authSignOut'));
  b.add(button(scene, 0, 142, 440, 66, t('auth.deleteData'), askDelete, { color: C.paper2, size: 21 }).setName('authDelete'));
  const close = () => m.close();
  m.onBack(close);
  b.add(button(scene, 0, 256, 240, 66, t('common.close'), close, { color: C.strong, sound: 'back' }).setName('accountClose'));
  return m;
}

export function openCredits(scene: Phaser.Scene, showRate = false) {
  const links: [string, string, () => void, string?][] = [];
  if (iap.available()) {
    links.push(['restoreBtn', t('set.restore'), async () => {
      const res = await iap.restore();
      if (!scene.sys.isActive()) return;
      if (res === 'restored') toast(scene, t('toast.restoreOk'), '', 'k-checkmark');
      else if (res === 'none') toast(scene, t('toast.restoreNone'), '', 'k-information');
      else toast(scene, t('toast.restoreFail'), '', 'k-cross');
    }]);
  }
  if (ads.privacyOptionsRequired()) links.push(['adPrivacy', t('set.adPrivacy'), () => { void ads.showPrivacyOptions(); }]);
  if (Capacitor.isNativePlatform() && showRate && PLAY_STORE_URL) {
    links.push(['rateBtn', t('set.rate'), () => { profile.rated = true; save(); openUrl(PLAY_STORE_URL); }, 'k-star']);
  }
  if (SUPPORT_EMAIL) links.push(['supportBtn', t('set.support'), () => openUrl(`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(`Magnet Blast v${APP_VERSION}`)}`)]);
  if (PRIVACY_URL) links.push(['privacy', t('set.privacy'), () => openUrl(PRIVACY_URL)]);
  if (TERMS_URL) links.push(['terms', t('set.terms'), () => openUrl(TERMS_URL)]);

  const linkRows = Math.ceil(links.length / 2);
  const H = 610 + linkRows * 64, T = -H / 2;
  const m = modal(scene, 620, H, 300);
  const close = () => m.close();
  m.onBack(close);
  m.onOutside(close);
  m.box.add(text(scene, 0, T + 58, t('cred.title'), 44, C.text));
  m.box.add(printRule(scene, 0, T + 96, 520, 0.22));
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
  m.box.add(text(scene, 0, T + 296, lines.join('\n'), 20, C.text, { font: BODY, bold: true, wrap: 540, lineSpacing: 11 }));
  if (links.length) {
    const ly = T + 492;
    m.box.add(printRule(scene, 0, ly - 16, 520, 0.22));
    links.forEach(([name, label, fn, icon], i) => {
      const x = links.length % 2 && i === links.length - 1 ? 0 : i % 2 ? 138 : -138;
      m.box.add(button(scene, x, ly + Math.floor(i / 2) * 64 + 26, 260, 54, label, fn, { color: C.card, icon, size: 19 }).setName(name));
    });
  }
  m.box.add(button(scene, 0, H / 2 - 56, 240, 66, t('common.close'), close, { color: C.strong, sound: 'back' }));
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
