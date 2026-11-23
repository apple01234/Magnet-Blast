// 온라인 순위표 (api/rpc.ts 호출). 서버 규칙은 db/schema.sql 참고
// 로그인 없이 기기마다 무작위 값(rankId)으로 구분한다. 앱을 지우면 새 플레이어가 된다
import { RANKING } from './config';
import { profile, save, type PendingScore } from './save';

export type Board = 'daily' | 'weekly' | 'all' | 'time';
export interface RankInfo { rank: number; total: number; best: number; period: string }
export interface SubmitResult { nick: string; daily?: RankInfo; weekly?: RankInfo; all?: RankInfo; time?: RankInfo }
export type ScoreSubmission = { status: 'sent'; result: SubmitResult } | { status: 'empty' | 'queued' | 'rejected' };
export interface BoardRow { rank: number; nick: string; score: number; me: boolean }
export interface BoardData { board: Board; period: string; total: number; top: BoardRow[]; me: (RankInfo & { nick: string }) | null }

const ADJ = ['Swift', 'Lucky', 'Brave', 'Mighty', 'Clever', 'Cosmic', 'Zappy', 'Happy', 'Turbo', 'Sunny', 'Rapid', 'Bold', 'Jolly', 'Shiny', 'Polar', 'Fuzzy'];
const NOUN = ['Magnet', 'Blaster', 'Spark', 'Volt', 'Comet', 'Block', 'Coil', 'Atom', 'Bolt', 'Rocket', 'Pixel', 'Pole'];
const pick = <T>(a: T[]) => a[Math.floor(Math.random() * a.length)];

// 처음 쓸 때 나를 구분하는 값과 무작위 이름을 정한다 (이름은 순위표 화면에서 바꿀 수 있다)
function me() {
  if (!/^[0-9a-f]{32}$/.test(profile.rankId)) {
    const b = new Uint8Array(16);
    crypto.getRandomValues(b);
    profile.rankId = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
  }
  if (!profile.nick) profile.nick = pick(ADJ) + pick(NOUN) + String(10 + Math.floor(Math.random() * 90));
  save();
  return { secret: profile.rankId, nick: profile.nick };
}
export const myNick = () => me().nick;

export class RankError extends Error {}

async function rpc<T>(fn: string, body: object): Promise<T> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 8000);
  try {
    const r = await fetch(`${RANKING.url}?fn=${fn}`, {
      method: 'POST', signal: ctl.signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = await r.json().catch(() => null);
    if (!r.ok) {
      const message = data?.message || String(r.status);
      if (r.status >= 500 || r.status === 429 || message === 'rate_limited') throw new Error(message);
      throw new RankError(message);
    }
    if (!data) throw new Error('missing_rank_response');
    return data as T;
  } finally {
    clearTimeout(timer);
  }
}

const send = async (p: PendingScore) => {
  const { secret, nick } = me();
  const r = await rpc<SubmitResult>('submit_score', {
    p_secret: secret, p_nick: nick, p_mode: p.mode, p_score: p.score, p_turns: p.turns, p_seconds: p.seconds, p_day: p.day ?? null,
  });
  // 이름은 겹칠 수 없어서, 처음 낼 때 이미 있는 이름이면 서버가 뒤에 번호를 붙인다. 그 이름으로 맞춘다
  if (r?.nick && r.nick !== profile.nick) { profile.nick = r.nick; save(); }
  return r;
};

// 판이 끝나면 점수를 보낸다. 연결이 안 되면 저장해 두었다가 나중에 다시 보낸다 (서버는 최고 점수만 남김)
export async function submitScore(p: PendingScore): Promise<ScoreSubmission> {
  if (p.score <= 0) return { status: 'empty' };
  try {
    return { status: 'sent', result: await send(p) };
  } catch (e) {
    if (e instanceof RankError) return { status: 'rejected' };
    profile.rankPending = [...profile.rankPending, p].sort((a, b) => b.score - a.score).slice(0, 10);
    save();
    return { status: 'queued' };
  }
}

// 못 보낸 점수를 다시 보낸다 (타이틀 화면을 열 때)
let flushing = false;
export async function flushPending() {
  if (flushing || !profile.rankPending.length) return;
  flushing = true;
  try {
    while (profile.rankPending.length) {
      const p = profile.rankPending[0];
      try { await send(p); } catch (e) { if (!(e instanceof RankError)) break; } // 연결 문제면 다음에, 거절이면 버린다
      profile.rankPending = profile.rankPending.filter((score) => score !== p);
      save();
    }
  } finally {
    flushing = false;
  }
}

export function getBoard(board: Board, day?: string, limit = 15) {
  return rpc<BoardData>('get_leaderboard', { p_board: board, p_day: day ?? null, p_secret: me().secret, p_limit: limit });
}

// 이름 바꾸기. 'ok' | 'bad' (쓸 수 없는 이름) | 'taken' (다른 사람이 쓰는 이름) | 'offline'
export async function setNick(nick: string): Promise<'ok' | 'bad' | 'taken' | 'offline'> {
  try {
    const r = await rpc<{ nick: string }>('set_nickname', { p_secret: me().secret, p_nick: nick });
    profile.nick = r.nick;
    save();
    return 'ok';
  } catch (e) {
    if (!(e instanceof RankError)) return 'offline';
    return e.message === 'nick_taken' ? 'taken' : 'bad';
  }
}
