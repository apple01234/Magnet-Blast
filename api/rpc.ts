// 온라인 순위표 API (Vercel Function). POST /api/rpc?fn=<함수> 에 JSON 인자를 보내면 DB 함수를 불러 결과를 돌려준다.
// 부를 수 있는 건 아래 세 함수뿐이고, 규칙(닉네임 검사, 말이 안 되는 점수 거르기, 횟수 제한)은 모두 db/schema.sql 안에 있다.
// DB 는 Vercel Marketplace 의 Neon Postgres (연결하면 DATABASE_URL 이 자동으로 들어온다)
import { Pool } from 'pg';

const FNS: Record<string, string[]> = {
  submit_score: ['p_secret', 'p_nick', 'p_mode', 'p_score', 'p_turns', 'p_seconds', 'p_day'],
  get_leaderboard: ['p_board', 'p_day', 'p_secret', 'p_limit'],
  set_nickname: ['p_secret', 'p_nick'],
};

// 앱(Capacitor 웹뷰)은 다른 출처에서 부르므로 CORS 를 연다. 쿠키·인증은 쓰지 않는다
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Max-Age': '86400',
};
const json = (status: number, body: unknown) => Response.json(body, { status, headers: { ...CORS, 'Cache-Control': 'no-store' } });

export type Query = (sql: string, params: unknown[]) => Promise<{ rows: { r: unknown }[] }>;

// IP 하나가 1분에 보낼 수 있는 요청 수 (함수 인스턴스마다 따로 센다. 무작위 비밀값으로 플레이어를 마구 만드는 요청을 줄인다)
// 학교·회사처럼 여러 명이 한 IP 를 쓰는 경우를 생각해 넉넉하게 둔다
export const IP_LIMIT = 300;
const hits = new Map<string, { start: number; n: number }>();
export function overLimit(ip: string, now = Date.now()) {
  if (!ip) return false;
  if (hits.size > 5000) for (const [k, v] of hits) if (now - v.start >= 60_000) hits.delete(k);
  const h = hits.get(ip);
  if (!h || now - h.start >= 60_000) { hits.set(ip, { start: now, n: 1 }); return false; }
  return ++h.n > IP_LIMIT;
}
const clientIp = (req: Request) => (req.headers.get('x-forwarded-for') ?? req.headers.get('x-real-ip') ?? '').split(',')[0].trim();

export async function handle(req: Request, query: Query): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (req.method !== 'POST') return json(405, { message: 'method_not_allowed' });
  if (overLimit(clientIp(req))) return json(429, { message: 'rate_limited' });
  const fn = new URL(req.url).searchParams.get('fn') ?? '';
  const names = FNS[fn];
  if (!names) return json(404, { message: 'unknown_function' });
  const text = await req.text();
  if (text.length > 4096) return json(413, { message: 'too_large' });
  let body: Record<string, unknown>;
  try { body = JSON.parse(text || '{}'); } catch { return json(400, { message: 'bad_json' }); }
  if (!body || typeof body !== 'object' || Array.isArray(body)) return json(400, { message: 'bad_json' });
  // 보낸 인자만 이름으로 넘긴다 (안 보낸 건 함수 기본값). 값은 숫자·문자열·null 만
  const args: string[] = [], params: unknown[] = [];
  for (const k of names) {
    const v = body[k];
    if (v === undefined) continue;
    if (v !== null && typeof v !== 'string' && typeof v !== 'number') return json(400, { message: 'bad_args' });
    params.push(v);
    args.push(`${k} => $${params.length}`);
  }
  try {
    const { rows } = await query(`select public.${fn}(${args.join(', ')}) as r`, params);
    return json(200, rows[0]?.r ?? null);
  } catch (e) {
    const err = e as { code?: string; message?: string };
    // 함수가 일부러 낸 거절(bad_nick, implausible …)은 그대로 알려 준다. 그 밖의 오류는 숨긴다
    if (err.code === '22023' || err.code === '22P02' || err.code === '22003') return json(400, { code: err.code, message: err.code === '22023' ? err.message : 'bad_args' });
    console.error('rpc', fn, err.code, err.message);
    return json(500, { message: 'server_error' });
  }
}

let pool: Pool | null = null;
export default {
  fetch(req: Request) {
    const url = process.env.DATABASE_URL || process.env.POSTGRES_URL;
    if (!url) return json(503, { message: 'not_configured' });
    if (!pool) {
      pool = new Pool({ connectionString: url, max: 3, idleTimeoutMillis: 10_000 });
      // 쉬고 있던 연결이 DB 쪽에서 끊기면(Neon 자동 일시 중지 등) Pool 이 'error' 를 낸다. 받지 않으면 함수가 통째로 죽는다
      pool.on('error', (e) => console.error('pg pool', e.message));
    }
    return handle(req, (sql, params) => pool!.query(sql, params));
  },
};
