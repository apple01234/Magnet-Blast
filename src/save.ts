// 플레이어 프로필: 최고 점수·코인·스킨·설정·업적·통계·데일리 기록. localStorage 한 키에 JSON으로 저장
// (Capacitor 앱의 WebView에서도 localStorage가 앱 데이터로 유지된다)
import { todayKey } from './rng';

export interface Settings { bgm: number; sfx: number; vibrate: boolean; reduceMotion: boolean }
export interface Totals { games: number; lines: number; bombs: number; shatter: number; cards: number; overloads: number }
export interface Profile {
  v: 1;
  best: number;
  coins: number;
  skins: string[];
  skin: string;
  settings: Settings;
  achievements: Record<string, number>;
  totals: Totals;
  daily: { date: string; best: number; plays: number; rewarded: boolean };
  streak: { last: string; count: number };
  tutorialDone: boolean;
  removeAds: boolean;
  gamesSinceAd: number;
}

const KEY = 'magnetBlast.profile';
const prefersReduced = typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function fresh(): Profile {
  return {
    v: 1, best: 0, coins: 0, skins: ['classic'], skin: 'classic',
    settings: { bgm: 0.6, sfx: 0.8, vibrate: true, reduceMotion: prefersReduced },
    achievements: {},
    totals: { games: 0, lines: 0, bombs: 0, shatter: 0, cards: 0, overloads: 0 },
    daily: { date: '', best: 0, plays: 0, rewarded: false },
    streak: { last: '', count: 0 },
    tutorialDone: false, removeAds: false, gamesSinceAd: 0,
  };
}

function load(): Profile {
  const p = fresh();
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const d = JSON.parse(raw);
      return { ...p, ...d, settings: { ...p.settings, ...d.settings }, totals: { ...p.totals, ...d.totals }, daily: { ...p.daily, ...d.daily }, streak: { ...p.streak, ...d.streak } };
    }
    // 이전 버전(단일 index.html)의 최고 점수 이어받기
    const old = Number(localStorage.getItem('magnetBlast.best')) || 0;
    if (old) { p.best = old; p.tutorialDone = true; }
  } catch { /* 저장소 사용 불가: 기본값으로 진행 */ }
  return p;
}

export const profile: Profile = load();

export function save() {
  try { localStorage.setItem(KEY, JSON.stringify(profile)); } catch { /* 저장소 사용 불가 */ }
}

// 오늘 날짜가 바뀌었으면 데일리 기록을 새로 시작
export function dailyToday() {
  const today = todayKey();
  if (profile.daily.date !== today) profile.daily = { date: today, best: 0, plays: 0, rewarded: false };
  return profile.daily;
}

export function addCoins(n: number) {
  profile.coins = Math.max(0, profile.coins + Math.round(n));
  save();
}

export function resetProfile() {
  Object.assign(profile, fresh());
  save();
}
