// 저장 데이터. localStorage 키 하나에 JSON 으로 넣는다
// (앱에서도 WebView localStorage 가 유지됨)
import { todayKey } from './rng';
import { cardLevel } from './data';
import { skinById } from './skins';
import { LANGS } from './i18n';
import { weekKey } from './weekly';
import type { RunStats, SavedLogic } from './logic';

export interface Settings { bgm: number; sfx: number; vibrate: boolean; reduceMotion: boolean; lang: string; lefty: boolean; colorblind: boolean; lowSpec: boolean; directStart: boolean }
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
  accountChosen: boolean; // 처음 켰을 때 게스트·구글 계정 선택창을 한 번 보여 줬는지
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
  perfTipShown: boolean; // 버벅임 안내(효과 줄이기 권유)를 이미 보여 줬는지 (한 번만)
  iapTx: string[]; // 이미 지급한 인앱 결제 거래 ID (최근 30개). 앱이 꺼졌다 켜져 같은 결제가 다시 와도 두 번 주지 않는다
  cloudUpdatedAt: number; // 마지막 구글 클라우드 동기화 시각(ms)
}
export interface MissionState { date: string; progress: number[]; claimed: boolean[]; bonus: boolean; ids?: string[] } // ids: 그날 정해진 미션 (목록이 바뀌어도 하루 동안 그대로)
export interface PendingScore { mode: 'normal' | 'daily' | 'time'; score: number; turns: number; seconds: number; day?: string }

const KEY = 'magnetBlast.profile';
const BACKUP = 'magnetBlast.profile.bak'; // 마지막으로 제대로 읽힌 저장의 사본. 본 저장이 깨지면 여기서 되살린다
const RUN_KEY = 'magnetBlast.run'; // 진행 중인 판의 중간 저장 (앱·탭을 날려도 이어서 플레이)

export interface SavedRun {
  v: 1;
  savedAt: number;
  mode: 'normal' | 'daily' | 'time' | 'stage' | 'zen' | 'weekly';
  stageId: number;
  runDay: string;
  weekKey: string;
  elapsedMs: number;
  freeHintUsed: boolean;
  committed: RunStats & { coins: number; counted: boolean; playMs: number };
  logic: SavedLogic;
}
const RUN_MODES = new Set<SavedRun['mode']>(['normal', 'daily', 'time', 'stage', 'zen', 'weekly']);
let runSaveLocked = false;

export function saveRunState(run: SavedRun) {
  if (runSaveLocked) return;
  try { localStorage.setItem(RUN_KEY, JSON.stringify(run)); } catch { /* 저장소 사용 불가 */ }
}

export function clearSavedRun(lock = false) {
  if (lock) runSaveLocked = true;
  try { localStorage.removeItem(RUN_KEY); } catch { /* 저장소 사용 불가 */ }
}

export function loadSavedRun(): SavedRun | null {
  try {
    const raw = localStorage.getItem(RUN_KEY);
    if (!raw) return null;
    const d = JSON.parse(raw) as SavedRun;
    if (!d || typeof d !== 'object' || d.v !== 1 || !RUN_MODES.has(d.mode) || !d.logic || d.logic.v !== 1 || d.logic.mode !== d.mode) {
      clearSavedRun();
      return null;
    }
    // 일일·주간 도전은 날짜/주가 지나면 지난 판을 버린다
    if (d.mode === 'daily' && d.runDay !== todayKey()) { clearSavedRun(); return null; }
    if (d.mode === 'weekly' && d.weekKey !== weekKey()) { clearSavedRun(); return null; }
    return d;
  } catch {
    clearSavedRun();
    return null;
  }
}
const prefersReduced = typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// 처음 켤 때는 기기 언어를 고른다 (지원하지 않는 언어면 영어). 언어 선택창은 그대로 한 번 뜬다
export function deviceLang(): string {
  const list = typeof navigator !== 'undefined' ? (navigator.languages?.length ? navigator.languages : [navigator.language]) : [];
  for (const tag of list) {
    const code = String(tag || '').toLowerCase().split(/[-_]/)[0];
    if (LANGS.some((l) => l.code === code)) return code;
  }
  return 'en';
}

function fresh(): Profile {
  return {
    v: 1, best: 0, coins: 0, skins: ['classic'], skin: 'classic',
    settings: { bgm: 0.85, sfx: 0.74, vibrate: true, reduceMotion: prefersReduced, lang: deviceLang(), lefty: false, colorblind: false, lowSpec: false, directStart: true },
    achievements: {},
    totals: { games: 0, lines: 0, bombs: 0, shatter: 0, cards: 0, overloads: 0, fevers: 0, chests: 0, prisms: 0, allClears: 0,
      ice: 0, stones: 0, defused: 0, bosses: 0, maxCombo: 0, maxChain: 0, bestHit: 0, playMs: 0 },
    daily: { date: '', best: 0, plays: 0, rewarded: false },
    streak: { last: '', count: 0 },
    tutorialDone: false, menuTourStep: -1, langChosen: true, accountChosen: true, removeAds: false, gamesSinceAd: 0, stageGamesSinceAd: 0,
    rankId: '', nick: '', rankPending: [], cardXp: {}, cardLv: {},
    timeBest: 0, missions: { date: '', progress: [0, 0, 0], claimed: [false, false, false], bonus: false },
    stages: {}, chapters: [], login: { last: '', day: 0, total: 0 },
    weekly: { week: '', best: 0, plays: 0, rewarded: false }, zenBest: 0, title: '',
    rated: false, ratePromptedAt: 0, perfTipShown: false, iapTx: [], cloudUpdatedAt: 0,
  };
}

// 저장값 하나라도 이상하면(손으로 고쳤거나 예전 버전 버그) 그 칸만 기본값으로 돌린다. 숫자는 0 이상의 유한수
const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : d);
const arr = <T>(v: unknown, d: T[]): T[] => (Array.isArray(v) ? v as T[] : d);
const obj = <T extends object>(v: unknown, d: T): T => (v && typeof v === 'object' && !Array.isArray(v) ? v as T : d);
function sanitize(p: Profile, base: Profile): Profile {
  for (const k of ['best', 'coins', 'gamesSinceAd', 'stageGamesSinceAd', 'timeBest', 'zenBest', 'ratePromptedAt', 'cloudUpdatedAt'] as const) p[k] = num(p[k], base[k]);
  p.best = Math.floor(p.best);
  p.coins = Math.floor(p.coins);
  p.cloudUpdatedAt = Math.floor(p.cloudUpdatedAt);
  p.accountChosen = Boolean(p.accountChosen);
  p.rankId = typeof p.rankId === 'string' ? p.rankId.slice(0, 128) : '';
  p.nick = typeof p.nick === 'string' ? p.nick.slice(0, 32) : '';
  for (const k of Object.keys(base.totals) as (keyof Totals)[]) p.totals[k] = num(p.totals[k], 0);
  p.skins = arr<string>(p.skins, base.skins).filter((s) => typeof s === 'string');
  if (!p.skins.includes('classic')) p.skins.unshift('classic');
  if (typeof p.skin !== 'string' || !ownsSkinIn(p, p.skin)) p.skin = 'classic';
  p.achievements = obj(p.achievements, {});
  p.cardXp = obj(p.cardXp, {});
  p.cardLv = obj(p.cardLv, {});
  p.stages = obj(p.stages, {});
  p.chapters = arr<number>(p.chapters, []);
  p.rankPending = arr<PendingScore>(p.rankPending, []).filter((e) => e && typeof e === 'object' && typeof e.score === 'number');
  p.iapTx = arr<string>(p.iapTx, []).filter((s) => typeof s === 'string').slice(-30);
  const m = obj<MissionState>(p.missions, base.missions);
  p.missions = Array.isArray(m.progress) && Array.isArray(m.claimed) ? m : base.missions;
  if (typeof p.settings.lang !== 'string' || !LANGS.some((l) => l.code === p.settings.lang)) p.settings.lang = deviceLang();
  if (typeof p.settings.directStart !== 'boolean') p.settings.directStart = base.settings.directStart;
  for (const k of ['bgm', 'sfx'] as const) p.settings[k] = Math.min(1, num(p.settings[k], base.settings[k]));
  return p;
}
const ownsSkinIn = (p: Profile, id: string) => p.skins.includes(id) || (id === 'tidal' && p.skins.includes('pixel'));

// 저장 문자열 → 프로필. 못 읽으면 null
function parse(raw: string | null, p: Profile): Profile | null {
  if (!raw) return null;
  try {
    const d = JSON.parse(raw);
    if (!d || typeof d !== 'object' || Array.isArray(d)) return null;
    // 이전 버전은 쓴 횟수만으로 레벨이 올랐다. 그때 오른 레벨은 그대로 둔다
    if (!d.cardLv && d.cardXp) d.cardLv = Object.fromEntries(Object.entries(d.cardXp as Record<string, number>).map(([k, xp]) => [k, cardLevel(xp)]));
    if (d.skin === 'pixel' && skinById('pixel').hidden) d.skin = 'tidal';
    return sanitize({ ...p, ...d, settings: { ...p.settings, ...obj(d.settings, {}) }, totals: { ...p.totals, ...obj(d.totals, {}) }, daily: { ...p.daily, ...obj(d.daily, {}) },
      streak: { ...p.streak, ...obj(d.streak, {}) }, login: { ...p.login, ...obj(d.login, {}) }, weekly: { ...p.weekly, ...obj(d.weekly, {}) } }, p);
  } catch { return null; }
}

function load(): Profile {
  const p = fresh();
  try {
    const raw = localStorage.getItem(KEY);
    const main = parse(raw, p);
    if (main) return main;
    // 본 저장이 깨졌으면(쓰다가 앱이 꺼지는 등) 백업에서 되살리고, 본 저장도 바로 고쳐 둔다
    const bak = parse(localStorage.getItem(BACKUP), p);
    if (bak) { localStorage.setItem(KEY, JSON.stringify(bak)); return bak; }
    if (raw) return p;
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

let lastBackupAt = 0;
let cloudSaveHook: (() => void) | null = null;
export function setCloudSaveHook(fn: () => void) { cloudSaveHook = fn; }

export function save(opts: { skipCloud?: boolean } = {}) {
  try {
    const raw = JSON.stringify(profile);
    localStorage.setItem(KEY, raw);
    // 백업은 1분에 한 번만 (저장이 잦아서). 첫 저장은 바로
    const now = Date.now();
    if (now - lastBackupAt > 60_000) { localStorage.setItem(BACKUP, raw); lastBackupAt = now; }
  } catch { /* 저장소 사용 불가 */ }
  if (!opts.skipCloud) cloudSaveHook?.();
}

// 클라우드 저장용 스냅샷 (미전송 순위표 큐 제외, firestore.rules 스키마에 맞춘 엄격한 정리)
const clampInt = (v: unknown, d: number, min: number, max: number) => {
  const n = typeof v === 'number' && Number.isFinite(v) ? Math.floor(v) : d;
  return Math.max(min, Math.min(max, n));
};
const capEntries = <T>(m: Record<string, T>, max: number): Record<string, T> => {
  const entries = Object.entries(m);
  return entries.length <= max ? m : Object.fromEntries(entries.slice(0, max));
};
export function exportProfileData(): Profile {
  const base = fresh();
  const s = sanitize(JSON.parse(JSON.stringify({ ...profile, rankPending: [] })) as Profile, base);
  const skins = s.skins.map((x) => String(x).slice(0, 32)).filter((x) => x.length > 0).slice(0, 50);
  if (!skins.length) skins.push('classic');
  const skin = skins.includes(s.skin) ? s.skin : skins[0];
  const m = s.missions;
  const missions: MissionState = {
    date: String(m.date ?? '').slice(0, 16),
    progress: Array.isArray(m.progress) ? m.progress.slice(0, 10) : [0, 0, 0],
    claimed: Array.isArray(m.claimed) ? m.claimed.slice(0, 10).map(Boolean) : [false, false, false],
    bonus: Boolean(m.bonus),
  };
  if (Array.isArray(m.ids)) missions.ids = m.ids.slice(0, 10).map((x) => String(x));
  return {
    v: 1,
    best: clampInt(s.best, 0, 0, 100_000_000),
    coins: clampInt(s.coins, 0, 0, 100_000_000),
    skins,
    skin,
    settings: {
      bgm: Math.max(0, Math.min(1, num(s.settings.bgm, base.settings.bgm))),
      sfx: Math.max(0, Math.min(1, num(s.settings.sfx, base.settings.sfx))),
      vibrate: Boolean(s.settings.vibrate),
      reduceMotion: Boolean(s.settings.reduceMotion),
      lang: String(s.settings.lang || 'en').slice(0, 16),
      lefty: Boolean(s.settings.lefty),
      colorblind: Boolean(s.settings.colorblind),
      lowSpec: Boolean(s.settings.lowSpec),
      directStart: Boolean(s.settings.directStart),
    },
    achievements: capEntries(s.achievements, 100),
    totals: {
      games: num(s.totals.games, 0), lines: num(s.totals.lines, 0), bombs: num(s.totals.bombs, 0),
      shatter: num(s.totals.shatter, 0), cards: num(s.totals.cards, 0), overloads: num(s.totals.overloads, 0),
      fevers: num(s.totals.fevers, 0), chests: num(s.totals.chests, 0), prisms: num(s.totals.prisms, 0),
      allClears: num(s.totals.allClears, 0), ice: num(s.totals.ice, 0), stones: num(s.totals.stones, 0),
      defused: num(s.totals.defused, 0), bosses: num(s.totals.bosses, 0), maxCombo: num(s.totals.maxCombo, 0),
      maxChain: num(s.totals.maxChain, 0), bestHit: num(s.totals.bestHit, 0), playMs: num(s.totals.playMs, 0),
    },
    daily: {
      date: String(s.daily?.date ?? '').slice(0, 16),
      best: clampInt(s.daily?.best, 0, 0, 100_000_000),
      plays: clampInt(s.daily?.plays, 0, 0, 1_000_000),
      rewarded: Boolean(s.daily?.rewarded),
    },
    streak: {
      last: String(s.streak?.last ?? '').slice(0, 16),
      count: clampInt(s.streak?.count, 0, 0, 100_000),
    },
    tutorialDone: Boolean(s.tutorialDone),
    menuTourStep: s.menuTourStep === null || s.menuTourStep === undefined ? null : clampInt(s.menuTourStep, -1, -1, 100),
    langChosen: Boolean(s.langChosen),
    accountChosen: Boolean(s.accountChosen),
    removeAds: Boolean(s.removeAds),
    gamesSinceAd: clampInt(s.gamesSinceAd, 0, 0, 1_000_000),
    stageGamesSinceAd: clampInt(s.stageGamesSinceAd, 0, 0, 1_000_000),
    rankId: String(s.rankId ?? '').slice(0, 128),
    nick: String(s.nick ?? '').slice(0, 32),
    rankPending: [],
    cardXp: capEntries(s.cardXp, 100),
    cardLv: capEntries(s.cardLv, 100),
    timeBest: clampInt(s.timeBest, 0, 0, 100_000_000),
    missions,
    stages: capEntries(s.stages, 500),
    chapters: s.chapters.slice(0, 50),
    login: {
      last: String(s.login?.last ?? '').slice(0, 16),
      day: clampInt(s.login?.day, 0, 0, 365),
      total: clampInt(s.login?.total, 0, 0, 100_000),
    },
    weekly: {
      week: String(s.weekly?.week ?? '').slice(0, 16),
      best: clampInt(s.weekly?.best, 0, 0, 100_000_000),
      plays: clampInt(s.weekly?.plays, 0, 0, 1_000_000),
      rewarded: Boolean(s.weekly?.rewarded),
    },
    zenBest: clampInt(s.zenBest, 0, 0, 100_000_000),
    title: String(s.title ?? '').slice(0, 64),
    rated: Boolean(s.rated),
    ratePromptedAt: clampInt(s.ratePromptedAt, 0, 0, Number.MAX_SAFE_INTEGER),
    perfTipShown: Boolean(s.perfTipShown),
    iapTx: s.iapTx.slice(0, 50),
    cloudUpdatedAt: clampInt(s.cloudUpdatedAt, 0, 0, Number.MAX_SAFE_INTEGER),
  };
}

// 구글 클라우드에서 불러온 프로필을 현재 기기에 적용한다
export function applyProfileData(raw: unknown): boolean {
  let str: string;
  try { str = typeof raw === 'string' ? raw : JSON.stringify(raw); } catch { return false; }
  const next = parse(str, fresh());
  if (!next) return false;
  Object.assign(profile, next, { langChosen: true, accountChosen: true });
  lastBackupAt = 0;
  clearSavedRun();
  save({ skipCloud: true });
  return true;
}

// 오늘 날짜가 바뀌었으면 데일리 기록을 새로 시작.
// 기록 날짜가 오늘보다 뒤면(기기 날짜를 되돌림) 그 기록을 그대로 둔다: 날짜를 오가며 하루 보상을 여러 번 받지 못하게
export function dailyToday() {
  const today = todayKey();
  if (profile.daily.date < today) profile.daily = { date: today, best: 0, plays: 0, rewarded: false };
  return profile.daily;
}

export function addCoins(n: number) {
  profile.coins = Math.max(0, profile.coins + Math.round(n));
  save();
}

export function resetProfile() {
  clearSavedRun();
  Object.assign(profile, fresh());
  save();
}
