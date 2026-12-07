-- A forming season is joined with one share link. The named-account list is not the gate.

create function private.invite_still_open(target_season uuid, uid uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $func$
  select exists (
    select 1
    from public.seasons as open_season
    where open_season.id = target_season
      and open_season.status = 'forming'
      and not exists (
        select 1
        from public.teams as club
        where club.season_id = target_season
          and club.coach_id = uid
          and club.practice = false
      )
  );
$func$;

revoke all on function private.invite_still_open(uuid, uuid) from public, anon, authenticated, service_role;

create or replace function private.my_season_invites()
returns table (id uuid, name text, status text)
language plpgsql
security definer
set search_path = ''
as $func$
declare
  uid uuid := (select auth.uid());
begin
  if uid is null then
    raise exception 'SIGN IN FIRST';
  end if;

  delete from public.season_invite_notices as notice
  where notice.user_id = uid
    and not private.invite_still_open(notice.season_id, uid);

  return query
  select open_season.id, open_season.name, open_season.status
  from public.season_invite_notices as notice
  join public.seasons as open_season on open_season.id = notice.season_id
  where notice.user_id = uid
    and private.invite_still_open(notice.season_id, uid)
  order by open_season.created_at desc;
end;
$func$;

comment on function private.my_season_invites() is
  'Forming seasons this coach opened from a link and has not joined.';

create or replace function private.redeem_season_invite(invite_token text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $func$
declare
  uid uuid := (select auth.uid());
  cleaned text := lower(btrim(coalesce(invite_token, '')));
  target uuid;
  open_season public.seasons;
begin
  if uid is null or not exists (select 1 from public.profiles where id = uid) then
    raise exception 'SIGN IN FIRST';
  end if;
  if cleaned !~ '^[0-9a-f]{64}$' then
    raise exception 'THAT INVITE IS NOT HERE';
  end if;

  select season_invites.season_id into target
  from public.season_invites
  where season_invites.token = cleaned;

  if target is null then
    raise exception 'THAT INVITE IS NOT HERE';
  end if;

  select * into open_season
  from public.seasons
  where id = target;

  if open_season.status <> 'forming' and not exists (
    select 1
    from public.teams as club
    where club.season_id = target
      and club.coach_id = uid
      and club.practice = false
  ) then
    raise exception 'TEAMS JOIN WHILE THE SEASON IS FORMING';
  end if;

  if private.invite_still_open(target, uid) then
    insert into public.season_invite_notices (user_id, season_id)
    values (uid, target)
    on conflict do nothing;
  end if;

  return target;
end;
$func$;

comment on function private.redeem_season_invite(text) is
  'Opens a shared invite for any signed-in coach who has the link.';

create or replace function private.create_team(target_season uuid, team_name text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $func$
declare
  uid uuid := (select auth.uid());
  found_season public.seasons;
  rules jsonb;
  cleaned text;
  caps integer;
  rep integer;
  new_id uuid;
  violated text;
  message text;
begin
  if uid is null or not exists (select 1 from public.profiles where id = uid) then
    raise exception 'SIGN IN FIRST';
  end if;

  cleaned := upper(regexp_replace(btrim(coalesce(team_name, '')), '\s+', ' ', 'g'));
  if cleaned !~ '^[A-Z0-9][A-Z0-9 .''-]{0,15}$' then
    raise exception 'USE 1 TO 16 LETTERS, NUMBERS, SPACES, OR . '' -';
  end if;

  select * into found_season
  from public.seasons
  where id = target_season
  for update;

  if not found then
    raise exception 'THAT SEASON IS NOT HERE';
  end if;
  if found_season.status <> 'forming' then
    raise exception 'TEAMS JOIN WHILE THE SEASON IS FORMING';
  end if;
  if found_season.commissioner_id is distinct from uid then
    if not exists (
      select 1
      from public.season_invite_notices as notice
      where notice.season_id = target_season
        and notice.user_id = uid
    ) then
      raise exception 'YOU NEED AN INVITE';
    end if;
  end if;

  if exists (
    select 1 from public.teams
    where season_id = target_season and coach_id = uid
  ) then
    raise exception 'YOU ALREADY HAVE A TEAM IN THIS SEASON';
  end if;
  if exists (
    select 1 from public.teams
    where season_id = target_season and lower(name) = lower(cleaned)
  ) then
    raise exception 'THAT TEAM NAME IS TAKEN';
  end if;

  select settings into rules
  from public.game_settings
  where version = found_season.settings_version;

  if rules is null
    or rules ->> 'starting_bottlecaps' !~ '^[0-9]+$'
    or rules ->> 'starting_reputation' !~ '^[0-9]+$'
  then
    raise exception 'THE SEASON RULES ARE MISSING';
  end if;
  caps := (rules ->> 'starting_bottlecaps')::integer;
  rep := (rules ->> 'starting_reputation')::integer;

  insert into public.teams (
    season_id,
    coach_id,
    name,
    bottlecaps,
    reputation,
    settings_version
  )
  values (
    target_season,
    uid,
    cleaned,
    caps,
    rep,
    found_season.settings_version
  )
  returning id into new_id;

  delete from public.season_invite_notices
  where season_id = target_season
    and user_id = uid;

  return new_id;
exception
  when unique_violation then
    get stacked diagnostics violated = constraint_name, message = message_text;
    if violated = 'teams_one_coach' or message like '%teams_one_coach%' then
      raise exception 'YOU ALREADY HAVE A TEAM IN THIS SEASON';
    end if;
    raise exception 'THAT TEAM NAME IS TAKEN';
end;
$func$;

create or replace function private.unready_coaches(target_season uuid)
returns table (label text)
language plpgsql
security definer
set search_path = ''
as $func$
declare
  uid uuid := (select auth.uid());
  shown text;
begin
  if uid is null or not exists (select 1 from public.profiles where id = uid) then
    raise exception 'SIGN IN FIRST';
  end if;
  if not exists (
    select 1
    from public.seasons
    where id = target_season
      and commissioner_id = uid
  ) then
    raise exception 'ONLY THE COMMISSIONER CAN INVITE';
  end if;

  if not exists (
    select 1
    from public.teams
    where season_id = target_season
      and coach_id = uid
      and practice = false
  ) then
    label := 'YOU';
    return next;
  end if;

  for shown in
    select case
      when btrim(coalesce(profile.coach_name, '')) <> '' then upper(btrim(profile.coach_name))
      else upper(coalesce(account.email, 'A COACH'))
    end
    from public.season_invite_notices as notice
    join public.profiles as profile on profile.id = notice.user_id
    left join auth.users as account on account.id = notice.user_id
    where notice.season_id = target_season
      and notice.user_id is distinct from uid
      and not exists (
        select 1
        from public.teams as club
        where club.season_id = target_season
          and club.coach_id = notice.user_id
          and club.practice = false
      )
    order by notice.created_at, profile.coach_name
  loop
    label := shown;
    return next;
  end loop;
end;
$func$;

comment on function private.unready_coaches(uuid) is
  'Coaches the commissioner should see before the next setup step. YOU means this commissioner has not named a team. Each other line opened the link and has no team.';

create or replace function private.start_draft(target_season uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $func$
declare
  uid uuid := (select auth.uid());
  found_season public.seasons;
  base uuid[];
  snake uuid[] := '{}'::uuid[];
  reversed uuid[];
  round_number integer;
  waiting integer;
  shortfall integer;
  batch integer;
begin
  if uid is null or not exists (select 1 from public.profiles where id = uid) then
    raise exception 'SIGN IN FIRST';
  end if;

  select * into found_season
  from public.seasons
  where id = target_season
  for update;

  if not found then
    raise exception 'THAT SEASON IS NOT HERE';
  end if;
  if found_season.commissioner_id is distinct from uid then
    raise exception 'ONLY THE COMMISSIONER STARTS THE DRAFT';
  end if;
  if found_season.status <> 'forming' then
    raise exception 'START THE DRAFT WHILE THE SEASON IS FORMING';
  end if;
  if exists (select 1 from public.draft_state where season_id = target_season) then
    raise exception 'THE DRAFT HAS ALREADY STARTED';
  end if;

  select coalesce(array_agg(id order by random()), '{}'::uuid[])
  into base
  from public.teams
  where season_id = target_season
    and practice = false;

  if cardinality(base) < 2 then
    raise exception 'NEED AT LEAST TWO TEAMS';
  end if;

  select count(*) into waiting
  from public.players
  where season_id = target_season
    and team_id is null
    and offer is null;

  shortfall := found_season.draft_rounds * cardinality(base) - waiting;
  while shortfall > 0 loop
    batch := least(shortfall, 40);
    perform private.generate_kids(target_season, batch, 'pool');
    shortfall := shortfall - batch;
  end loop;

  for round_number in 1..found_season.draft_rounds loop
    if round_number % 2 = 1 then
      snake := snake || base;
    else
      select coalesce(array_agg(team_id order by ord desc), '{}'::uuid[])
      into reversed
      from unnest(base) with ordinality as slot(team_id, ord);
      snake := snake || reversed;
    end if;
  end loop;

  if cardinality(snake) is distinct from found_season.draft_rounds * cardinality(base) then
    raise exception 'THE DRAFT ORDER IS NOT READY';
  end if;

  insert into public.draft_state (season_id, pick_index, "order", rounds)
  values (target_season, 0, snake, found_season.draft_rounds);

  update public.seasons
  set status = 'drafting'
  where id = target_season;
end;
$func$;

comment on function private.start_draft(uuid) is
  'The commissioner starts the draft once two clubs have a name. A coach with no team is left out of the order.';

grant execute on function private.ensure_invite(uuid) to authenticated;

create function public.season_invite_link(season_id uuid)
returns text
language sql
security invoker
set search_path = ''
as $func$
  select private.ensure_invite(season_id);
$func$;

comment on function public.season_invite_link(uuid) is
  'The commissioner reads the share link for a forming season. The function creates it the first time.';

revoke all on function public.season_invite_link(uuid) from public, anon, service_role;
grant execute on function public.season_invite_link(uuid) to authenticated;

comment on function private.revoke_season_invite(uuid) is
  'Replaces the share token. A coach who already opened the old link can still name a team.';

comment on table public.season_invites is
  'One share link for a forming season. Anyone with the token can join.';

comment on table public.season_invite_emails is
  'Unused. A season is joined with the share link, not a named account.';

drop function public.add_season_invites(uuid, text[]);
drop function private.add_season_invites(uuid, text[]);
drop function public.remove_season_invite(uuid, text);
drop function private.remove_season_invite(uuid, text);
drop function public.coach_names_for_emails(uuid, text[]);
drop function private.coach_names_for_emails(uuid, text[]);
drop function private.note_invite(uuid, text);
drop function private.invite_still_open(uuid, uuid, text);

delete from public.season_invite_notices;
