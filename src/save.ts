// 저장 데이터. localStorage 키 하나에 JSON 으로 넣는다
// (앱에서도 WebView localStorage 가 유지됨)
import { todayKey } from './rng';
import { cardLevel } from './data';
import { skinById } from './skins';

export interface Settings { bgm: number; sfx: number; vibrate: boolean; reduceMotion: boolean; lang: string; lefty: boolean; colorblind: boolean; lowSpec: boolean }
export interface Totals {
  games: number; lines: number; bombs: number; shatter: number; cards: number; overloads: number; fevers: number; chests: number; prisms: number; allClears: number;
  ice: number; stones: number; defused: number; bosses: number; maxCombo: number; maxChain: number; bestHit: number; playMs: number;
}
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
  menuTourStep: number | null; // null: 아직 안 봄, -1: 완료 또는 건너뜀
  langChosen: boolean; // 처음 켰을 때 언어 선택창을 한 번 보여 줬는지
  removeAds: boolean;
  gamesSinceAd: number;
  stageGamesSinceAd: number; // 스테이지 모드는 전면 광고 횟수를 따로 센다
  rankId: string; // 순위표에서 나를 구분하는 무작위 값 (서버에는 해시만 저장)
  nick: string; // 순위표 이름. 비어 있으면 처음 제출할 때 무작위로 정한다
  rankPending: PendingScore[]; // 인터넷이 안 될 때 못 보낸 점수. 다음에 켤 때 다시 보낸다
  cardXp: Record<string, number>; // 카드 종류별로 쓴 횟수 (카드 레벨 경험치)
  cardLv: Record<string, number>; // 카드 종류별 레벨 (경험치를 채우고 코인을 내야 오른다. 없으면 Lv1)
  timeBest: number; // 타임어택 최고 점수
  missions: MissionState; // 오늘의 미션 진행도
  stages: Record<string, number>; // 스테이지 모드: 스테이지 번호(문자열) → 가장 많이 딴 별 (1~3)
  chapters: number[]; // 보상을 받은 챕터 번호 (모두 3별)
  login: { last: string; day: number; total: number }; // 출석: 마지막 날, 7일 주기에서 받은 칸(1~7), 누적 일수
  weekly: { week: string; best: number; plays: number; rewarded: boolean };
  zenBest: number;
  title: string; // 순위표 이름 옆에 붙는 칭호 (업적 id, 비면 없음)
  rated: boolean; // 스토어 별점 안내를 완료했거나 다시 묻지 않기를 선택했는지
  ratePromptedAt: number; // '나중에'를 누른 시각(ms). 최소 7일 뒤 다시 한 번만 제안
}
export interface MissionState { date: string; progress: number[]; claimed: boolean[]; bonus: boolean; ids?: string[] } // ids: 그날 정해진 미션 (목록이 바뀌어도 하루 동안 그대로)
export interface PendingScore { mode: 'normal' | 'daily' | 'time'; score: number; turns: number; seconds: number; day?: string }

const KEY = 'magnetBlast.profile';
const prefersReduced = typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function fresh(): Profile {
  return {
    v: 1, best: 0, coins: 0, skins: ['classic'], skin: 'classic',
    settings: { bgm: 0.85, sfx: 0.74, vibrate: true, reduceMotion: prefersReduced, lang: 'en', lefty: false, colorblind: false, lowSpec: false },
    achievements: {},
    totals: { games: 0, lines: 0, bombs: 0, shatter: 0, cards: 0, overloads: 0, fevers: 0, chests: 0, prisms: 0, allClears: 0,
      ice: 0, stones: 0, defused: 0, bosses: 0, maxCombo: 0, maxChain: 0, bestHit: 0, playMs: 0 },
    daily: { date: '', best: 0, plays: 0, rewarded: false },
    streak: { last: '', count: 0 },
    tutorialDone: false, menuTourStep: null, langChosen: false, removeAds: false, gamesSinceAd: 0, stageGamesSinceAd: 0,
    rankId: '', nick: '', rankPending: [], cardXp: {}, cardLv: {},
    timeBest: 0, missions: { date: '', progress: [0, 0, 0], claimed: [false, false, false], bonus: false },
    stages: {}, chapters: [], login: { last: '', day: 0, total: 0 },
    weekly: { week: '', best: 0, plays: 0, rewarded: false }, zenBest: 0, title: '',
    rated: false, ratePromptedAt: 0,
  };
}

function load(): Profile {
  const p = fresh();
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const d = JSON.parse(raw);
      // 이전 버전은 쓴 횟수만으로 레벨이 올랐다. 그때 오른 레벨은 그대로 둔다
      if (!d.cardLv && d.cardXp) d.cardLv = Object.fromEntries(Object.entries(d.cardXp as Record<string, number>).map(([k, xp]) => [k, cardLevel(xp)]));
      if (d.skin === 'pixel' && skinById('pixel').hidden) d.skin = 'tidal';
      return { ...p, ...d, settings: { ...p.settings, ...d.settings }, totals: { ...p.totals, ...d.totals }, daily: { ...p.daily, ...d.daily }, streak: { ...p.streak, ...d.streak },
        login: { ...p.login, ...d.login }, weekly: { ...p.weekly, ...d.weekly } };
    }
    // 이전 버전(단일 index.html)의 최고 점수 이어받기
    const old = Number(localStorage.getItem('magnetBlast.best')) || 0;
    if (old) { p.best = old; p.tutorialDone = true; }
  } catch { /* 저장소 사용 불가: 기본값으로 진행 */ }
  return p;
}

export const profile: Profile = load();

export function ownsSkin(id: string) {
  return profile.skins.includes(id) || (id === 'tidal' && profile.skins.includes('pixel'));
}

export function isMenuTourActive() {
  return profile.menuTourStep !== null && profile.menuTourStep >= 0;
}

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
