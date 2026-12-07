// 연속 출석: 하루 한 번, 7일 주기로 보상이 커진다. 하루를 거르면 1일째부터 다시
import Phaser from 'phaser';
import { profile, save, addCoins } from './save';
import { todayKey } from './rng';
import { audio } from './audio';
import { CARD_INFO, type CardType } from './data';
import { gainCardXp } from './cards';
import { C, BODY, text, button, inkBox, inkOn, modal, reduced } from './ui';
import { t, type Key } from './i18n';
import { ads } from './monetization';

export const LOGIN_COINS = [30, 40, 50, 60, 80, 100, 200];
export const LOGIN_CARD_XP = 3; // 7일째: 무작위 카드 하나에 경험치

// 기기 날짜를 앞으로 돌려 받은 뒤 되돌리면 마지막 출석일이 '미래'가 된다. 그 날이 지날 때까지는 다시 받을 수 없다
// (날짜 문자열 YYYY-MM-DD 는 사전 순서가 곧 날짜 순서)
export const loginPending = () => profile.login.last < todayKey();

// 오늘 받을 칸 (1~7)
export function loginDay() {
  const y = new Date();
  y.setDate(y.getDate() - 1);
  return profile.login.last === todayKey(y) ? (profile.login.day % 7) + 1 : 1;
}

function claim(): { day: number; coins: number; card: CardType | null } {
  const day = loginDay(), coins = LOGIN_COINS[day - 1];
  profile.login = { last: todayKey(), day, total: profile.login.total + 1 };
  let card: CardType | null = null;
  if (day === 7) {
    const all = Object.keys(CARD_INFO) as CardType[];
    card = all[Math.floor(Math.random() * all.length)];
    for (let i = 0; i < LOGIN_CARD_XP; i++) gainCardXp(card);
  }
  addCoins(coins);
  save();
  return { day, coins, card };
}

// 출석 창: 7칸 달력, 오늘 칸을 누르면(또는 받기 버튼) 도장이 찍힌다
export function openLogin(scene: Phaser.Scene, onDone: () => void) {
  const day = loginDay();
  const m = modal(scene, 640, 600, 200);
  m.layer.setName('login');
  const b = m.box;
  b.add(text(scene, 0, -236, t('login.title'), 50, C.redS, { stroke: C.inkS, strokeW: 8, shadow: 5, maxW: 560 }));
  b.add(text(scene, 0, -180, t('login.sub', { n: profile.login.total + 1 }), 20, C.dim, { font: BODY, bold: true, maxW: 560 }));
  const stamps: Phaser.GameObjects.Container[] = [];
  LOGIN_COINS.forEach((coins, i) => {
    const d = i + 1, big = d === 7;
    const cx = big ? 205 : -205 + (i % 3) * 136, cy = big ? -10 : i < 3 ? -70 : 60;
    const w = big ? 150 : 120, h = big ? 250 : 116;
    const past = d < day, today = d === day;
    const fill = today ? C.yellow : past ? C.paper2 : C.card;
    const c = scene.add.container(cx, cy).setAngle(today ? -3 : (i % 2 ? 1.5 : -1));
    c.add(inkBox(scene.add.graphics(), -w / 2, -h / 2, w, h, fill, { r: 10, shadow: 4, line: 3 }));
    c.add(text(scene, 0, -h / 2 + 20, t('login.day', { n: d }), 18, inkOn(fill), { font: BODY, bold: true, maxW: w - 12 }));
    c.add(scene.add.image(0, big ? -30 : 4, big ? 'gi-locked-chest' : 'gi-two-coins').setDisplaySize(big ? 70 : 40, big ? 70 : 40).setTint(parseInt(inkOn(fill).slice(1), 16)));
    c.add(text(scene, 0, big ? 30 : 40, `+${coins}`, big ? 30 : 24, inkOn(fill), { maxW: w - 12 }));
    if (big) c.add(text(scene, 0, 78, t('login.cardXp', { n: LOGIN_CARD_XP }), 16, inkOn(fill), { font: BODY, bold: true, wrap: w - 16, maxW: w - 16 }));
    if (past) c.add(stamp(scene, 0, 0, 0.8));
    b.add(c);
    stamps.push(c);
  });
  let taken = false;
  const take = () => {
    if (taken) return;
    taken = true;
    const r = claim();
    audio.sample('jingle_reward', 0.8);
    const s = stamp(scene, 0, 0, 1);
    stamps[r.day - 1].add(s);
    if (!reduced()) { s.setScale(2.4).setAlpha(0); scene.tweens.add({ targets: s, scale: 1, alpha: 1, duration: 260, ease: 'Back.Out' }); }
    btn.setLabel(r.card ? t('login.gotCard', { n: r.coins, card: t(`card.${r.card}` as Key) }) : t('login.got', { n: r.coins }));
    if (ads.rewardedInterstitialAvailable()) scene.time.delayedCall(900, () => offerAd(r.coins));
    else scene.time.delayedCall(1100, finish);
  };
  const finish = () => { m.close(); onDone(); };
  m.onBack(finish);
  const btn = button(scene, 0, 222, 420, 84, t('login.claim'), take, { color: C.red, size: 30 }).setName('loginClaim');
  b.add(btn);

  // 보상형 전면 광고 안내: 보상(코인 한 번 더)과 건너뛰기를 보여 주고 5초 뒤 저절로 광고를 띄운다 (AdMob 정책상 안내 화면 필수)
  const offerAd = (coins: number) => {
    if (!m.layer.scene) return;
    btn.destroy();
    let left = 5, started = false;
    const cancel = () => { if (!started) { timer.remove(); finish(); } };
    const adBtn = button(scene, -95, 222, 320, 84, t('login.adMore', { n: coins, s: left }), () => watch(), { color: C.red, size: 24 }).setName('loginAd');
    const skip = button(scene, 172, 222, 176, 84, t('login.skip'), cancel, { color: C.card, size: 24, sound: 'back' }).setName('loginSkip');
    b.add([adBtn, skip]);
    m.onBack(cancel);
    const timer = scene.time.addEvent({ delay: 1000, repeat: left - 1, callback: () => {
      left--;
      if (left > 0) adBtn.setLabel(t('login.adMore', { n: coins, s: left }));
      else watch();
    } });
    m.layer.once('destroy', () => timer.remove());
    const watch = async () => {
      if (started || !m.layer.scene) return;
      started = true;
      timer.remove();
      adBtn.setEnabled(false);
      skip.setEnabled(false);
      if (await ads.showRewardedInterstitial(t('login.title'))) {
        addCoins(coins);
        save();
        audio.sample('jingle_reward', 0.8);
        if (adBtn.scene) adBtn.setLabel(t('login.got', { n: coins })).setEnabled(true);
        scene.time.delayedCall(900, finish);
      } else finish();
    };
  };
}

function stamp(scene: Phaser.Scene, x: number, y: number, s: number) {
  const c = scene.add.container(x, y).setAngle(-14);
  const g = scene.add.graphics();
  g.lineStyle(6, 0xd8323f, 0.85).strokeCircle(0, 0, 40 * s);
  g.lineStyle(2, 0xd8323f, 0.85).strokeCircle(0, 0, 32 * s);
  c.add(g);
  c.add(text(scene, 0, 0, t('login.stamp'), 20 * s, '#d8323f', { maxW: 64 * s }));
  return c;
}
