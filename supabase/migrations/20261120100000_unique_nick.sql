-- 닉네임 중복 금지 (대소문자 구분 없이)
-- 기존 중복은 가장 먼저 만든 사람만 그대로 두고, 나머지는 뒤에 번호를 붙인다.
-- 처음 점수를 낼 때 자동 이름이 겹치면 서버가 번호를 붙여 주고, 직접 바꿀 때 겹치면 'nick_taken' 으로 거절한다.

-- 겹치지 않는 이름: 그대로 쓸 수 있으면 그대로, 아니면 뒤에 숫자를 붙인다 (16자 안에서)
create or replace function public._unique_nick(p_nick text, p_self bigint default null) returns text
language plpgsql set search_path = '' as $$
declare
  cand text := p_nick;
  suffix text;
  i int := 0;
begin
  while exists (select 1 from public.players where lower(nickname) = lower(cand) and id is distinct from p_self) loop
    i := i + 1;
    suffix := case when i < 9 then (i + 1)::text else (100 + floor(random() * 9900))::int::text end;
    cand := left(p_nick, 16 - char_length(suffix)) || suffix;
    if i > 50 then raise exception 'nick_taken' using errcode = '22023'; end if;
  end loop;
  return cand;
end $$;

-- 기존 중복 정리
do $$
declare r record;
begin
  for r in
    select id, nickname from (
      select id, nickname, row_number() over (partition by lower(nickname) order by created_at, id) rn from public.players
    ) d where rn > 1 order by id
  loop
    update public.players set nickname = public._unique_nick(r.nickname, r.id) where id = r.id;
  end loop;
end $$;

create unique index players_nickname_unique on public.players (lower(nickname));

-- 처음 만들 때: 이름이 겹치면 번호를 붙인다 (동시에 같은 이름이 들어와 부딪히면 다시 고른다)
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
  for attempt in 1..3 loop
    begin
      insert into public.players (secret_hash, nickname) values (h, public._unique_nick(nick)) returning * into pl;
      return pl;
    exception when unique_violation then
      select * into pl from public.players where secret_hash = h; -- 같은 기기가 동시에 두 번 보낸 경우
      if found then return pl; end if;
    end;
  end loop;
  raise exception 'nick_taken' using errcode = '22023';
end $$;

-- 직접 바꿀 때: 다른 사람이 쓰는 이름이면 거절 (내 이름의 대소문자만 바꾸는 건 된다)
create or replace function public.set_nickname(p_secret text, p_nick text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  pl public.players;
  nick text := public._clean_nick(p_nick);
begin
  if nick is null then raise exception 'bad_nick' using errcode = '22023'; end if;
  pl := public._player(p_secret, null, false);
  if exists (select 1 from public.players where lower(nickname) = lower(nick) and id is distinct from pl.id) then
    raise exception 'nick_taken' using errcode = '22023';
  end if;
  begin
    if pl.id is null then
      insert into public.players (secret_hash, nickname) values (extensions.digest(p_secret, 'sha256'), nick);
    else
      update public.players set nickname = nick where id = pl.id;
    end if;
  exception when unique_violation then
    raise exception 'nick_taken' using errcode = '22023';
  end;
  return jsonb_build_object('nick', nick);
end $$;

revoke execute on function public._unique_nick(text, bigint) from public, anon, authenticated;
revoke execute on function public._player(text, text, boolean) from public, anon, authenticated;
grant execute on function public.set_nickname(text, text) to anon, authenticated;
