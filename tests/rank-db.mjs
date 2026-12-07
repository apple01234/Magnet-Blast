// 순위표 서버 테스트: db/schema.sql 과 api/rpc.ts 를 실제 Postgres(PGlite, 메모리)에 올려 규칙을 확인한다
// node tests/rank-db.mjs
import assert from 'node:assert';
import { createHash } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { applySchema, seed } from '../scripts/db-lib.mjs';
import { handle, overLimit, IP_LIMIT } from '../api/rpc.ts';

const db = new PGlite();
const q = (sql, params) => (params ? db.query(sql, params) : db.exec(sql).then((rs) => rs[rs.length - 1]));
await applySchema(q);
await applySchema(q); // 배포마다 다시 돌려도 괜찮아야 한다
console.log('  ✓ 스키마 적용 (두 번 돌려도 됨)');

// 이전 서버(Supabase)에서 옮겨 온 기록: 해시가 같은 방식이어야 기존 플레이어가 그대로 이어진다
const oldSecret = 'a'.repeat(32);
const oldHash = createHash('sha256').update(oldSecret).digest('hex');
const week = (await q("select to_char(now() at time zone 'utc', 'IYYY-\"W\"IW') as w", [])).rows[0].w;
assert.strictEqual(await seed(q, {
  players: [[5, oldHash, 'OldTimer', '2026-11-19T13:59:48Z']],
  scores: [['all', 'all', 5, 4200, '2026-11-19T14:00:00Z'], ['weekly', week, 5, 4200, '2026-11-19T14:00:00Z']],
}), '기록 옮김: 플레이어 1명, 점수 2개');
assert.match(await seed(q, { players: [], scores: [] }), /건너뜀/);
console.log('  ✓ 이전 기록 옮기기 (한 번만)');

const call = async (fn, body, method = 'POST') => {
  const res = await handle(new Request(`https://x.test/api/rpc?fn=${fn}`, method === 'POST' ? { method, body: JSON.stringify(body) } : { method }), q);
  return { status: res.status, cors: res.headers.get('access-control-allow-origin'), body: res.status === 204 ? null : await res.json() };
};
const A = 'b'.repeat(32), B = 'c'.repeat(32);
const today = new Date().toISOString().slice(0, 10);

let r = await call('get_leaderboard', { p_board: 'all', p_secret: oldSecret, p_limit: 10 });
assert.strictEqual(r.status, 200);
assert.deepStrictEqual(r.body.me && [r.body.me.nick, r.body.me.rank, r.body.me.best], ['OldTimer', 1, 4200], JSON.stringify(r.body));
console.log('  ✓ 옮겨 온 플레이어가 같은 비밀값으로 이어짐');

r = await call('submit_score', { p_secret: A, p_nick: 'Magnet', p_mode: 'normal', p_score: 3573, p_turns: 26, p_seconds: 0 });
assert.deepStrictEqual([r.status, r.body.message], [400, 'implausible'], '플레이 시간이 0으로 잘못 전송된 점수는 거절');
r = await call('submit_score', { p_secret: A, p_nick: 'Magnet', p_mode: 'normal', p_score: 5000, p_turns: 100, p_seconds: 200 });
assert.strictEqual(r.status, 200, JSON.stringify(r.body));
assert.strictEqual(r.body.nick, 'Magnet');
assert.strictEqual(r.body.all.rank, 1);
assert.strictEqual(r.body.all.total, 2);
r = await call('submit_score', { p_secret: B, p_nick: 'magnet', p_mode: 'normal', p_score: 100, p_turns: 10, p_seconds: 20 });
assert.strictEqual(r.body.nick, 'magnet2', '처음 이름이 겹치면 번호');
assert.strictEqual(r.body.weekly.rank, 3);
console.log('  ✓ 점수 제출, 순위, 겹친 이름은 번호');

r = await call('set_nickname', { p_secret: B, p_nick: 'OLDTIMER' });
assert.deepStrictEqual([r.status, r.body.message], [400, 'nick_taken']);
r = await call('set_nickname', { p_secret: B, p_nick: 'fu ck you' });
assert.deepStrictEqual([r.status, r.body.message], [400, 'bad_nick']);
r = await call('set_nickname', { p_secret: B, p_nick: 'Polar' });
assert.deepStrictEqual([r.status, r.body.nick], [200, 'Polar']);
console.log('  ✓ 이름 바꾸기 (중복·금지어 거절)');

r = await call('submit_score', { p_secret: A, p_nick: 'Magnet', p_mode: 'normal', p_score: 999999, p_turns: 3, p_seconds: 5 });
assert.deepStrictEqual([r.status, r.body.message], [400, 'implausible']);
r = await call('submit_score', { p_secret: A, p_nick: 'Magnet', p_mode: 'daily', p_score: 800, p_turns: 40, p_seconds: 60, p_day: today });
assert.strictEqual(r.body.daily.rank, 1);
r = await call('submit_score', { p_secret: A, p_nick: 'Magnet', p_mode: 'daily', p_score: 800, p_turns: 40, p_seconds: 60, p_day: '2020-01-01' });
assert.deepStrictEqual([r.status, r.body.message], [400, 'bad_day']);
r = await call('submit_score', { p_secret: A, p_nick: 'Magnet', p_mode: 'time', p_score: 3000, p_turns: 50, p_seconds: 60 });
assert.strictEqual(r.body.time.rank, 1);
r = await call('get_leaderboard', { p_board: 'daily', p_day: today, p_secret: A });
assert.deepStrictEqual(r.body.top.map((x) => [x.nick, x.score, x.me]), [['Magnet', 800, true]]);
console.log('  ✓ 말이 안 되는 점수·날짜 거절, 일일 도전·타임어택');

const normal = (secret, score) => call('submit_score', { p_secret: secret, p_nick: 'Test', p_mode: 'normal', p_score: score, p_turns: 20, p_seconds: 15 });
assert.equal((await normal(A, 12000)).body.all.best, 12000);
assert.equal((await normal(A, 1000)).body.all.best, 12000);
assert.equal((await normal(A, 12000)).body.all.best, 12000);
assert.equal((await normal(B, 12000)).body.all.best, 12000);
await q("update public.scores set updated_at = '2026-11-23T12:00:00Z' where board = 'all' and score = 12000", []);
const tie = (await call('get_leaderboard', { p_board: 'all', p_secret: B })).body;
assert.deepEqual(tie.top.slice(0, 2).map(row => [row.nick, row.rank]), [['Magnet', 1], ['Polar', 2]]);
assert.equal(tie.me.rank, 2);
console.log('  ✓ 낮거나 같은 기록은 덮어쓰지 않고 동점에서도 내 순위와 목록 순서가 일치');

r = await call('get_leaderboard', null, 'OPTIONS');
assert.deepStrictEqual([r.status, r.cors], [204, '*']);
assert.strictEqual((await call('drop_tables', {})).status, 404);
assert.strictEqual((await call('get_leaderboard', { p_board: 'all', p_limit: { x: 1 } })).status, 400);
assert.strictEqual((await call('get_leaderboard', { p_board: 'all', p_limit: 'lots' })).status, 400);
assert.strictEqual((await call('get_leaderboard', { p_board: 'all' }, 'GET')).status, 405);
assert.strictEqual((await call('get_leaderboard', { p_board: 'nope' })).body.message, 'bad_board');
assert.strictEqual((await call('get_leaderboard', { p_board: 'all' })).cors, '*');
console.log('  ✓ API: 세 함수만, CORS, 잘못된 인자 거절');

// 이름 바꾸기도 점수 제출과 같은 시간당 횟수 제한에 든다
await q("update public.players set window_start = now(), window_count = 59 where nickname = 'Polar'", []);
r = await call('set_nickname', { p_secret: B, p_nick: 'PolarBear' });
assert.deepStrictEqual([r.status, r.body.nick], [200, 'PolarBear']);
r = await call('set_nickname', { p_secret: B, p_nick: 'PolarCub' });
assert.deepStrictEqual([r.status, r.body.message], [400, 'rate_limited']);
await q("update public.players set window_start = now() - interval '2 hours' where nickname = 'PolarBear'", []);
r = await call('set_nickname', { p_secret: B, p_nick: 'PolarCub' });
assert.deepStrictEqual([r.status, r.body.nick], [200, 'PolarCub']);
console.log('  ✓ 이름 바꾸기 횟수 제한 (1시간에 60번, 점수 제출과 합산)');

// IP 하나가 1분에 너무 많이 부르면 DB 까지 가지 않고 429
const ipCall = (ip) => handle(new Request('https://x.test/api/rpc?fn=get_leaderboard', { method: 'POST', headers: { 'x-forwarded-for': `${ip}, 10.0.0.1` }, body: JSON.stringify({ p_board: 'all' }) }), q);
for (let i = 0; i < IP_LIMIT; i++) assert.ok(!overLimit('198.51.100.7'));
assert.strictEqual((await ipCall('198.51.100.7')).status, 429);
assert.strictEqual((await ipCall('198.51.100.8')).status, 200);
assert.ok(!overLimit('198.51.100.7', Date.now() + 61_000), '1분이 지나면 다시 받는다');
console.log('  ✓ IP 별 요청 수 제한 (1분에 ' + IP_LIMIT + '번)');

console.log('순위표 서버 테스트 통과');
