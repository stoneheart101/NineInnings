-- A season picks when multi-coach turns tick, and how long a turn lasts.
-- The timer counts only inside the daily window. A coach can still act outside it.
-- ANY TIME counts every hour. An unanswered blocking turn is taken for that coach:
-- a draft pick is random, a bid or tryout is a pass, and a ready card locks.

create function private.window_minutes(start_minute integer, end_minute integer)
returns integer
language sql
immutable
set search_path = ''
as $func$
  select case
    when start_minute is null or end_minute is null then null
    when start_minute < 0 or end_minute < 0 or start_minute > 1439 or end_minute > 1439 then null
    when end_minute > start_minute then end_minute - start_minute
    when end_minute < start_minute then end_minute + 1440 - start_minute
    else 0
  end;
$func$;

comment on function private.window_minutes(integer, integer) is
  'Minutes from the start of a daily window to its end. A later end on the clock is the next day.';

revoke all on function private.window_minutes(integer, integer) from public, anon, authenticated, service_role;

alter table public.seasons
  add column interaction_any_time boolean not null default true,
  add column window_start_minute smallint,
  add column window_end_minute smallint,
  add column interaction_timezone text not null default 'UTC',
  add column turn_hours smallint not null default 24,
  add constraint seasons_turn_hours check (turn_hours between 1 and 24),
  add constraint seasons_window_start check (window_start_minute is null or window_start_minute between 0 and 1439),
  add constraint seasons_window_end check (window_end_minute is null or window_end_minute between 0 and 1439),
  add constraint seasons_window_span check (
    interaction_any_time
    or (
      window_start_minute is not null
      and window_end_minute is not null
      and private.window_minutes(window_start_minute, window_end_minute) >= 120
    )
  );

comment on column public.seasons.interaction_any_time is
  'When true, a turn timer counts every hour. When false, it counts only inside the daily window.';

comment on column public.seasons.window_start_minute is
  'Minute of the day, in interaction_timezone, when the turn timer starts counting. Null when any time.';

comment on column public.seasons.window_end_minute is
  'Minute of the day when the turn timer stops counting. The end is not included. Null when any time.';

comment on column public.seasons.interaction_timezone is
  'IANA zone the commissioner used for the daily window.';

comment on column public.seasons.turn_hours is
  'Hours of window time a coach has to take a blocking turn. From 1 to 24.';

grant select (interaction_any_time, window_start_minute, window_end_minute, interaction_timezone, turn_hours)
  on table public.seasons to authenticated;

create table public.turn_clocks (
  id uuid primary key default gen_random_uuid(),
  season_id uuid not null references public.seasons (id) on delete cascade,
  kind text not null,
  subject_id uuid not null,
  team_id uuid not null references public.teams (id) on delete cascade,
  turn_key text not null,
  started_at timestamptz not null default now(),
  due_at timestamptz not null,
  constraint turn_clocks_kind check (kind in ('draft', 'bid', 'tryout', 'lock')),
  constraint turn_clocks_one unique (season_id, kind, subject_id, team_id)
);

comment on table public.turn_clocks is
  'One blocking turn for one club. due_at is the real instant the turn is taken if the coach does not act. The timer that produced it counts only inside the season window.';

comment on column public.turn_clocks.subject_id is
  'Draft uses the season. A bid uses the bid. A tryout uses the kid. A lock uses the game.';

comment on column public.turn_clocks.turn_key is
  'Changes when the same club must decide again, such as a new high bid or the next draft pick.';

create index turn_clocks_due_idx on public.turn_clocks (due_at);
create index turn_clocks_season_idx on public.turn_clocks (season_id);

alter table public.turn_clocks enable row level security;

create policy turn_clocks_select on public.turn_clocks
  for select to authenticated
  using (
    exists (
      select 1
      from public.teams
      where teams.season_id = turn_clocks.season_id
        and teams.coach_id = (select auth.uid())
    )
    or exists (
      select 1
      from public.seasons
      where seasons.id = turn_clocks.season_id
        and seasons.commissioner_id = (select auth.uid())
    )
  );

grant select on table public.turn_clocks to authenticated;

alter publication supabase_realtime add table public.turn_clocks;

create function private.zone_minute(moment timestamptz, zone text)
returns integer
language sql
stable
set search_path = ''
as $func$
  select (
    extract(hour from moment at time zone zone)::integer * 60
    + extract(minute from moment at time zone zone)::integer
  );
$func$;

revoke all on function private.zone_minute(timestamptz, text) from public, anon, authenticated, service_role;

create function private.minute_in_window(minute integer, start_minute integer, end_minute integer)
returns boolean
language sql
immutable
set search_path = ''
as $func$
  select case
    when end_minute > start_minute then minute >= start_minute and minute < end_minute
    else minute >= start_minute or minute < end_minute
  end;
$func$;

revoke all on function private.minute_in_window(integer, integer, integer) from public, anon, authenticated, service_role;

create function private.at_zone_minute(moment timestamptz, zone text, minute integer, day_offset integer)
returns timestamptz
language sql
stable
set search_path = ''
as $func$
  select (
    date_trunc('day', moment at time zone zone)
    + make_interval(days => day_offset)
    + make_interval(mins => minute)
  ) at time zone zone;
$func$;

revoke all on function private.at_zone_minute(timestamptz, text, integer, integer) from public, anon, authenticated, service_role;

create function private.next_window_end(moment timestamptz, start_minute integer, end_minute integer, zone text)
returns timestamptz
language plpgsql
stable
set search_path = ''
as $func$
declare
  minute integer := private.zone_minute(moment, zone);
  offset_days integer := 0;
  boundary timestamptz;
begin
  if end_minute < start_minute and minute >= start_minute then
    offset_days := 1;
  end if;
  boundary := private.at_zone_minute(moment, zone, end_minute, offset_days);
  if boundary <= moment then
    boundary := private.at_zone_minute(moment, zone, end_minute, offset_days + 1);
  end if;
  return boundary;
end;
$func$;

revoke all on function private.next_window_end(timestamptz, integer, integer, text) from public, anon, authenticated, service_role;

create function private.next_window_start(moment timestamptz, start_minute integer, end_minute integer, zone text)
returns timestamptz
language plpgsql
stable
set search_path = ''
as $func$
declare
  minute integer := private.zone_minute(moment, zone);
  offset_days integer := 0;
  boundary timestamptz;
begin
  if end_minute > start_minute and minute >= end_minute then
    offset_days := 1;
  end if;
  boundary := private.at_zone_minute(moment, zone, start_minute, offset_days);
  if boundary <= moment then
    boundary := private.at_zone_minute(moment, zone, start_minute, offset_days + 1);
  end if;
  return boundary;
end;
$func$;

revoke all on function private.next_window_start(timestamptz, integer, integer, text) from public, anon, authenticated, service_role;

create function private.turn_due(
  started timestamptz,
  any_time boolean,
  start_minute integer,
  end_minute integer,
  zone text,
  turn_hours integer
)
returns timestamptz
language plpgsql
stable
set search_path = ''
as $func$
declare
  left_ms bigint := turn_hours::bigint * 3600000;
  cursor timestamptz := started;
  guard integer := 0;
  boundary timestamptz;
  chunk_ms bigint;
begin
  if any_time then
    return started + make_interval(hours => turn_hours);
  end if;
  while left_ms > 0 loop
    guard := guard + 1;
    if guard > 400 then
      raise exception 'THE TURN WINDOW DID NOT END';
    end if;
    if private.minute_in_window(private.zone_minute(cursor, zone), start_minute, end_minute) then
      boundary := private.next_window_end(cursor, start_minute, end_minute, zone);
      chunk_ms := (extract(epoch from (boundary - cursor)) * 1000)::bigint;
      if chunk_ms <= 0 then
        raise exception 'THE TURN WINDOW DID NOT END';
      end if;
      if chunk_ms >= left_ms then
        return cursor + (left_ms * interval '1 millisecond');
      end if;
      left_ms := left_ms - chunk_ms;
      cursor := boundary;
    else
      boundary := private.next_window_start(cursor, start_minute, end_minute, zone);
      if boundary is null or boundary <= cursor then
        raise exception 'THE TURN WINDOW DID NOT END';
      end if;
      cursor := boundary;
    end if;
  end loop;
  return cursor;
end;
$func$;

comment on function private.turn_due(timestamptz, boolean, integer, integer, text, integer) is
  'The instant a turn expires. ANY TIME adds the hours to the start. A window adds only the minutes inside that daily window.';

revoke all on function private.turn_due(timestamptz, boolean, integer, integer, text, integer) from public, anon, authenticated, service_role;

create function private.window_millis(
  started timestamptz,
  ends timestamptz,
  any_time boolean,
  start_minute integer,
  end_minute integer,
  zone text
)
returns bigint
language plpgsql
stable
set search_path = ''
as $func$
declare
  total bigint := 0;
  cursor timestamptz := started;
  guard integer := 0;
  boundary timestamptz;
  resume timestamptz;
begin
  if ends <= started then
    return 0;
  end if;
  if any_time then
    return (extract(epoch from (ends - started)) * 1000)::bigint;
  end if;
  while cursor < ends loop
    guard := guard + 1;
    if guard > 400 then
      exit;
    end if;
    if private.minute_in_window(private.zone_minute(cursor, zone), start_minute, end_minute) then
      boundary := private.next_window_end(cursor, start_minute, end_minute, zone);
      if boundary > ends then
        boundary := ends;
      end if;
      if boundary <= cursor then
        exit;
      end if;
      total := total + (extract(epoch from (boundary - cursor)) * 1000)::bigint;
      if boundary >= ends then
        exit;
      end if;
      resume := private.next_window_start(boundary, start_minute, end_minute, zone);
      if resume is null or resume <= boundary then
        exit;
      end if;
      cursor := resume;
    else
      resume := private.next_window_start(cursor, start_minute, end_minute, zone);
      if resume is null or resume <= cursor then
        exit;
      end if;
      if resume >= ends then
        exit;
      end if;
      cursor := resume;
    end if;
  end loop;
  return total;
end;
$func$;

revoke all on function private.window_millis(timestamptz, timestamptz, boolean, integer, integer, text) from public, anon, authenticated, service_role;

create function private.keep_turn_clock(
  target_season uuid,
  clock_kind text,
  target_subject uuid,
  target_team uuid,
  clock_key text,
  next_due timestamptz
)
returns void
language plpgsql
security definer
set search_path = ''
as $func$
begin
  if exists (
    select 1
    from public.turn_clocks
    where season_id = target_season
      and kind = clock_kind
      and subject_id = target_subject
      and team_id = target_team
      and turn_key = clock_key
  ) then
    if clock_kind = 'lock' then
      -- A failed lock bumps due_at forward. Do not pull that bump back onto a start that has already passed.
      update public.turn_clocks
      set due_at = next_due
      where season_id = target_season
        and kind = clock_kind
        and subject_id = target_subject
        and team_id = target_team
        and turn_key = clock_key
        and due_at is distinct from next_due
        and (next_due >= due_at or next_due > now());
    end if;
    return;
  end if;

  delete from public.turn_clocks
  where season_id = target_season
    and kind = clock_kind
    and subject_id = target_subject
    and team_id = target_team;

  insert into public.turn_clocks (season_id, kind, subject_id, team_id, turn_key, started_at, due_at)
  values (target_season, clock_kind, target_subject, target_team, clock_key, now(), next_due);
end;
$func$;

revoke all on function private.keep_turn_clock(uuid, text, uuid, uuid, text, timestamptz) from public, anon, authenticated, service_role;

create function private.refresh_draft_clock(target_season uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $func$
declare
  open_season public.seasons;
  draft public.draft_state;
  clock_team uuid;
  clock_key text;
begin
  select * into open_season
  from public.seasons
  where id = target_season;

  if open_season.id is null or open_season.status is distinct from 'drafting' then
    delete from public.turn_clocks
    where season_id = target_season
      and kind = 'draft';
    return;
  end if;

  select * into draft
  from public.draft_state
  where season_id = target_season;

  if draft.season_id is null
    or draft."order" is null
    or cardinality(draft."order") = 0
    or draft.pick_index >= cardinality(draft."order")
  then
    delete from public.turn_clocks
    where season_id = target_season
      and kind = 'draft';
    return;
  end if;

  clock_team := draft."order"[draft.pick_index + 1];
  clock_key := draft.pick_index::text;
  perform private.keep_turn_clock(
    target_season,
    'draft',
    target_season,
    clock_team,
    clock_key,
    private.turn_due(
      now(),
      open_season.interaction_any_time,
      open_season.window_start_minute,
      open_season.window_end_minute,
      open_season.interaction_timezone,
      open_season.turn_hours
    )
  );

  delete from public.turn_clocks
  where season_id = target_season
    and kind = 'draft'
    and not (team_id = clock_team and turn_key = clock_key and subject_id = target_season);
end;
$func$;

revoke all on function private.refresh_draft_clock(uuid) from public, anon, authenticated, service_role;

create function private.refresh_bid_clocks(target_season uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $func$
declare
  open_season public.seasons;
  bid public.recruit_bids;
  club uuid;
  clock_key text;
  next_due timestamptz;
begin
  select * into open_season
  from public.seasons
  where id = target_season;

  if open_season.id is null or open_season.status is distinct from 'active' then
    delete from public.turn_clocks
    where season_id = target_season
      and kind = 'bid';
    return;
  end if;

  next_due := private.turn_due(
    now(),
    open_season.interaction_any_time,
    open_season.window_start_minute,
    open_season.window_end_minute,
    open_season.interaction_timezone,
    open_season.turn_hours
  );

  for bid in
    select *
    from public.recruit_bids
    where season_id = target_season
      and status = 'open'
  loop
    clock_key := bid.bottlecap_bid::text || ':' || bid.high_team_id::text;
    for club in
      select teams.id
      from public.teams
      where teams.season_id = target_season
        and teams.practice = false
        and teams.id is distinct from bid.high_team_id
        and not exists (
          select 1
          from public.recruit_passes as passed
          where passed.player_id = bid.player_id
            and passed.team_id = teams.id
            and passed.choice = 'pass'
        )
    loop
      perform private.keep_turn_clock(target_season, 'bid', bid.id, club, clock_key, next_due);
    end loop;
  end loop;

  delete from public.turn_clocks as clock
  where clock.season_id = target_season
    and clock.kind = 'bid'
    and not exists (
      select 1
      from public.recruit_bids as open_bid
      join public.teams as club
        on club.season_id = target_season
       and club.practice = false
       and club.id = clock.team_id
      where open_bid.id = clock.subject_id
        and open_bid.season_id = target_season
        and open_bid.status = 'open'
        and club.id is distinct from open_bid.high_team_id
        and clock.turn_key = open_bid.bottlecap_bid::text || ':' || open_bid.high_team_id::text
        and not exists (
          select 1
          from public.recruit_passes as passed
          where passed.player_id = open_bid.player_id
            and passed.team_id = club.id
            and passed.choice = 'pass'
        )
    );
end;
$func$;

revoke all on function private.refresh_bid_clocks(uuid) from public, anon, authenticated, service_role;

create function private.refresh_tryout_clocks(target_season uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $func$
declare
  open_season public.seasons;
  kid uuid;
  club uuid;
  next_due timestamptz;
begin
  select * into open_season
  from public.seasons
  where id = target_season;

  if open_season.id is null or open_season.status is distinct from 'active' then
    delete from public.turn_clocks
    where season_id = target_season
      and kind = 'tryout';
    return;
  end if;

  next_due := private.turn_due(
    now(),
    open_season.interaction_any_time,
    open_season.window_start_minute,
    open_season.window_end_minute,
    open_season.interaction_timezone,
    open_season.turn_hours
  );

  for kid in
    select players.id
    from public.players
    where players.season_id = target_season
      and players.team_id is null
      and players.offer = 'tryout'
  loop
    for club in
      select teams.id
      from public.teams
      where teams.season_id = target_season
        and teams.practice = false
        and not exists (
          select 1
          from public.recruit_passes as passed
          where passed.player_id = kid
            and passed.team_id = teams.id
        )
    loop
      perform private.keep_turn_clock(target_season, 'tryout', kid, club, 'open', next_due);
    end loop;
  end loop;

  delete from public.turn_clocks as clock
  where clock.season_id = target_season
    and clock.kind = 'tryout'
    and not exists (
      select 1
      from public.players as kid_row
      join public.teams as club
        on club.season_id = target_season
       and club.practice = false
       and club.id = clock.team_id
      where kid_row.id = clock.subject_id
        and kid_row.season_id = target_season
        and kid_row.team_id is null
        and kid_row.offer = 'tryout'
        and clock.turn_key = 'open'
        and not exists (
          select 1
          from public.recruit_passes as passed
          where passed.player_id = kid_row.id
            and passed.team_id = club.id
        )
    );
end;
$func$;

revoke all on function private.refresh_tryout_clocks(uuid) from public, anon, authenticated, service_role;

create function private.refresh_lock_clocks(target_season uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $func$
declare
  open_season public.seasons;
  club uuid;
  next_id uuid;
  next_at timestamptz;
  left_ms bigint;
  turn_ms bigint;
begin
  select * into open_season
  from public.seasons
  where id = target_season;

  if open_season.id is null or open_season.status is distinct from 'active' then
    delete from public.turn_clocks
    where season_id = target_season
      and kind = 'lock';
    return;
  end if;

  turn_ms := open_season.turn_hours::bigint * 3600000;

  for club in
    select teams.id
    from public.teams
    where teams.season_id = target_season
      and teams.practice = false
  loop
    next_id := null;
    next_at := null;
    select games.id, games.starts_at
    into next_id, next_at
    from public.games
    where games.season_id = target_season
      and games.status = 'scheduled'
      and games.is_practice = false
      and (games.home_team_id = club or games.away_team_id = club)
      and not exists (
        select 1
        from public.games as earlier
        where earlier.season_id = target_season
          and earlier.status = 'scheduled'
          and earlier.is_practice = false
          and earlier.id <> games.id
          and (earlier.home_team_id = club or earlier.away_team_id = club)
          and earlier.starts_at < games.starts_at
      )
    order by games.starts_at, games.id
    limit 1;

    if next_id is null
      or exists (
        select 1
        from public.lineup_locks
        where lineup_locks.game_id = next_id
          and lineup_locks.team_id = club
      )
      or not private.batting_order_ready(club)
    then
      delete from public.turn_clocks
      where season_id = target_season
        and kind = 'lock'
        and team_id = club;
      continue;
    end if;

    left_ms := private.window_millis(
      now(),
      next_at,
      open_season.interaction_any_time,
      open_season.window_start_minute,
      open_season.window_end_minute,
      open_season.interaction_timezone
    );

    if next_at > now() and left_ms > turn_ms then
      delete from public.turn_clocks
      where season_id = target_season
        and kind = 'lock'
        and team_id = club;
      continue;
    end if;

    delete from public.turn_clocks
    where season_id = target_season
      and kind = 'lock'
      and team_id = club
      and subject_id is distinct from next_id;

    perform private.keep_turn_clock(target_season, 'lock', next_id, club, 'lock', next_at);
  end loop;
end;
$func$;

revoke all on function private.refresh_lock_clocks(uuid) from public, anon, authenticated, service_role;

create function private.refresh_turn_clocks(target_season uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $func$
begin
  if target_season is null then
    return;
  end if;
  perform private.refresh_draft_clock(target_season);
  perform private.refresh_bid_clocks(target_season);
  perform private.refresh_tryout_clocks(target_season);
  perform private.refresh_lock_clocks(target_season);
end;
$func$;

revoke all on function private.refresh_turn_clocks(uuid) from public, anon, authenticated, service_role;

create function private.take_turn(clock public.turn_clocks)
returns void
language plpgsql
security definer
set search_path = ''
as $func$
declare
  coach uuid;
  kid uuid;
  prior_sub text;
  prior_claims text;
begin
  select teams.coach_id into coach
  from public.teams
  where teams.id = clock.team_id;

  if coach is null then
    raise exception 'THAT TEAM IS NOT HERE';
  end if;

  prior_sub := current_setting('request.jwt.claim.sub', true);
  prior_claims := current_setting('request.jwt.claims', true);
  perform set_config('request.jwt.claim.sub', coach::text, true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', coach)::text, true);

  begin
    if clock.kind = 'draft' then
      select players.id into kid
      from public.players
      where players.season_id = clock.season_id
        and players.team_id is null
        and players.offer is null
      order by random()
      limit 1;
      if kid is null then
        raise exception 'NO KIDS LEFT';
      end if;
      perform private.draft_pick(clock.season_id, kid);
    elsif clock.kind = 'bid' then
      select bids.player_id into kid
      from public.recruit_bids as bids
      where bids.id = clock.subject_id;
      if kid is null then
        raise exception 'THAT BID IS NOT OPEN';
      end if;
      perform private.pass_recruit(kid);
    elsif clock.kind = 'tryout' then
      perform private.pass_recruit(clock.subject_id);
    elsif clock.kind = 'lock' then
      perform private.lock_lineup(clock.subject_id);
    else
      raise exception 'THAT TURN IS NOT HERE';
    end if;
    perform set_config('request.jwt.claim.sub', coalesce(prior_sub, ''), true);
    perform set_config('request.jwt.claims', coalesce(prior_claims, ''), true);
  exception
    when others then
      perform set_config('request.jwt.claim.sub', coalesce(prior_sub, ''), true);
      perform set_config('request.jwt.claims', coalesce(prior_claims, ''), true);
      raise;
  end;
end;
$func$;

comment on function private.take_turn(public.turn_clocks) is
  'Takes a blocking turn for the club on the clock. A draft pick is random, a bid or tryout is a pass, and a ready card locks.';

revoke all on function private.take_turn(public.turn_clocks) from public, anon, authenticated, service_role;

create function private.settle_due_turns()
returns void
language plpgsql
security definer
set search_path = ''
as $func$
declare
  sid uuid;
  clock public.turn_clocks;
begin
  for sid in
    select seasons.id
    from public.seasons
    where seasons.status in ('drafting', 'active')
  loop
    perform private.refresh_turn_clocks(sid);
  end loop;

  for clock in
    select *
    from public.turn_clocks
    where due_at <= now()
    order by due_at, id
    for update skip locked
  loop
    begin
      perform private.take_turn(clock);
    exception
      when others then
        raise warning 'TURN % SKIPPED: %', clock.id, sqlerrm;
        update public.turn_clocks
        set due_at = now() + interval '15 minutes'
        where id = clock.id;
    end;
  end loop;
end;
$func$;

comment on function private.settle_due_turns() is
  'Opens clocks that are due to appear, then takes every turn whose time is up.';

revoke all on function private.settle_due_turns() from public, anon, authenticated, service_role;

create function public.settle_due_turns()
returns void
language plpgsql
security definer
set search_path = ''
as $func$
declare
  uid uuid := (select auth.uid());
begin
  if uid is null or not exists (select 1 from public.profiles where id = uid) then
    raise exception 'SIGN IN FIRST';
  end if;
  perform private.settle_due_turns();
end;
$func$;

comment on function public.settle_due_turns() is
  'A signed-in coach asks the clock to take turns that are already due.';

revoke all on function public.settle_due_turns() from public, anon, service_role;
grant execute on function public.settle_due_turns() to authenticated;

create or replace function private.process_due_games()
returns void
language plpgsql
security definer
set search_path = ''
as $func$
declare
  gid uuid;
begin
  perform private.settle_due_turns();
  for gid in
    select games.id
    from public.games as games
    where games.status = 'scheduled'
      and games.is_practice = false
      and games.starts_at <= now()
    order by games.starts_at, games.id
  loop
    begin
      perform private.settle_due_game(gid);
    exception
      when others then
        raise warning 'OFFICIAL GAME % SKIPPED: %', gid, sqlerrm;
    end;
  end loop;
  perform private.recruit_for_played_days();
  perform private.recruit_quiet_days();
  perform private.close_due_bids();
end;
$func$;

comment on function private.process_due_games() is
  'Takes due turns, plays due official games, adds that day''s recruits, rolls a quiet day, and settles recruits whose coaches have chosen.';

revoke all on function private.process_due_games() from public, anon, authenticated, service_role;

create function private.turn_clocks_touch()
returns trigger
language plpgsql
security definer
set search_path = ''
as $func$
declare
  sid uuid;
begin
  if tg_table_name = 'draft_state' then
    sid := coalesce(new.season_id, old.season_id);
    perform private.refresh_draft_clock(sid);
  elsif tg_table_name = 'recruit_bids' then
    sid := coalesce(new.season_id, old.season_id);
    perform private.refresh_bid_clocks(sid);
  elsif tg_table_name = 'recruit_passes' then
    sid := coalesce(new.season_id, old.season_id);
    perform private.refresh_bid_clocks(sid);
    perform private.refresh_tryout_clocks(sid);
  elsif tg_table_name = 'players' then
    if tg_op = 'UPDATE'
      and new.offer is not distinct from old.offer
      and new.team_id is not distinct from old.team_id
    then
      return new;
    end if;
    sid := coalesce(new.season_id, old.season_id);
    perform private.refresh_tryout_clocks(sid);
    perform private.refresh_bid_clocks(sid);
  elsif tg_table_name = 'lineups' then
    select teams.season_id into sid
    from public.teams
    where teams.id = coalesce(new.team_id, old.team_id);
    perform private.refresh_lock_clocks(sid);
  elsif tg_table_name = 'lineup_locks' then
    select games.season_id into sid
    from public.games
    where games.id = coalesce(new.game_id, old.game_id);
    perform private.refresh_lock_clocks(sid);
  elsif tg_table_name = 'games' then
    sid := coalesce(new.season_id, old.season_id);
    perform private.refresh_lock_clocks(sid);
  elsif tg_table_name = 'seasons' then
    sid := coalesce(new.id, old.id);
    perform private.refresh_turn_clocks(sid);
  elsif tg_table_name = 'teams' then
    sid := coalesce(new.season_id, old.season_id);
    perform private.refresh_turn_clocks(sid);
  end if;
  return coalesce(new, old);
end;
$func$;

revoke all on function private.turn_clocks_touch() from public, anon, authenticated, service_role;

create trigger turn_clocks_draft
  after insert or update or delete on public.draft_state
  for each row execute function private.turn_clocks_touch();

create trigger turn_clocks_bids
  after insert or update or delete on public.recruit_bids
  for each row execute function private.turn_clocks_touch();

create trigger turn_clocks_passes
  after insert or update or delete on public.recruit_passes
  for each row execute function private.turn_clocks_touch();

create trigger turn_clocks_players
  after insert or update or delete on public.players
  for each row execute function private.turn_clocks_touch();

create trigger turn_clocks_lineups
  after insert or update or delete on public.lineups
  for each row execute function private.turn_clocks_touch();

create trigger turn_clocks_locks
  after insert or delete on public.lineup_locks
  for each row execute function private.turn_clocks_touch();

create trigger turn_clocks_games
  after insert or update or delete on public.games
  for each row execute function private.turn_clocks_touch();

create trigger turn_clocks_seasons
  after update on public.seasons
  for each row execute function private.turn_clocks_touch();

create trigger turn_clocks_teams
  after insert or update or delete on public.teams
  for each row execute function private.turn_clocks_touch();

select private.refresh_turn_clocks(id)
from public.seasons
where status in ('drafting', 'active');


drop function public.create_season(text, integer[], integer, integer, integer, boolean);
drop function private.create_season(text, integer[], integer, integer, integer, boolean);

create function private.create_season(
  season_name text,
  weekdays integer[],
  practice_days integer,
  season_weeks integer,
  rounds integer,
  dev_mode boolean,
  any_time boolean,
  start_minute integer,
  end_minute integer,
  window_zone text,
  hours integer
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $func$
declare
  uid uuid := (select auth.uid());
  new_id uuid;
  rules public.game_settings;
  cleaned text;
  cap integer;
  zone text;
begin
  if uid is null or not exists (select 1 from public.profiles where id = uid) then
    raise exception 'SIGN IN FIRST';
  end if;

  cleaned := upper(regexp_replace(btrim(coalesce(season_name, '')), '\s+', ' ', 'g'));
  if cleaned !~ '^[A-Z0-9][A-Z0-9 .'']{0,15}$' and cleaned !~ '^[A-Z0-9][A-Z0-9 .''-]{0,15}$' then
    raise exception 'USE 1 TO 16 LETTERS, NUMBERS, SPACES, OR . '' -';
  end if;
  if char_length(cleaned) < 1 or char_length(cleaned) > 16 then
    raise exception 'USE 1 TO 16 LETTERS, NUMBERS, SPACES, OR . '' -';
  end if;
  if not private.weekdays_ok(weekdays) then
    raise exception 'PICK AT LEAST ONE DAY';
  end if;
  if practice_days is null or practice_days < 1 or practice_days > 14 then
    raise exception 'PRACTICE DAYS MUST BE FROM 1 TO 14';
  end if;
  if season_weeks is null or season_weeks < 1 or season_weeks > 20 then
    raise exception 'WEEKS MUST BE FROM 1 TO 20';
  end if;
  if hours is null or hours < 1 or hours > 24 then
    raise exception 'TURN IS FROM 1 TO 24 HOURS';
  end if;

  zone := btrim(coalesce(window_zone, ''));
  if zone = '' or not exists (select 1 from pg_catalog.pg_timezone_names where name = zone) then
    raise exception 'THAT TIME ZONE IS NOT HERE';
  end if;
  if any_time then
    start_minute := null;
    end_minute := null;
  elsif private.window_minutes(start_minute, end_minute) is null
    or private.window_minutes(start_minute, end_minute) < 120
  then
    raise exception 'WINDOW IS AT LEAST 2 HOURS';
  end if;

  rules := private.current_settings();
  cap := (rules.settings ->> 'default_roster_cap')::integer;
  if rounds is null or rounds < 9 then
    raise exception 'DRAFT ROUNDS START AT 9';
  end if;
  if rounds > cap then
    raise exception 'DRAFT ROUNDS MUST FIT THE ROSTER';
  end if;

  insert into public.seasons (
    name,
    commissioner_id,
    status,
    official_weekdays,
    practice_every_days,
    weeks,
    draft_rounds,
    roster_cap,
    settings_version,
    dev_mode,
    interaction_any_time,
    window_start_minute,
    window_end_minute,
    interaction_timezone,
    turn_hours
  )
  values (
    cleaned,
    uid,
    'forming',
    (select array_agg(day order by day) from unnest(weekdays) as day),
    practice_days,
    season_weeks,
    rounds,
    cap,
    rules.version,
    dev_mode,
    any_time,
    start_minute,
    end_minute,
    zone,
    hours
  )
  returning id into new_id;

  return new_id;
end;
$func$;

comment on function private.create_season(text, integer[], integer, integer, integer, boolean, boolean, integer, integer, text, integer) is
  'A commissioner opens a season. Draft rounds start at 9. The daily window is at least 2 hours unless any time is set. A turn is 1 to 24 hours of that window.';

revoke all on function private.create_season(text, integer[], integer, integer, integer, boolean, boolean, integer, integer, text, integer) from public, anon, authenticated, service_role;
grant execute on function private.create_season(text, integer[], integer, integer, integer, boolean, boolean, integer, integer, text, integer) to authenticated;

create function public.create_season(
  season_name text,
  official_weekdays integer[],
  practice_every_days integer,
  weeks integer,
  draft_rounds integer,
  dev_mode boolean,
  interaction_any_time boolean,
  window_start_minute integer,
  window_end_minute integer,
  interaction_timezone text,
  turn_hours integer
)
returns uuid
language sql
security invoker
set search_path = ''
as $func$
  select private.create_season(
    season_name,
    official_weekdays,
    practice_every_days,
    weeks,
    draft_rounds,
    dev_mode,
    interaction_any_time,
    window_start_minute,
    window_end_minute,
    interaction_timezone,
    turn_hours
  );
$func$;

comment on function public.create_season(text, integer[], integer, integer, integer, boolean, boolean, integer, integer, text, integer) is
  'Signed-in coach opens a season. The window is local to interaction_timezone. ANY TIME counts every hour. turn_hours is 1 to 24.';

revoke all on function public.create_season(text, integer[], integer, integer, integer, boolean, boolean, integer, integer, text, integer) from public, anon;
grant execute on function public.create_season(text, integer[], integer, integer, integer, boolean, boolean, integer, integer, text, integer) to authenticated;

create or replace function private.enter_recruit_bid(target_player uuid, offer integer)
returns void
language plpgsql
security definer
set search_path = ''
as $func$
declare
  uid uuid := (select auth.uid());
  kid public.players;
  club public.teams;
  open_season public.seasons;
  bid public.recruit_bids;
  due_caps integer;
  standing integer;
  on_team integer;
  new_bid uuid;
begin
  if uid is null or not exists (select 1 from public.profiles where id = uid) then
    raise exception 'SIGN IN FIRST';
  end if;
  if offer is null or offer < 1 then
    raise exception 'BID AT LEAST 1 BC';
  end if;
  if offer > 1000000 then
    raise exception 'THAT BID IS TOO HIGH';
  end if;

  select * into kid
  from public.players
  where id = target_player
  for update;

  if kid.id is null then
    raise exception 'THAT KID IS NOT HERE';
  end if;
  if kid.team_id is not null or kid.offer is null then
    raise exception 'THAT KID IS NOT ON THE BOARD';
  end if;
  if kid.offer = 'tryout' then
    raise exception 'A TRYOUT DOES NOT OPEN A BID';
  end if;
  if kid.offer is distinct from 'price' then
    raise exception 'THAT KID IS NOT ON THE BOARD';
  end if;

  select * into open_season
  from public.seasons
  where id = kid.season_id;

  if open_season.id is null or open_season.status is distinct from 'active' then
    raise exception 'RECRUITING WAITS FOR THE SEASON';
  end if;

  select * into club
  from public.teams
  where season_id = kid.season_id
    and coach_id = uid
    and practice = false;

  if club.id is null then
    raise exception 'YOU ARE NOT IN THIS SEASON';
  end if;

  select * into bid
  from public.recruit_bids
  where player_id = kid.id
    and status = 'open'
  for update;

  perform 1
  from public.teams
  where teams.id = club.id
     or (bid.id is not null and teams.id = bid.high_team_id)
  order by teams.id
  for update;

  select * into club
  from public.teams
  where teams.id = club.id;

  select count(*) into on_team
  from public.players
  where team_id = club.id;

  if on_team >= open_season.roster_cap then
    raise exception 'RELEASE SOMEONE FIRST';
  end if;

  if exists (
    select 1
    from public.recruit_passes
    where player_id = kid.id
      and team_id = club.id
      and choice = 'pass'
  ) then
    raise exception 'YOU PASSED ON THIS KID';
  end if;

  if bid.id is null then
    if offer not in (1, 2, 3) then
      raise exception 'BID 1, 2, OR 3 BC';
    end if;
    due_caps := offer;
    begin
      insert into public.recruit_bids (
        player_id,
        season_id,
        status,
        reputation_bid,
        bottlecap_bid,
        high_team_id,
        closes_at
      )
      values (
        kid.id,
        kid.season_id,
        'open',
        0,
        due_caps,
        club.id,
        now() + interval '24 hours'
      )
      returning id into new_bid;

      update public.teams
      set reputation = reputation - 1,
          bottlecaps = bottlecaps - due_caps
      where id = club.id
        and reputation >= 1
        and bottlecaps >= due_caps;

      if not found then
        raise exception 'CANNOT AFFORD THIS KID';
      end if;

      insert into public.recruit_offers (
        bid_id,
        season_id,
        team_id,
        reputation_offered,
        bottlecaps_offered,
        covered
      )
      values (new_bid, kid.season_id, club.id, 0, due_caps, false);
      perform private.settle_recruit(kid.id);
      return;
    exception
      when unique_violation then
        null;
    end;

    select * into bid
    from public.recruit_bids
    where player_id = kid.id
      and status = 'open'
    for update;

    if bid.id is null then
      raise exception 'THAT BID DID NOT OPEN';
    end if;
  end if;

  if exists (
    select 1
    from public.recruit_offers
    where bid_id = bid.id
      and team_id = club.id
  ) then
    raise exception 'YOU ARE ALREADY IN THIS BID';
  end if;

  standing := bid.bottlecap_bid;
  if offer not in (standing + 1, standing + 2, standing + 3) then
    raise exception 'RAISE BY 1, 2, OR 3 BC';
  end if;

  if club.reputation < 1 then
    raise exception 'CANNOT PAY THE REPUTATION';
  end if;

  if club.bottlecaps < offer then
    raise exception 'CANNOT PAY THE BOTTLECAPS';
  end if;

  perform private.refund_recruit_offer(bid.id, bid.high_team_id);

  update public.teams
  set reputation = reputation - 1,
      bottlecaps = bottlecaps - offer
  where id = club.id
    and reputation >= 1
    and bottlecaps >= offer;

  if not found then
    raise exception 'CANNOT AFFORD THIS KID';
  end if;

  insert into public.recruit_offers (
    bid_id,
    season_id,
    team_id,
    reputation_offered,
    bottlecaps_offered,
    covered
  )
  values (bid.id, kid.season_id, club.id, 0, offer, false);

  update public.recruit_bids
  set reputation_bid = 0,
      bottlecap_bid = offer,
      high_team_id = club.id
  where id = bid.id;
  perform private.settle_recruit(kid.id);
end;
$func$;

comment on function private.enter_recruit_bid(uuid, integer) is
  'Opens a bottlecap bid at 1, 2, or 3. A later coach raises that bid by 1, 2, or 3, spends 1 reputation, and takes the lead. The previous leader is refunded the bottlecaps. The reputation stays spent.';

revoke all on function private.enter_recruit_bid(uuid, integer) from public, anon, authenticated, service_role;

create or replace function public.enter_recruit_bid(player_id uuid, bottlecaps integer)
returns void
language sql
security definer
set search_path = ''
as $func$
  select private.enter_recruit_bid(player_id, bottlecaps);
$func$;

comment on function public.enter_recruit_bid(uuid, integer) is
  'The signed-in coach enters a priced recruit. bottlecaps is 1, 2, or 3 when the bid is new, or the high bid plus 1, 2, or 3. The call spends 1 reputation.';

revoke all on function public.enter_recruit_bid(uuid, integer) from public, anon, service_role;
grant execute on function public.enter_recruit_bid(uuid, integer) to authenticated;


create or replace function private.raise_recruit_bid(target_player uuid, offer integer)
returns void
language plpgsql
security definer
set search_path = ''
as $func$
declare
  uid uuid := (select auth.uid());
  kid public.players;
  club public.teams;
  bid public.recruit_bids;
  mine public.recruit_offers;
  due_caps integer;
  delta_caps integer;
begin
  if uid is null or not exists (select 1 from public.profiles where id = uid) then
    raise exception 'SIGN IN FIRST';
  end if;
  if offer is null or offer < 1 or offer > 3 then
    raise exception 'RAISE BY 1, 2, OR 3 BC';
  end if;

  select * into kid
  from public.players
  where id = target_player
  for update;

  if kid.id is null or kid.team_id is not null or kid.offer is distinct from 'price' then
    raise exception 'THAT KID IS NOT ON THE BOARD';
  end if;

  select * into bid
  from public.recruit_bids
  where player_id = kid.id
    and status = 'open'
  for update;

  if bid.id is null then
    raise exception 'THAT BID IS NOT OPEN';
  end if;
  if bid.bottlecap_bid > 1000000 - offer then
    raise exception 'THAT BID IS TOO HIGH';
  end if;

  select * into club
  from public.teams
  where season_id = kid.season_id
    and coach_id = uid
    and practice = false;

  if club.id is null then
    raise exception 'YOU ARE NOT IN THIS SEASON';
  end if;

  perform 1
  from public.teams
  where teams.id = club.id
     or teams.id = bid.high_team_id
  order by teams.id
  for update;

  select * into club
  from public.teams
  where teams.id = club.id;

  if club.id is null then
    raise exception 'YOU ARE NOT IN THIS SEASON';
  end if;

  select * into mine
  from public.recruit_offers
  where bid_id = bid.id
    and team_id = club.id
  for update;

  if mine.id is null then
    raise exception 'YOU ARE NOT IN THIS BID';
  end if;

  if exists (
    select 1
    from public.recruit_passes
    where player_id = kid.id
      and team_id = club.id
      and choice = 'pass'
  ) then
    raise exception 'YOU PASSED ON THIS KID';
  end if;

  if (
    select count(*)
    from public.players
    where team_id = club.id
  ) >= (
    select roster_cap
    from public.seasons
    where id = kid.season_id
  ) then
    raise exception 'RELEASE SOMEONE FIRST';
  end if;

  due_caps := bid.bottlecap_bid + offer;

  if club.id = bid.high_team_id then
    delta_caps := due_caps - mine.bottlecaps_offered;
    if delta_caps < 1 then
      raise exception 'CANNOT PAY THE BOTTLECAPS';
    end if;
    if club.reputation < 1 then
      raise exception 'CANNOT PAY THE REPUTATION';
    end if;
    if club.bottlecaps < delta_caps then
      raise exception 'CANNOT PAY THE BOTTLECAPS';
    end if;

    update public.teams
    set reputation = reputation - 1,
        bottlecaps = bottlecaps - delta_caps
    where id = club.id
      and reputation >= 1
      and bottlecaps >= delta_caps;

    if not found then
      raise exception 'CANNOT AFFORD THIS KID';
    end if;

    update public.recruit_offers
    set reputation_offered = 0,
        bottlecaps_offered = due_caps,
        covered = false
    where id = mine.id;

    update public.recruit_bids
    set reputation_bid = 0,
        bottlecap_bid = due_caps
    where id = bid.id;
    perform private.settle_recruit(kid.id);
    return;
  end if;

  if club.reputation < 1 then
    raise exception 'CANNOT PAY THE REPUTATION';
  end if;
  if club.bottlecaps < due_caps then
    raise exception 'CANNOT PAY THE BOTTLECAPS';
  end if;

  perform private.refund_recruit_offer(bid.id, bid.high_team_id);

  update public.teams
  set reputation = reputation - 1,
      bottlecaps = bottlecaps - due_caps
  where id = club.id
    and reputation >= 1
    and bottlecaps >= due_caps;

  if not found then
    raise exception 'CANNOT AFFORD THIS KID';
  end if;

  update public.recruit_offers
  set reputation_offered = 0,
      bottlecaps_offered = due_caps,
      covered = false
  where id = mine.id;

  update public.recruit_bids
  set reputation_bid = 0,
      bottlecap_bid = due_caps,
      high_team_id = club.id
  where id = bid.id;
  perform private.settle_recruit(kid.id);
end;
$func$;

comment on function private.raise_recruit_bid(uuid, integer) is
  'Adds 1, 2, or 3 bottlecaps to the high bid and spends 1 reputation. The leader pays only that increase. A coach who is not leading pays the new total, and the previous leader gets the bottlecaps back. The reputation stays spent.';

revoke all on function private.raise_recruit_bid(uuid, integer) from public, anon, authenticated, service_role;

create or replace function public.raise_recruit_bid(player_id uuid, bottlecaps integer)
returns void
language sql
security definer
set search_path = ''
as $func$
  select private.raise_recruit_bid(player_id, bottlecaps);
$func$;

comment on function public.raise_recruit_bid(uuid, integer) is
  'The signed-in coach raises an open bid they have entered by 1, 2, or 3 bottlecaps. The call spends 1 reputation.';

revoke all on function public.raise_recruit_bid(uuid, integer) from public, anon, service_role;
grant execute on function public.raise_recruit_bid(uuid, integer) to authenticated;

