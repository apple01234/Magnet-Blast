// 업적: 누적 통계(지난 판들 + 지금 판)와 이번 판 기록으로 판정, 달성 시 코인 보상
import { profile, save, addCoins, type Totals } from './save';
import type { RunStats } from './logic';

export interface Ctx { totals: Totals; run: RunStats; score: number; dailyDone: boolean; streak: number; skins: number }
export interface Achievement { id: string; name: string; desc: string; reward: number; test: (c: Ctx) => boolean }

export const ACHIEVEMENTS: Achievement[] = [
  { id: 'first_line', name: '첫 줄', desc: '줄을 처음으로 지우기', reward: 20, test: (c) => c.totals.lines >= 1 },
  { id: 'combo3', name: '연쇄 반응', desc: '한 판에서 콤보 3 달성', reward: 30, test: (c) => c.run.maxCombo >= 3 },
  { id: 'combo6', name: '멈출 수 없어', desc: '한 판에서 콤보 6 달성', reward: 100, test: (c) => c.run.maxCombo >= 6 },
  { id: 'first_bomb', name: 'N과 S의 만남', desc: '슈퍼 자석 폭탄 터뜨리기', reward: 30, test: (c) => c.totals.bombs >= 1 },
  { id: 'bombs50', name: '폭탄 전문가', desc: '슈퍼 자석 폭탄 누적 50회', reward: 150, test: (c) => c.totals.bombs >= 50 },
  { id: 'overload', name: 'MAGNETIC OVERLOAD', desc: '한 턴에 폭탄 4회 이상', reward: 100, test: (c) => c.totals.overloads >= 1 },
  { id: 'shatter20', name: '장외 홈런', desc: '판 밖 파괴 누적 20회', reward: 80, test: (c) => c.totals.shatter >= 20 },
  { id: 'score1k', name: '워밍업', desc: '한 판 1,000점', reward: 30, test: (c) => c.score >= 1000 },
  { id: 'score5k', name: '자석 장인', desc: '한 판 5,000점', reward: 100, test: (c) => c.score >= 5000 },
  { id: 'score15k', name: '자기장의 지배자', desc: '한 판 15,000점', reward: 250, test: (c) => c.score >= 15000 },
  { id: 'cards30', name: '카드 수집가', desc: '파워 카드 누적 30장 사용', reward: 80, test: (c) => c.totals.cards >= 30 },
  { id: 'daily1', name: '오늘의 도전', desc: '데일리 챌린지 완료', reward: 50, test: (c) => c.dailyDone },
  { id: 'daily7', name: '개근상', desc: '데일리 챌린지 7일 연속', reward: 300, test: (c) => c.streak >= 7 },
  { id: 'skin', name: '새 옷', desc: '상점에서 스킨 구매', reward: 50, test: (c) => c.skins >= 2 },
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
