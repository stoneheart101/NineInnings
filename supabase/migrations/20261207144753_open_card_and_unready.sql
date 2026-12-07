-- A lock clock opens once a club has nine kids. When it runs out, open
-- positions and open batting spots are filled at random, then the card locks.
-- Fewer than nine kids stays unlocked and forfeits at the start.
-- Starting the draft drops invites that never named a team.

create function private.deal_open_card(target_team uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $func$
declare
  roster integer;
  slot_ids uuid[] := array_fill(null::uuid, array[9]);
  orders integer[] := array_fill(null::integer, array[9]);
  bench uuid[];
  open_slots integer[] := '{}'::integer[];
  open_spots integer[];
  i integer;
  need integer;
  seat record;
begin
  select count(*)
  into roster
  from public.players
  where team_id = target_team;

  if roster < 9 then
    return false;
  end if;

  perform 1
  from public.players
  where team_id = target_team
  order by id
  for update;

  perform 1
  from public.teams
  where id = target_team
  for update;

  select count(*)
  into roster
  from public.players
  where team_id = target_team;

  if roster < 9 then
    return false;
  end if;

  for seat in
    select lineup.slot, lineup.player_id, lineup.batting_order
    from public.lineups as lineup
    join public.players as players
      on players.id = lineup.player_id
     and players.team_id = target_team
    where lineup.team_id = target_team
      and lineup.slot between 1 and 9
  loop
    slot_ids[seat.slot] := seat.player_id;
    orders[seat.slot] := seat.batting_order;
  end loop;

  select coalesce(array_agg(players.id order by random()), '{}'::uuid[])
  into bench
  from public.players as players
  where players.team_id = target_team
    and players.id <> all (coalesce(array_remove(slot_ids, null), '{}'::uuid[]));

  for i in 1..9 loop
    if slot_ids[i] is null then
      open_slots := open_slots || i;
    end if;
  end loop;

  if coalesce(cardinality(bench), 0) < coalesce(cardinality(open_slots), 0) then
    return false;
  end if;

  for i in 1..coalesce(cardinality(open_slots), 0) loop
    slot_ids[open_slots[i]] := bench[i];
  end loop;

  select coalesce(array_agg(n order by random()), '{}'::integer[])
  into open_spots
  from generate_series(1, 9) as series(n)
  where series.n not in (
    select ord
    from unnest(orders) as listed(ord)
    where ord between 1 and 9
  );

  need := 1;
  for i in 1..9 loop
    if orders[i] is null or orders[i] < 1 or orders[i] > 9 then
      orders[i] := open_spots[need];
      need := need + 1;
    end if;
  end loop;

  if (
    select count(distinct ord)
    from unnest(orders) as listed(ord)
    where ord between 1 and 9
  ) is distinct from 9 then
    return false;
  end if;

  delete from public.lineups
  where team_id = target_team;

  insert into public.lineups (team_id, player_id, slot, batting_order)
  select target_team, slot_ids[series.i], series.i, orders[series.i]
  from generate_series(1, 9) as series(i);

  return private.batting_order_ready(target_team);
end;
$func$;

comment on function private.deal_open_card(uuid) is
  'Fills an open nine at random and keeps the positions and batting spots already chosen. Fewer than nine kids returns false and writes nothing.';

revoke all on function private.deal_open_card(uuid) from public, anon, authenticated, service_role;

create or replace function private.refresh_lock_clocks(target_season uuid)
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
      or (
        select count(*)
        from public.players
        where players.team_id = club
      ) < 9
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

comment on function private.refresh_lock_clocks(uuid) is
  'Opens a lock clock for the next official game once the club has nine kids. An open nine or batting order still gets the clock. Fewer than nine kids waits for the forfeit at the start.';

revoke all on function private.refresh_lock_clocks(uuid) from public, anon, authenticated, service_role;

create or replace function private.take_turn(clock public.turn_clocks)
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
      if not private.batting_order_ready(clock.team_id) then
        if not private.deal_open_card(clock.team_id) then
          perform set_config('request.jwt.claim.sub', coalesce(prior_sub, ''), true);
          perform set_config('request.jwt.claims', coalesce(prior_claims, ''), true);
          return;
        end if;
      end if;
      perform private.lock_lineup(clock.subject_id);
    elsif clock.kind = 'trade' then
      perform private.expire_trade(clock.subject_id);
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
  'Takes a blocking turn for the club on the clock. A draft pick is random, a bid or tryout is a pass, an open nine is filled at random and then locks, and a trade expires.';

revoke all on function private.take_turn(public.turn_clocks) from public, anon, authenticated, service_role;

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

  delete from public.season_invite_emails as invited
  where invited.season_id = target_season
    and not exists (
      select 1
      from auth.users as account
      join public.teams as club
        on club.coach_id = account.id
       and club.season_id = target_season
       and club.practice = false
      where lower(btrim(account.email)) = invited.email
    );

  insert into public.draft_state (season_id, pick_index, "order", rounds)
  values (target_season, 0, snake, found_season.draft_rounds);

  update public.seasons
  set status = 'drafting'
  where id = target_season;
end;
$func$;

comment on function private.start_draft(uuid) is
  'The commissioner starts the draft once two clubs have a name. An invite with no team is dropped. Those coaches are not in the order.';

revoke all on function private.start_draft(uuid) from public, anon, authenticated, service_role;
grant execute on function private.start_draft(uuid) to authenticated;

create function private.unready_coaches(target_season uuid)
returns table (label text)
language plpgsql
security definer
set search_path = ''
as $func$
declare
  uid uuid := (select auth.uid());
  mine text;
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

  select lower(btrim(account.email))
  into mine
  from auth.users as account
  where account.id = uid;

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
      else upper(invited.email)
    end
    from public.season_invite_emails as invited
    left join auth.users as account
      on lower(btrim(account.email)) = invited.email
    left join public.profiles as profile
      on profile.id = account.id
    where invited.season_id = target_season
      and invited.email is distinct from coalesce(mine, '')
      and not exists (
        select 1
        from public.teams as club
        where club.season_id = target_season
          and club.coach_id = account.id
          and club.practice = false
      )
    order by invited.created_at, invited.email
  loop
    label := shown;
    return next;
  end loop;
end;
$func$;

comment on function private.unready_coaches(uuid) is
  'Coaches the commissioner should see before the next setup step. YOU means this commissioner has not named a team. Each other line is an invite with no team. A named team is ready.';

revoke all on function private.unready_coaches(uuid) from public, anon, authenticated, service_role;
grant execute on function private.unready_coaches(uuid) to authenticated;

create function public.unready_coaches(season_id uuid)
returns table (label text)
language sql
security invoker
set search_path = ''
as $func$
  select listed.label
  from private.unready_coaches(season_id) as listed;
$func$;

comment on function public.unready_coaches(uuid) is
  'The commissioner reads who has not named a team.';

revoke all on function public.unready_coaches(uuid) from public, anon, service_role;
grant execute on function public.unready_coaches(uuid) to authenticated;
