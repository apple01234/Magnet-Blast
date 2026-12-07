// 오늘의 미션: 날짜마다 정해지는 미션 3개. 판이 끝날 때 진행도가 오르고, 채우면 바로 코인. 셋 다 채우면 보너스
import { hashSeed, mulberry32, todayKey } from './rng';
import { profile, save, addCoins } from './save';
import { t, type Key } from './i18n';
import { fmt } from './ui';
import type { Mode, RunStats } from './logic';

// run: 이번 판 전체 기록, delta: 이어하기 전에 이미 반영한 몫을 뺀 기록, first: 이 판을 처음 반영하는지
export interface RunEnd { mode: Mode; score: number; run: RunStats; delta: RunStats; first: boolean; won?: boolean }
export interface Mission { id: string; goal: number; reward: number; gain: (r: RunEnd) => number; best?: boolean } // best: 한 판 최고 기록으로 센다

export const MISSIONS: Mission[] = [
  { id: 'games', goal: 3, reward: 40, gain: (r) => (r.first ? 1 : 0) },
  { id: 'lines', goal: 25, reward: 50, gain: (r) => r.delta.lines },
  { id: 'combo', goal: 4, reward: 50, gain: (r) => r.run.maxCombo, best: true },
  { id: 'score', goal: 3000, reward: 50, gain: (r) => r.score, best: true },
  { id: 'bombs', goal: 3, reward: 50, gain: (r) => r.delta.bombs },
  { id: 'shatter', goal: 6, reward: 50, gain: (r) => r.delta.shatter },
  { id: 'cards', goal: 6, reward: 40, gain: (r) => r.delta.cards },
  { id: 'fever', goal: 2, reward: 60, gain: (r) => r.delta.fevers },
  { id: 'chest', goal: 2, reward: 60, gain: (r) => r.delta.chests },
  { id: 'time', goal: 1, reward: 40, gain: (r) => (r.first && r.mode === 'time' ? 1 : 0) },
  { id: 'daily', goal: 1, reward: 40, gain: (r) => (r.first && r.mode === 'daily' ? 1 : 0) },
  { id: 'allclear', goal: 1, reward: 80, gain: (r) => r.delta.allClears },
  { id: 'prism', goal: 1, reward: 50, gain: (r) => r.delta.prisms },
  { id: 'combo6', goal: 6, reward: 70, gain: (r) => r.run.maxCombo, best: true },
  { id: 'chain', goal: 3, reward: 50, gain: (r) => r.run.maxChain, best: true },
  { id: 'turns', goal: 60, reward: 40, gain: (r) => r.delta.turns },
  { id: 'score8k', goal: 8000, reward: 70, gain: (r) => r.score, best: true },
  { id: 'timeLines', goal: 15, reward: 60, gain: (r) => (r.mode === 'time' ? r.delta.lines : 0) },
  { id: 'ice', goal: 10, reward: 50, gain: (r) => r.delta.ice },
  { id: 'stones', goal: 4, reward: 60, gain: (r) => r.delta.stones },
  { id: 'stage', goal: 2, reward: 50, gain: (r) => (r.first && r.mode === 'stage' && r.won ? 1 : 0) },
];
const LEGACY = 11; // 미션 날짜별 고정(ids)이 생기기 전 목록 길이
export const MISSION_BONUS = 100;

// 오늘의 미션 3개 (모두에게 같다)
// 그날 이미 정해 둔 ids 가 있으면 그대로 쓴다. 예전 저장(ids 없음)의 오늘 진행도는 예전 목록으로 뽑은 미션이다
export function todayMissions(day = todayKey()): Mission[] {
  const st = profile.missions;
  if (st.date >= day) { // 기록 날짜가 오늘보다 뒤면(기기 날짜를 되돌림) 그날 미션과 진행을 그대로 쓴다
    const kept = (st.ids ?? []).map((id) => MISSIONS.find((m) => m.id === id));
    if (kept.length === 3 && kept.every(Boolean)) return kept as Mission[];
    if (!st.ids) return pick(day, LEGACY);
  }
  return pick(day, MISSIONS.length);
}

function pick(day: string, count: number): Mission[] {
  const rng = mulberry32(hashSeed('missions:' + day));
  const idx = MISSIONS.slice(0, count).map((_, i) => i);
  for (let i = idx.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [idx[i], idx[j]] = [idx[j], idx[i]]; }
  return idx.slice(0, 3).map((i) => MISSIONS[i]);
}

export function missionState() {
  const today = todayKey();
  if (profile.missions.date < today) profile.missions = { date: today, progress: [0, 0, 0], claimed: [false, false, false], bonus: false, ids: pick(today, MISSIONS.length).map((m) => m.id) };
  if (!profile.missions.ids) profile.missions.ids = todayMissions(today).map((m) => m.id);
  return profile.missions;
}

export const missionText = (m: Mission) => t(`mis.${m.id}` as Key, { n: fmt(m.goal) });
export const missionsDone = () => missionState().claimed.filter(Boolean).length;

// 판 기록을 반영하고 새로 채운 미션과 보너스 여부를 돌려준다 (보상은 여기서 지급)
export function recordRun(r: RunEnd): { done: Mission[]; bonus: boolean } {
  const st = missionState();
  const done: Mission[] = [];
  todayMissions().forEach((m, i) => {
    if (st.claimed[i]) return;
    const g = m.gain(r);
    st.progress[i] = m.best ? Math.max(st.progress[i], g) : st.progress[i] + g;
    if (st.progress[i] < m.goal) return;
    st.progress[i] = m.goal;
    st.claimed[i] = true;
    addCoins(m.reward);
    done.push(m);
  });
  let bonus = false;
  if (!st.bonus && st.claimed.every(Boolean)) { st.bonus = true; bonus = true; addCoins(MISSION_BONUS); }
  save();
  return { done, bonus };
}
