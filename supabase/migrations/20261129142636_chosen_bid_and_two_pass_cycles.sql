-- A coach names the bottlecaps. Each entry still spends 1 reputation.
-- Two full passes, every real coach, take a recruit off the board.
-- A kid locked into a game that is not final cannot be released.
-- Day-to-day air moves more often. Scheduled forecasts that have not
-- locked an opening are written again. Finished games stay as they are.

alter table public.players
  add column board_passes smallint not null default 0;

alter table public.players
  add constraint players_board_passes check (board_passes >= 0);

comment on column public.players.board_passes is
  'How many times every real coach has passed this recruit. The second full pass removes the kid. A new stay on the board starts at zero. Coaches do not read this column.';

revoke select (board_passes) on table public.players from public, anon, authenticated, service_role;

create function private.full_pass_leaves(target_player uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $func$
declare
  passes smallint;
begin
  update public.players
  set board_passes = board_passes + 1
  where id = target_player
    and team_id is null
  returning board_passes into passes;

  if passes is null then
    return false;
  end if;

  if passes >= 2 then
    delete from public.players
    where id = target_player
      and team_id is null;
    return true;
  end if;

  return false;
end;
$func$;

comment on function private.full_pass_leaves(uuid) is
  'Counts one round where every real coach passed. The second round deletes the recruit. A kid already on a team is left alone.';

revoke all on function private.full_pass_leaves(uuid) from public, anon, authenticated, service_role;

create or replace function private.settle_recruit(target_player uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $func$
declare
  kid public.players;
  bid public.recruit_bids;
  held public.recruit_offers;
  open_season public.seasons;
  clubs integer;
  answered integer;
  remaining integer;
  last_team uuid;
  on_team integer;
  flat_games integer;
  chosen uuid;
  interested integer;
begin
  select * into kid
  from public.players
  where id = target_player
  for update;

  if kid.id is null or kid.team_id is not null or kid.offer is null then
    return;
  end if;

  select * into open_season
  from public.seasons
  where id = kid.season_id;

  if open_season.id is null or open_season.status is distinct from 'active' then
    return;
  end if;

  select count(*) into clubs
  from public.teams
  where season_id = kid.season_id
    and practice = false;

  if clubs < 1 then
    return;
  end if;

  if kid.offer = 'tryout' then
    select count(*) into answered
    from public.recruit_passes as picks
    join public.teams as clubs_row on clubs_row.id = picks.team_id
    where picks.player_id = kid.id
      and clubs_row.season_id = kid.season_id
      and clubs_row.practice = false;

    if answered < clubs then
      return;
    end if;

    select count(*) into interested
    from public.recruit_passes
    where player_id = kid.id
      and choice = 'tryout';

    if interested = 0 then
      if private.full_pass_leaves(kid.id) then
        return;
      end if;

      delete from public.recruit_passes
      where player_id = kid.id;

      update public.players
      set offer = 'price'
      where id = kid.id
        and team_id is null
        and offer = 'tryout';
      return;
    end if;

    perform 1
    from public.teams
    where id in (
      select team_id
      from public.recruit_passes
      where player_id = kid.id
        and choice = 'tryout'
    )
    order by id
    for update;

    select picks.team_id into chosen
    from public.recruit_passes as picks
    join public.teams as clubs_row on clubs_row.id = picks.team_id
    where picks.player_id = kid.id
      and picks.choice = 'tryout'
      and clubs_row.practice = false
      and (
        select count(*)
        from public.players as roster
        where roster.team_id = clubs_row.id
      ) < open_season.roster_cap
    order by clubs_row.reputation, picks.created_at, clubs_row.id
    limit 1;

    if chosen is null then
      return;
    end if;

    update public.players
    set team_id = chosen,
        tryout_status = 'playing'
    where id = kid.id
      and team_id is null
      and offer = 'tryout';

    delete from public.recruit_passes
    where player_id = kid.id;
    return;
  end if;

  if kid.offer is distinct from 'price' then
    return;
  end if;

  select * into bid
  from public.recruit_bids
  where player_id = kid.id
    and status = 'open'
  for update;

  select count(*) into answered
  from public.recruit_passes as picks
  join public.teams as clubs_row on clubs_row.id = picks.team_id
  where picks.player_id = kid.id
    and picks.choice = 'pass'
    and clubs_row.season_id = kid.season_id
    and clubs_row.practice = false;

  remaining := clubs - answered;

  if remaining <= 0 then
    if bid.id is not null then
      perform 1
      from public.teams
      where id = bid.high_team_id
      for update;

      perform private.refund_recruit_offer(bid.id, bid.high_team_id);

      update public.recruit_bids
      set status = 'closed'
      where id = bid.id;
    end if;

    if private.full_pass_leaves(kid.id) then
      return;
    end if;

    delete from public.recruit_passes
    where player_id = kid.id;
    return;
  end if;

  if bid.id is null or remaining <> 1 then
    return;
  end if;

  select clubs_row.id into last_team
  from public.teams as clubs_row
  where clubs_row.season_id = kid.season_id
    and clubs_row.practice = false
    and not exists (
      select 1
      from public.recruit_passes as picks
      where picks.player_id = kid.id
        and picks.team_id = clubs_row.id
        and picks.choice = 'pass'
    );

  if last_team is distinct from bid.high_team_id then
    return;
  end if;

  perform 1
  from public.teams
  where id = bid.high_team_id
  for update;

  select * into held
  from public.recruit_offers
  where bid_id = bid.id
    and team_id = bid.high_team_id
  for update;

  if held.id is null then
    update public.recruit_bids
    set status = 'closed'
    where id = bid.id;
    return;
  end if;

  select count(*) into on_team
  from public.players
  where team_id = bid.high_team_id;

  if on_team >= open_season.roster_cap then
    return;
  end if;

  flat_games := null;
  if held.covered then
    select (rules.settings ->> 'overpay_penalty_max_games')::integer
    into flat_games
    from public.game_settings as rules
    where rules.version = kid.settings_version
      and jsonb_typeof(rules.settings -> 'overpay_penalty_max_games') = 'number';
    if flat_games is null or flat_games < 1 or flat_games > 20 then
      flat_games := 3;
    end if;
  end if;

  update public.players
  set team_id = bid.high_team_id,
      offer = null,
      reputation_cost = null,
      bottlecap_cost = null,
      preference = null,
      penalty_until_game_id = case
        when held.covered and flat_games > 0 then gen_random_uuid()
        else penalty_until_game_id
      end,
      penalty_games_left = case
        when held.covered and flat_games > 0 then flat_games
        else penalty_games_left
      end
  where id = kid.id;

  update public.recruit_bids
  set status = 'closed'
  where id = bid.id;

  delete from public.recruit_passes
  where player_id = kid.id;
end;
$func$;

comment on function private.settle_recruit(uuid) is
  'Awards a priced kid when one coach remains and leads the bid. A tryout joins the lowest reputation club that offered and has room, once every coach has chosen. When every coach passes, that is one cycle. The second cycle removes the kid.';

create or replace function private.resolve_tryouts(target_game uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $func$
declare
  game public.games;
  kid public.players;
  winner_name text;
  winner_id uuid;
  stayed boolean;
  kid_name text;
  sentence text;
  extra text := '';
  rep_cost integer;
  cap_cost integer;
begin
  select * into game
  from public.games
  where id = target_game
  for update;

  if game.id is null or game.is_practice or game.dev or game.status is distinct from 'final' or game.result is null then
    return;
  end if;

  winner_name := game.result ->> 'winner';
  if winner_name = 'home' then
    winner_id := game.home_team_id;
  elsif winner_name = 'away' then
    winner_id := game.away_team_id;
  else
    winner_id := null;
  end if;

  for kid in
    select players.*
    from public.players
    where players.team_id in (game.home_team_id, game.away_team_id)
      and players.tryout_status = 'playing'
    order by players.id
    for update
  loop
    if not exists (
      select 1
      from jsonb_array_elements(coalesce(game.result -> 'lines', '[]'::jsonb)) as ln
      where nullif(ln ->> 'player_id', '')::uuid = kid.id
    ) and not exists (
      select 1
      from public.lineup_locks as locks
      cross join lateral jsonb_array_elements(coalesce(locks.card -> 'slots', '[]'::jsonb)) as slot(elem)
      where locks.game_id = game.id
        and locks.team_id = kid.team_id
        and nullif(slot.elem ->> 'player_id', '')::uuid = kid.id
    ) then
      continue;
    end if;
    stayed := kid.team_id is not null and kid.team_id = winner_id;
    if stayed then
      update public.players
      set tryout_status = null,
          offer = null,
          reputation_cost = null,
          bottlecap_cost = null,
          preference = null
      where id = kid.id;
    else
      kid_name := upper(btrim(concat_ws(' ', kid.given_name, kid.family_name)));
      if kid_name = '' then
        kid_name := 'KID';
      end if;
      sentence := kid_name || ' HEADED HOME.';
      if position(sentence in coalesce(game.narrative, '')) = 0 then
        extra := btrim(concat_ws(' ', extra, sentence));
      end if;
      rep_cost := kid.reputation_cost;
      cap_cost := kid.bottlecap_cost;
      if rep_cost is null or cap_cost is null then
        select priced.reputation_cost, priced.bottlecap_cost
        into rep_cost, cap_cost
        from private.recruit_asking_price(kid.base_stats, kid.settings_version) as priced;
      end if;
      update public.players
      set team_id = null,
          tryout_status = null,
          offer = 'price',
          reputation_cost = rep_cost,
          bottlecap_cost = cap_cost,
          board_passes = 0
      where id = kid.id;
    end if;
  end loop;

  if extra <> '' then
    update public.games
    set narrative = btrim(concat_ws(' ', nullif(btrim(coalesce(narrative, '')), ''), extra))
    where id = game.id;
  end if;
end;
$func$;

comment on function private.resolve_tryouts(uuid) is
  'The first official game a tryout plays keeps the kid on a win. Any other result sends the kid back to the board as a priced recruit and clears the pass cycles. A game the kid does not play leaves the tryout in place.';

create or replace function private.release_player(target_player uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $func$
declare
  uid uuid := (select auth.uid());
  kid public.players;
  owner uuid;
  game_running boolean := false;
  season_status text;
  rules_version integer;
  rep_cost integer;
  cap_cost integer;
begin
  if uid is null or not exists (select 1 from public.profiles where id = uid) then
    raise exception 'SIGN IN FIRST';
  end if;

  select * into kid
  from public.players
  where id = target_player
  for update;

  if not found then
    raise exception 'THAT KID IS NOT HERE';
  end if;
  if kid.team_id is null then
    raise exception 'THAT KID IS NOT ON YOUR TEAM';
  end if;

  select coach_id into owner
  from public.teams
  where id = kid.team_id
  for update;

  if owner is distinct from uid then
    raise exception 'THAT KID IS NOT ON YOUR TEAM';
  end if;

  if to_regclass('public.games') is not null then
    execute $sql$
      select exists (
        select 1
        from public.games
        where is_practice = false
          and status not in ('scheduled', 'final')
          and (home_team_id = $1 or away_team_id = $1)
      )
    $sql$
    into game_running
    using kid.team_id;
    if game_running then
      raise exception 'A GAME IS IN PROGRESS';
    end if;
  end if;

  if exists (
    select 1
    from public.lineup_locks as locks
    join public.games as games on games.id = locks.game_id
    cross join lateral jsonb_array_elements(coalesce(locks.card -> 'slots', '[]'::jsonb)) as slot(elem)
    where locks.team_id = kid.team_id
      and games.status is distinct from 'final'
      and nullif(slot.elem ->> 'player_id', '')::uuid = kid.id
  ) then
    raise exception 'THAT KID IS LOCKED INTO A GAME';
  end if;

  perform 1
  from public.players
  where team_id = kid.team_id
  order by id
  for update;

  if (
    select count(*)
    from public.players
    where team_id = kid.team_id
  ) <= 9 then
    raise exception 'THE TEAM NEEDS NINE KIDS';
  end if;

  select seasons.status, seasons.settings_version
  into season_status, rules_version
  from public.seasons as seasons
  where seasons.id = kid.season_id;

  if season_status in ('active', 'completed') then
    rep_cost := kid.reputation_cost;
    cap_cost := kid.bottlecap_cost;
    if rep_cost is null or cap_cost is null then
      select priced.reputation_cost, priced.bottlecap_cost
      into rep_cost, cap_cost
      from private.recruit_asking_price(kid.base_stats, rules_version) as priced;
    end if;

    update public.players
    set team_id = null,
        tryout_status = null,
        offer = 'price',
        reputation_cost = rep_cost,
        bottlecap_cost = cap_cost,
        board_passes = 0
    where id = target_player
      and team_id = kid.team_id;
  else
    update public.players
    set team_id = null,
        tryout_status = null,
        offer = null,
        reputation_cost = null,
        bottlecap_cost = null,
        board_passes = 0
    where id = target_player
      and team_id = kid.team_id;
  end if;

  if not found then
    raise exception 'THAT KID IS NOT ON YOUR TEAM';
  end if;

  delete from public.recruit_passes
  where player_id = target_player;

  delete from public.lineups
  where player_id = target_player;
end;
$func$;

comment on function private.release_player(uuid) is
  'The kid''s coach clears team_id and drops that kid from the lineup. A kid on a card that is not final raises THAT KID IS LOCKED INTO A GAME. A roster of nine or fewer raises THE TEAM NEEDS NINE KIDS. Once the season is active or completed, the kid goes to the recruiting board as a priced recruit and the pass cycles start over. A stored price is kept. Otherwise the price comes from the season rules and the kid''s stats. During the draft, the kid returns to the pool.';

drop function public.enter_recruit_bid(uuid);
drop function public.raise_recruit_bid(uuid, text);
drop function private.enter_recruit_bid(uuid);
drop function private.raise_recruit_bid(uuid, text);

create function private.enter_recruit_bid(target_player uuid, offer integer)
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

  standing := greatest(1, bid.bottlecap_bid);
  if offer < standing then
    raise exception 'BID AT LEAST THE HIGH BID';
  end if;

  if club.reputation < 1 then
    raise exception 'CANNOT PAY THE REPUTATION';
  end if;

  if offer = standing then
    if club.bottlecaps < standing then
      raise exception 'CANNOT PAY THE BOTTLECAPS';
    end if;

    update public.teams
    set reputation = reputation - 1
    where id = club.id
      and reputation >= 1;

    if not found then
      raise exception 'CANNOT PAY THE REPUTATION';
    end if;

    insert into public.recruit_offers (
      bid_id,
      season_id,
      team_id,
      reputation_offered,
      bottlecaps_offered,
      covered
    )
    values (bid.id, kid.season_id, club.id, 0, 0, false);
    perform private.settle_recruit(kid.id);
    return;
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
  'Opens a bottlecap bid at the amount this coach names, at least 1, and spends 1 reputation. Matching the high bid joins and holds nothing. A higher amount takes the lead, holds that amount, and refunds the previous leader. The reputation stays spent.';

revoke all on function private.enter_recruit_bid(uuid, integer) from public, anon, authenticated, service_role;

create function public.enter_recruit_bid(player_id uuid, bottlecaps integer)
returns void
language sql
security definer
set search_path = ''
as $func$
  select private.enter_recruit_bid(player_id, bottlecaps);
$func$;

comment on function public.enter_recruit_bid(uuid, integer) is
  'The signed-in coach enters a priced recruit. bottlecaps is the bid, at least 1. The call spends 1 reputation.';

revoke all on function public.enter_recruit_bid(uuid, integer) from public, anon, service_role;
grant execute on function public.enter_recruit_bid(uuid, integer) to authenticated;

create function private.raise_recruit_bid(target_player uuid, offer integer)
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
  'Adds the named bottlecaps to the high bid and spends 1 reputation. The leader pays only that increase. A coach who is not leading pays the new total, and the previous leader gets the bottlecaps back. The reputation stays spent.';

revoke all on function private.raise_recruit_bid(uuid, integer) from public, anon, authenticated, service_role;

create function public.raise_recruit_bid(player_id uuid, bottlecaps integer)
returns void
language sql
security definer
set search_path = ''
as $func$
  select private.raise_recruit_bid(player_id, bottlecaps);
$func$;

comment on function public.raise_recruit_bid(uuid, integer) is
  'The signed-in coach raises an open bid they have entered. bottlecaps is how many to add, at least 1. The call spends 1 reputation.';

revoke all on function public.raise_recruit_bid(uuid, integer) from public, anon, service_role;
grant execute on function public.raise_recruit_bid(uuid, integer) to authenticated;

create or replace function private.advance_air(state jsonb, variability numeric, day_index integer, season_seed bigint)
returns jsonb
language plpgsql
immutable
set search_path = ''
as $func$
declare
  spread numeric := least(greatest(coalesce(variability, 0), 0), 1);
  gate numeric;
  axis_roll numeric;
  dir_roll numeric;
  side numeric;
  second_roll numeric;
  axis text;
  second_axis text;
  direction integer;
  steps integer;
  step integer;
begin
  if spread = 0 or state is null then
    return state;
  end if;

  gate := private.weather_draw(season_seed, 1000 + day_index * 5);
  axis_roll := private.weather_draw(season_seed, 1000 + day_index * 5 + 1);
  dir_roll := private.weather_draw(season_seed, 1000 + day_index * 5 + 2);
  side := private.weather_draw(season_seed, 1000 + day_index * 5 + 3);
  second_roll := private.weather_draw(season_seed, 1000 + day_index * 5 + 4);

  if gate >= (0.78 - spread * 0.56) then
    return state;
  end if;

  axis := case
    when axis_roll < 0.40 then 'sky'
    when axis_roll < 0.70 then 'heat'
    else 'wind'
  end;
  direction := case when dir_roll < 0.5 then -1 else 1 end;
  steps := case
    when side < 0.55 then 1
    when side < 0.85 then 2
    else 3
  end;

  if axis = 'sky' and coalesce(state ->> 'sky', 'clear') = 'clear' and direction < 0 then
    direction := 1;
  elsif axis = 'heat' and state ->> 'heat' = 'cold' and direction < 0 then
    direction := 1;
  elsif axis = 'heat' and state ->> 'heat' = 'hot' and direction > 0 then
    direction := -1;
  elsif axis = 'wind' and coalesce(state ->> 'wind', 'calm') = 'calm' and direction < 0 then
    direction := 1;
  end if;

  if axis = 'wind' and state ->> 'wind_speed' = 'wind' and direction > 0 then
    state := private.air_step(state, 'turn', 1, side);
    steps := steps - 1;
  end if;

  for step in 1..steps loop
    state := private.air_step(state, axis, direction, side);
  end loop;

  if second_roll < (0.45 + spread * 0.25) then
    second_axis := case axis
      when 'sky' then case when second_roll < 0.25 then 'heat' else 'wind' end
      when 'heat' then case when second_roll < 0.25 then 'sky' else 'wind' end
      else case when second_roll < 0.25 then 'sky' else 'heat' end
    end;
    direction := case when second_roll < 0.25 then -1 else 1 end;
    if second_axis = 'sky' and coalesce(state ->> 'sky', 'clear') = 'clear' and direction < 0 then
      direction := 1;
    elsif second_axis = 'heat' and state ->> 'heat' = 'cold' and direction < 0 then
      direction := 1;
    elsif second_axis = 'heat' and state ->> 'heat' = 'hot' and direction > 0 then
      direction := -1;
    elsif second_axis = 'wind' and coalesce(state ->> 'wind', 'calm') = 'calm' and direction < 0 then
      direction := 1;
    end if;
    state := private.air_step(state, second_axis, direction, second_roll);
  end if;

  return state;
end;
$func$;

comment on function private.advance_air(jsonb, numeric, integer, bigint) is
  'The next day''s air. A spread of 0 stays put. Otherwise most days move, often by more than one step, and a second axis moves about half the time.';

update public.games as game
set weather = private.forecast_weather(
  game.season_id,
  game.starts_at,
  game.seed,
  (settings.settings ->> 'weather_variability')::numeric
)
from public.game_settings as settings
where settings.version = game.settings_version
  and game.status = 'scheduled'
  and jsonb_typeof(game.weather -> 'opening') is distinct from 'object';
