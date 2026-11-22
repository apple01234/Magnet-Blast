// 순위표 DB 스키마 적용과 이전 기록 옮기기. q(sql, params) 는 pg 클라이언트든 테스트용 PGlite 든 상관없다
import { readFileSync } from 'node:fs';

export async function applySchema(q) {
  await q(readFileSync(new URL('../db/schema.sql', import.meta.url), 'utf8'));
}

// players: [[id, secret_hash(hex), nickname, created_at]], scores: [[board, period, player_id, score, updated_at]]
export async function seed(q, { players, scores }) {
  const { rows } = await q('select count(*)::int as n from public.players');
  if (rows[0].n > 0) return '기록이 이미 있어 옮기기 건너뜀';
  await q('begin');
  try {
    for (const [id, hash, nick, at] of players) {
      await q("insert into public.players (id, secret_hash, nickname, created_at) overriding system value values ($1, decode($2, 'hex'), $3, $4)", [id, hash, nick, at]);
    }
    for (const s of scores) await q('insert into public.scores (board, period, player_id, score, updated_at) values ($1, $2, $3, $4, $5)', s);
    if (players.length) await q("select setval(pg_get_serial_sequence('public.players', 'id'), (select max(id) from public.players))");
    await q('commit');
  } catch (e) {
    await q('rollback');
    throw e;
  }
  return `기록 옮김: 플레이어 ${players.length}명, 점수 ${scores.length}개`;
}
