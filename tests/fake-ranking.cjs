// 테스트용 가짜 순위표 서버. 진짜 순위표 API(api/rpc.ts)로 가는 요청을 가로채 메모리에서 흉내 낸다
// (테스트가 실제 순위표에 점수를 남기지 않게. 서버 규칙 자체는 tests/rank-db.mjs 에서 따로 확인)
const HOST = 'https://magnet-blast-fp.vercel.app/api/rpc';

function createFake() {
  const fake = { calls: [], offline: false, submitUnavailable: false, players: new Map(), boards: new Map() };
  const BOTS = [['MagnetQueen', 9000], ['Bob', 300]];
  const rows = (board, period) => {
    const key = board + '|' + period;
    if (!fake.boards.has(key)) fake.boards.set(key, new Map(BOTS.map(([n, s], i) => ['bot' + i, { nick: n, score: s, at: i }])));
    return fake.boards.get(key);
  };
  const sorted = (m) => [...m.entries()].sort((a, b) => b[1].score - a[1].score || a[1].at - b[1].at);
  const rankOf = (board, period, secret) => {
    const list = sorted(rows(board, period));
    const i = list.findIndex(([k]) => k === secret);
    return i < 0 ? null : { rank: i + 1, total: list.length, best: list[i][1].score, period };
  };
  const bad = (n) => !n || n.trim().length < 2 || n.trim().length > 16 || /fuck|shit/i.test(n);
  // 이름은 대소문자 구분 없이 겹칠 수 없다 (봇 이름 포함)
  const taken = (n, self) => BOTS.some(([b]) => b.toLowerCase() === n.toLowerCase())
    || [...fake.players].some(([k, v]) => k !== self && v.toLowerCase() === n.toLowerCase());
  const unique = (n) => { let c = n, i = 1; while (taken(c)) c = n.slice(0, 15) + String(++i); return c; };
  let tick = 100;
  const upsert = (board, period, secret, score) => {
    const m = rows(board, period), cur = m.get(secret);
    const nick = fake.players.get(secret);
    if (!cur || score > cur.score) m.set(secret, { nick, score, at: ++tick });
    else cur.nick = nick;
  };
  const fns = {
    submit_score(b) {
      if (b.p_score < 1 || b.p_score > b.p_turns * 30000 || b.p_seconds < Math.trunc(b.p_turns / 4)) throw 'implausible';
      if (!fake.players.has(b.p_secret)) { if (bad(b.p_nick)) throw 'bad_nick'; fake.players.set(b.p_secret, unique(b.p_nick.trim())); }
      const nick = fake.players.get(b.p_secret);
      if (b.p_mode === 'daily') { upsert('daily', b.p_day, b.p_secret, b.p_score); return { nick, daily: rankOf('daily', b.p_day, b.p_secret) }; }
      if (b.p_mode === 'time') { upsert('time', 'W', b.p_secret, b.p_score); return { nick, time: rankOf('time', 'W', b.p_secret) }; }
      upsert('weekly', 'W', b.p_secret, b.p_score);
      upsert('all', 'all', b.p_secret, b.p_score);
      return { nick, weekly: rankOf('weekly', 'W', b.p_secret), all: rankOf('all', 'all', b.p_secret) };
    },
    get_leaderboard(b) {
      const period = b.p_board === 'daily' ? b.p_day : b.p_board === 'weekly' || b.p_board === 'time' ? 'W' : 'all';
      const list = sorted(rows(b.p_board, period));
      for (const [k, v] of list) if (fake.players.has(k)) v.nick = fake.players.get(k);
      const me = rankOf(b.p_board, period, b.p_secret);
      return {
        board: b.p_board, period, total: list.length,
        top: list.slice(0, b.p_limit || 50).map(([k, v], i) => ({ rank: i + 1, nick: v.nick, score: v.score, me: k === b.p_secret })),
        me: me && { ...me, nick: fake.players.get(b.p_secret) },
      };
    },
    set_nickname(b) {
      if (bad(b.p_nick)) throw 'bad_nick';
      if (taken(b.p_nick.trim(), b.p_secret)) throw 'nick_taken';
      fake.players.set(b.p_secret, b.p_nick.trim());
      return { nick: b.p_nick.trim() };
    },
  };
  fake.attach = (ctx) => ctx.route((url) => url.pathname === '/api/rpc', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (url.origin + url.pathname !== HOST) return route.abort('blockedbyclient');
    const fn = url.searchParams.get('fn');
    if (fake.offline || !fn || !fns[fn]) return route.abort('internetdisconnected');
    const body = JSON.parse(req.postData() || '{}');
    fake.calls.push({ fn, body });
    if (fn === 'submit_score' && fake.submitUnavailable) {
      return route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ message: 'not_configured' }) });
    }
    try {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(fns[fn](body)) });
    } catch (msg) {
      return route.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ code: '22023', message: msg }) });
    }
  });
  return fake;
}
module.exports = { createFake, HOST };
