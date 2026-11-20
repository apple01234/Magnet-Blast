-- 타임어택(60초) 순위표 추가: board 'time', 기간은 주간과 같은 UTC ISO 주
alter table public.scores drop constraint scores_board_check;
alter table public.scores add constraint scores_board_check check (board in ('daily', 'weekly', 'all', 'time'));

-- 점수 제출. p_mode: 'normal' (주간·역대) | 'daily' (p_day 날짜의 일일 도전) | 'time' (이번 주 타임어택)
create or replace function public.submit_score(
  p_secret text, p_nick text, p_mode text, p_score int, p_turns int, p_seconds int, p_day text default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  pl public.players;
  d date;
  utc_today date := (now() at time zone 'utc')::date;
begin
  if p_mode not in ('normal', 'daily', 'time') then raise exception 'bad_mode' using errcode = '22023'; end if;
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
  -- 타임어택은 60초 판이다 (블록을 놓는 데 최소 0.25초)
  if p_mode = 'time' and p_turns > 240 then raise exception 'implausible' using errcode = '22023'; end if;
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
  if p_mode = 'time' then
    perform public._upsert('time', public._week(), pl.id, p_score);
    return jsonb_build_object('nick', pl.nickname, 'time', public._rank('time', public._week(), pl.id));
  end if;
  perform public._upsert('weekly', public._week(), pl.id, p_score);
  perform public._upsert('all', 'all', pl.id, p_score);
  return jsonb_build_object('nick', pl.nickname,
    'weekly', public._rank('weekly', public._week(), pl.id), 'all', public._rank('all', 'all', pl.id));
end $$;

-- 순위표 보기. p_board: 'daily' | 'weekly' | 'all' | 'time'. daily 는 p_day(그 날짜), 나머지는 서버가 정한다
create or replace function public.get_leaderboard(p_board text, p_day text default null, p_secret text default null, p_limit int default 50)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  per text;
  me public.players;
  lim int := least(greatest(coalesce(p_limit, 50), 1), 100);
begin
  per := case p_board when 'all' then 'all' when 'weekly' then public._week() when 'time' then public._week()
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

revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function public.submit_score(text, text, text, int, int, int, text) to anon, authenticated;
grant execute on function public.get_leaderboard(text, text, text, int) to anon, authenticated;
grant execute on function public.set_nickname(text, text) to anon, authenticated;
