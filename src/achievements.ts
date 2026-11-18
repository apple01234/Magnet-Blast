// 업적: 누적 통계(지난 판들 + 지금 판)와 이번 판 기록으로 판정, 달성 시 코인 보상
import { t, type Key } from './i18n';
import { profile, save, addCoins, type Totals } from './save';
import type { RunStats } from './logic';

export interface Ctx { totals: Totals; run: RunStats; score: number; dailyDone: boolean; streak: number; skins: number }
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
];

export function ctxFrom(run: RunStats, score: number, dailyDone = false): Ctx {
  const t = profile.totals;
  return {
    totals: { games: t.games, lines: t.lines + run.lines, bombs: t.bombs + run.bombs, shatter: t.shatter + run.shatter, cards: t.cards + run.cards, overloads: t.overloads + run.overloads },
    run, score, dailyDone, streak: profile.streak.count, skins: profile.skins.length,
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
