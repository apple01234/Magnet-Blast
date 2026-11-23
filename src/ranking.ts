// 온라인 순위표 (api/rpc.ts 호출). 서버 규칙은 db/schema.sql 참고
// 로그인 없이 기기마다 무작위 값(rankId)으로 구분한다. 앱을 지우면 새 플레이어가 된다
import { Capacitor, CapacitorHttp } from '@capacitor/core';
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
  const url = `${RANKING.url}?fn=${fn}`;
  const headers = { 'Content-Type': 'application/json' };
  let status: number, data: unknown;
  if (Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android') {
    const response = await CapacitorHttp.post({
      url, headers, data: body, connectTimeout: 10000, readTimeout: 15000, responseType: 'json',
    });
    status = response.status;
    data = response.data;
    if (typeof data === 'string') {
      try { data = JSON.parse(data); } catch { data = null; }
    }
  } else {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 15000);
    try {
      const response = await fetch(url, { method: 'POST', signal: ctl.signal, headers, body: JSON.stringify(body) });
      status = response.status;
      data = await response.json().catch(() => null);
    } finally {
      clearTimeout(timer);
    }
  }
  if (status < 200 || status >= 300) {
    const message = (data as { message?: string } | null)?.message;
    if (status === 400 && message && message !== 'rate_limited') throw new RankError(message);
    throw new Error(message || String(status));
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('missing_rank_response');
  return data as T;
}

const send = async (p: PendingScore) => {
  const { secret, nick } = me();
  const r = await rpc<SubmitResult>('submit_score', {
    p_secret: secret, p_nick: nick, p_mode: p.mode, p_score: p.score, p_turns: p.turns, p_seconds: p.seconds, p_day: p.day ?? null,
  });
  // 이름은 겹칠 수 없어서, 처음 낼 때 이미 있는 이름이면 서버가 뒤에 번호를 붙인다. 그 이름으로 맞춘다
  if (typeof r.nick !== 'string' || (p.mode === 'daily' ? !r.daily : p.mode === 'time' ? !r.time : !r.weekly || !r.all)) {
    throw new Error('incomplete_rank_response');
  }
  if (r.nick !== profile.nick) { profile.nick = r.nick; save(); }
  return r;
};

// 기기에 먼저 남기면 요청 중 앱을 닫아도 다음 실행 때 다시 보낼 수 있다.
const inFlight = new WeakMap<PendingScore, Promise<ScoreSubmission>>();
const delivered = new WeakMap<PendingScore, ScoreSubmission>();

function deliver(p: PendingScore): Promise<ScoreSubmission> {
  const previous = inFlight.get(p);
  if (previous) return previous;
  const complete = (result: ScoreSubmission) => {
    delivered.set(p, result);
    profile.rankPending = profile.rankPending.filter((entry) => entry !== p);
    save();
    return result;
  };
  const request = send(p).then<ScoreSubmission, ScoreSubmission>(
    (result) => complete({ status: 'sent', result }),
    (error: unknown) => error instanceof RankError ? complete({ status: 'rejected' }) : { status: 'queued' },
  ).finally(() => inFlight.delete(p));
  inFlight.set(p, request);
  return request;
}

export async function submitScore(p: PendingScore): Promise<ScoreSubmission> {
  if (p.score <= 0) return { status: 'empty' };
  const result = delivered.get(p);
  if (result) return result;
  if (!profile.rankPending.includes(p)) {
    const rest = [...profile.rankPending].sort((a, b) => b.score - a.score).slice(0, 9);
    profile.rankPending = [...rest, p];
    save();
  }
  return deliver(p);
}

let flush: Promise<void> | null = null;
export function flushPending(): Promise<void> {
  if (flush) return flush;
  flush = (async () => {
    for (const pending of [...profile.rankPending].sort((a, b) => b.score - a.score)) {
      if (!profile.rankPending.includes(pending)) continue;
      if ((await deliver(pending)).status === 'queued') break;
    }
  })().finally(() => { flush = null; });
  return flush;
}

export async function getBoard(board: Board, day?: string, limit = 15) {
  const data = await rpc<BoardData>('get_leaderboard', { p_board: board, p_day: day ?? null, p_secret: me().secret, p_limit: limit });
  if (data.board !== board || !Array.isArray(data.top)) throw new Error('incomplete_rank_response');
  return data;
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
