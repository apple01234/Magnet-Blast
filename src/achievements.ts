// 업적: 누적 통계(지난 판들 + 지금 판)와 이번 판 기록으로 판정, 달성 시 코인 보상
import { t, type Key } from './i18n';
import { profile, save, addCoins, type Totals } from './save';
import type { Mode, RunStats } from './logic';

// mode: 이번 판 모드 (판 밖에서 확인할 때는 없음), cardLv: 가장 높은 카드 레벨, stars: 스테이지 별 합계
export interface Ctx { totals: Totals; run: RunStats; score: number; dailyDone: boolean; streak: number; skins: number; mode?: Mode; cardLv: number; stars: number }
export interface Achievement { id: string; reward: number; test: (c: Ctx) => boolean } // 이름·설명은 i18n 의 ach.<id>.n / .d

export const ACHIEVEMENTS: Achievement[] = [
  { id: 'first_line', reward: 20, test: (c) => c.totals.lines >= 1 },
  { id: 'combo3', reward: 30, test: (c) => c.run.maxCombo >= 3 },
  { id: 'combo6', reward: 100, test: (c) => c.run.maxCombo >= 6 },
  { id: 'first_bomb', reward: 30, test: (c) => c.totals.bombs >= 1 },
  { id: 'bombs50', reward: 150, test: (c) => c.totals.bombs >= 50 },
  { id: 'overload', reward: 100, test: (c) => c.totals.overloads >= 1 },
  { id: 'shatter20', reward: 80, test: (c) => c.totals.shatter >= 20 },
  { id: 'score1k', reward: 30, test: (c) => c.score >= 1000 },
  { id: 'score5k', reward: 100, test: (c) => c.score >= 5000 },
  { id: 'score15k', reward: 250, test: (c) => c.score >= 15000 },
  { id: 'cards30', reward: 80, test: (c) => c.totals.cards >= 30 },
  { id: 'daily1', reward: 50, test: (c) => c.dailyDone },
  { id: 'daily7', reward: 300, test: (c) => c.streak >= 7 },
  { id: 'skin', reward: 50, test: (c) => c.skins >= 2 },
  { id: 'fever_first', reward: 30, test: (c) => c.totals.fevers >= 1 },
  { id: 'chest10', reward: 80, test: (c) => c.totals.chests >= 10 },
  { id: 'prism5', reward: 100, test: (c) => c.totals.prisms >= 5 },
  { id: 'allclear', reward: 150, test: (c) => c.totals.allClears >= 1 },
  { id: 'combo10', reward: 250, test: (c) => c.run.maxCombo >= 10 },
  { id: 'score30k', reward: 500, test: (c) => c.score >= 30000 },
  { id: 'time10k', reward: 200, test: (c) => c.mode === 'time' && c.score >= 10000 },
  { id: 'games100', reward: 300, test: (c) => c.totals.games >= 100 },
  { id: 'card_lv10', reward: 300, test: (c) => c.cardLv >= 10 },
  { id: 'stars30', reward: 200, test: (c) => c.stars >= 30 },
];

// 스테이지 별 합계 (스테이지 기록이 없는 저장도 0)
function stageStars(): number {
  const st = (profile as unknown as { stages?: Record<string, unknown> }).stages;
  return st ? Object.values(st).reduce<number>((a, n) => a + (Number(typeof n === 'object' && n ? (n as { stars?: number }).stars : n) || 0), 0) : 0;
}

export function ctxFrom(run: RunStats, score: number, dailyDone = false, mode?: Mode): Ctx {
  const t = profile.totals;
  return {
    totals: {
      games: t.games, lines: t.lines + run.lines, bombs: t.bombs + run.bombs, shatter: t.shatter + run.shatter, cards: t.cards + run.cards, overloads: t.overloads + run.overloads,
      fevers: t.fevers + run.fevers, chests: t.chests + run.chests, prisms: t.prisms + run.prisms, allClears: t.allClears + run.allClears,
    },
    run, score, dailyDone, streak: profile.streak.count, skins: profile.skins.length, mode,
    cardLv: Math.max(1, ...Object.values(profile.cardLv)), stars: stageStars(),
  };
}

// 새로 달성한 업적을 기록하고 보상을 지급한 뒤 목록을 돌려준다
export function checkAchievements(c: Ctx): Achievement[] {
  const got: Achievement[] = [];
  for (const a of ACHIEVEMENTS) {
    if (profile.achievements[a.id] || !a.test(c)) continue;
    profile.achievements[a.id] = Date.now();
    got.push(a);
    addCoins(a.reward);
  }
  if (got.length) save();
  return got;
}

export const achName = (a: Achievement) => t(`ach.${a.id}.n` as Key);
export const achDesc = (a: Achievement) => t(`ach.${a.id}.d` as Key);
