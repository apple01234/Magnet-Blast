// 주간 도전: 매주 월요일에 규칙이 바뀌는 판. 같은 주에는 누구나 같은 블록 순서로 시작한다
import { hashSeed } from './rng';

export type WeeklyId = 'magnets' | 'giant' | 'ice' | 'nocard' | 'sprint';
export interface WeeklyRule {
  id: WeeklyId;
  mag?: number; // 새 블록 칸이 자석일 확률
  minCells?: number; // 이 칸 수 이상인 블록만 나온다
  ice?: number; // 새 블록 칸이 얼음일 확률
  noCards?: boolean;
  pieces?: number; // 놓을 수 있는 블록 수
}

export const WEEKLY_RULES: WeeklyRule[] = [
  { id: 'magnets', mag: 0.85 },
  { id: 'giant', minCells: 4 },
  { id: 'ice', ice: 0.3 },
  { id: 'nocard', noCards: true },
  { id: 'sprint', pieces: 30 },
];
export const WEEKLY_REWARD = 100; // 그 주 처음 끝낸 판

// ISO 주차: 2026-W47
export function weekKey(d = new Date()) {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const day = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - day);
  const y0 = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  const w = Math.ceil(((t.getTime() - y0.getTime()) / 86400000 + 1) / 7);
  return `${t.getUTCFullYear()}-W${String(w).padStart(2, '0')}`;
}

export function thisWeek(d = new Date()) {
  const key = weekKey(d);
  const n = hashSeed('week:' + key);
  return { key, seed: n, rule: WEEKLY_RULES[n % WEEKLY_RULES.length] };
}
