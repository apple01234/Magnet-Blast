// Vercel 에 배포할 때(vercel-build) 순위표 DB 스키마를 맞춘다. db/schema.sql 은 여러 번 돌려도 안전하다.
// DB 가 아직 연결되지 않았으면(DATABASE_URL 없음) 건너뛰고 빌드는 계속한다.
// RANK_SEED 환경 변수(이전 서버에서 옮겨 올 기록, JSON)가 있고 DB 가 비어 있으면 한 번만 넣는다.
import pg from 'pg';
import { applySchema, seed } from './db-lib.mjs';

// 스키마 변경·여러 문장 실행은 연결 풀(pgbouncer)을 거치지 않는 직접 연결로 한다
const url = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL || process.env.POSTGRES_URL;
if (!url) {
  console.log('[db] DATABASE_URL 없음: 순위표 DB 마이그레이션 건너뜀');
  process.exit(0);
}
// 미리보기(브랜치) 배포가 실제 순위표 DB 의 함수를 바꾸지 않게, 스키마는 프로덕션 배포 때만 적용한다
if (process.env.VERCEL_ENV && process.env.VERCEL_ENV !== 'production') {
  console.log(`[db] ${process.env.VERCEL_ENV} 배포: 순위표 DB 마이그레이션 건너뜀`);
  process.exit(0);
}
const client = new pg.Client({ connectionString: url });
await client.connect();
try {
  const q = (sql, params) => client.query(sql, params);
  await applySchema(q);
  console.log('[db] 스키마 적용');
  if (process.env.RANK_SEED) console.log('[db]', await seed(q, JSON.parse(process.env.RANK_SEED)));
} finally {
  await client.end();
}
