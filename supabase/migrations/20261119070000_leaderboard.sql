-- 온라인 순위표: 일일 도전(날짜별) · 주간(UTC ISO 주) · 역대
-- 클라이언트는 테이블에 직접 접근하지 못하고(RLS, 정책 없음), 아래 함수 세 개만 부른다.
-- 플레이어는 로그인 없이 기기에 저장한 무작위 비밀값(secret)으로 구분하고, DB 에는 그 SHA-256 만 둔다.

create table public.players (
  id bigint generated always as identity primary key,
  secret_hash bytea not null unique,
  nickname text not null,
  created_at timestamptz not null default now(),
  window_start timestamptz not null default now(), -- 제출 횟수 제한용 (1시간 창)
  window_count int not null default 0
);

create table public.scores (
  board text not null check (board in ('daily', 'weekly', 'all')),
  period text not null, -- daily: 'YYYY-MM-DD', weekly: 'IYYY-Www', all: 'all'
  player_id bigint not null references public.players (id) on delete cascade,
  score int not null check (score >= 0),
  updated_at timestamptz not null default now(), -- 같은 점수면 먼저 낸 사람이 위
  primary key (board, period, player_id)
);
create index scores_rank_idx on public.scores (board, period, score desc, updated_at);
create index scores_player_idx on public.scores (player_id);

alter table public.players enable row level security;
alter table public.scores enable row level security;
revoke all on public.players, public.scores from anon, authenticated;

-- 닉네임 검사: 앞뒤 공백 제거, 2~16자, 제어·꺾쇠·보이지 않는 문자 금지, 욕설 금지. 통과하면 정리된 닉네임, 아니면 null
create or replace function public._clean_nick(p text) returns text
language plpgsql immutable set search_path = '' as $$
declare
  n text := regexp_replace(btrim(coalesce(p, '')), '\s+', ' ', 'g');
  flat text;
  w text;
begin
  if char_length(n) < 2 or char_length(n) > 16 then return null; end if;
  if n ~ '[[:cntrl:]<>"\\`{}]' then return null; end if;
  if n ~ '[\x200B-\x200F\x202A-\x202E\x2060-\x2069\xFEFF\x00AD]' then return null; end if;
  if n !~ '[[:alnum:]]' then return null; end if;
  -- 띄어쓰기·기호를 빼고 소문자로 바꾼 뒤 금지어가 들어 있는지 본다
  flat := regexp_replace(translate(lower(n), '013457@$', 'oieastas'), '[^[:alnum:]]', '', 'g');
  foreach w in array array[
    'fuck', 'fuk', 'shit', 'bitch', 'cunt', 'nigg', 'faggot', 'rapist', 'nazi', 'hitler', 'porn', 'pussy', 'whore',
    'slut', 'asshole', 'dick', 'penis', 'vagina', 'sex', 'admin', 'moderator', 'official',
    '시발', '씨발', '씨빨', '시빨', 'ㅅㅂ', 'ㅆㅂ', '병신', 'ㅂㅅ', '지랄', '좆', '존나', '개새', '새끼', '느금', '니미', '애미', '애비',
    '엠창', '섹스', '보지', '자지', '창녀', '걸레', '운영자', '관리자',
    'まんこ', 'ちんこ', 'セックス', '死ね', '傻逼', '操你', '他妈', 'мудак', 'сука', 'блять', 'хуй', 'пизд', 'puta', 'mierda', 'pendejo', 'merde', 'salope', 'porra', 'caralho', 'bangsat', 'kontol', 'anjing'
  ] loop
    if position(w in flat) > 0 then return null; end if;
  end loop;
  return n;
end $$;

create or replace function public._player(p_secret text, p_nick text, p_create boolean) returns public.players
language plpgsql set search_path = '' as $$
declare
  h bytea;
  pl public.players;
  nick text;
begin
  if p_secret is null or p_secret !~ '^[0-9a-f]{32,64}$' then raise exception 'bad_secret' using errcode = '22023'; end if;
  h := extensions.digest(p_secret, 'sha256');
  select * into pl from public.players where secret_hash = h;
  if found or not p_create then return pl; end if;
  nick := public._clean_nick(p_nick);
  if nick is null then raise exception 'bad_nick' using errcode = '22023'; end if;
  insert into public.players (secret_hash, nickname) values (h, nick) returning * into pl;
  return pl;
end $$;

-- 내 순위: 나보다 점수가 높거나, 같은데 먼저 낸 사람 수 + 1
create or replace function public._rank(p_board text, p_period text, p_player bigint) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'rank', (select count(*) + 1 from public.scores o where o.board = s.board and o.period = s.period
              and (o.score > s.score or (o.score = s.score and o.updated_at < s.updated_at))),
    'total', (select count(*) from public.scores o where o.board = s.board and o.period = s.period),
    'best', s.score, 'period', s.period)
  from public.scores s where s.board = p_board and s.period = p_period and s.player_id = p_player
$$;

create or replace function public._week() returns text
language sql stable set search_path = '' as $$ select to_char(now() at time zone 'utc', 'IYYY-"W"IW') $$;

create or replace function public._upsert(p_board text, p_period text, p_player bigint, p_score int) returns void
language sql set search_path = '' as $$
  insert into public.scores as s (board, period, player_id, score) values (p_board, p_period, p_player, p_score)
  on conflict (board, period, player_id) do update
    set score = excluded.score, updated_at = now()
    where excluded.score > s.score
$$;

-- 점수 제출. p_mode: 'normal' (주간·역대에 반영) | 'daily' (p_day 날짜의 일일 도전에 반영)
-- 판 길이(놓은 블록 수 p_turns, 걸린 초 p_seconds)로 말이 안 되는 점수는 거른다
create or replace function public.submit_score(
  p_secret text, p_nick text, p_mode text, p_score int, p_turns int, p_seconds int, p_day text default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  pl public.players;
  d date;
  utc_today date := (now() at time zone 'utc')::date;
begin
  if p_mode not in ('normal', 'daily') then raise exception 'bad_mode' using errcode = '22023'; end if;
  if p_score is null or p_turns is null or p_seconds is null
     or p_score < 1 or p_score > 50000000 or p_turns < 1 or p_turns > 100000
     or p_score > p_turns * 30000 or p_seconds < p_turns / 4 then
    raise exception 'implausible' using errcode = '22023';
  end if;
  if p_mode = 'daily' then
    if p_day is null or p_day !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'bad_day' using errcode = '22023'; end if;
    d := p_day::date;
    -- 일일 도전은 기기 시간대의 날짜다. 세계 시간대 차이(UTC-12 ~ +14)만큼만 허용
    if d < utc_today - 1 or d > utc_today + 1 then raise exception 'bad_day' using errcode = '22023'; end if;
    if p_turns > 400 then raise exception 'implausible' using errcode = '22023'; end if;
  end if;
  pl := public._player(p_secret, p_nick, true);
  -- 1시간에 60번까지
  if pl.window_start < now() - interval '1 hour' then
    update public.players set window_start = now(), window_count = 1 where id = pl.id;
  elsif pl.window_count >= 60 then
    raise exception 'rate_limited' using errcode = '22023';
  else
    update public.players set window_count = window_count + 1 where id = pl.id;
  end if;
  if p_mode = 'daily' then
    perform public._upsert('daily', p_day, pl.id, p_score);
    return jsonb_build_object('nick', pl.nickname, 'daily', public._rank('daily', p_day, pl.id));
  end if;
  perform public._upsert('weekly', public._week(), pl.id, p_score);
  perform public._upsert('all', 'all', pl.id, p_score);
  return jsonb_build_object('nick', pl.nickname,
    'weekly', public._rank('weekly', public._week(), pl.id), 'all', public._rank('all', 'all', pl.id));
end $$;

-- 순위표 보기. p_board: 'daily' | 'weekly' | 'all'. daily 는 p_day(그 날짜), 나머지는 서버가 정한다
create or replace function public.get_leaderboard(p_board text, p_day text default null, p_secret text default null, p_limit int default 50)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  per text;
  me public.players;
  lim int := least(greatest(coalesce(p_limit, 50), 1), 100);
begin
  per := case p_board when 'all' then 'all' when 'weekly' then public._week()
           when 'daily' then case when p_day ~ '^\d{4}-\d{2}-\d{2}$' then p_day end end;
  if per is null then raise exception 'bad_board' using errcode = '22023'; end if;
  if p_secret is not null then me := public._player(p_secret, null, false); end if;
  return jsonb_build_object(
    'board', p_board, 'period', per,
    'total', (select count(*) from public.scores where board = p_board and period = per),
    'top', coalesce((
      select jsonb_agg(jsonb_build_object('rank', r.rk, 'nick', r.nickname, 'score', r.score, 'me', r.player_id = me.id) order by r.rk)
      from (select s.player_id, s.score, p.nickname, row_number() over (order by s.score desc, s.updated_at) as rk
            from public.scores s join public.players p on p.id = s.player_id
            where s.board = p_board and s.period = per
            order by s.score desc, s.updated_at limit lim) r), '[]'::jsonb),
    'me', case when me.id is null then null else public._rank(p_board, per, me.id) || jsonb_build_object('nick', me.nickname) end);
end $$;

-- 닉네임 바꾸기 (아직 점수를 낸 적 없으면 플레이어를 새로 만든다)
create or replace function public.set_nickname(p_secret text, p_nick text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  pl public.players;
  nick text := public._clean_nick(p_nick);
begin
  if nick is null then raise exception 'bad_nick' using errcode = '22023'; end if;
  pl := public._player(p_secret, nick, true);
  update public.players set nickname = nick where id = pl.id;
  return jsonb_build_object('nick', nick);
end $$;

-- 내부 함수는 막고, 공개 함수 세 개만 익명 키로 부를 수 있게
revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function public.submit_score(text, text, text, int, int, int, text) to anon, authenticated;
grant execute on function public.get_leaderboard(text, text, text, int) to anon, authenticated;
grant execute on function public.set_nickname(text, text) to anon, authenticated;
