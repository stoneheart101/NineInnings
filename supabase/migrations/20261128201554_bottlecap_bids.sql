-- Bids are bottlecaps. Each bid spends 1 reputation immediately and does not hold it.
-- A tryout joins the lowest reputation club that wants the kid.
-- The first official game that kid plays keeps the kid only on a win.

update public.teams as club
set reputation = club.reputation + owed.reputation
from (
  select offer.team_id, sum(offer.reputation_offered)::integer as reputation
  from public.recruit_offers as offer
  join public.recruit_bids as bid on bid.id = offer.bid_id
  where bid.status = 'open'
    and offer.reputation_offered > 0
  group by offer.team_id
) as owed
where club.id = owed.team_id;

update public.recruit_offers as offer
set reputation_offered = 0,
    covered = false
from public.recruit_bids as bid
where bid.id = offer.bid_id
  and bid.status = 'open'
  and (offer.reputation_offered <> 0 or offer.covered);

update public.recruit_bids
set reputation_bid = 0
where status = 'open'
  and reputation_bid <> 0;

create or replace function private.enter_recruit_bid(target_player uuid)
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
  on_team integer;
  new_bid uuid;
begin
  if uid is null or not exists (select 1 from public.profiles where id = uid) then
    raise exception 'SIGN IN FIRST';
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

  select quoted.bottlecaps
  into due_caps
  from private.coach_recruit_price(club.id, kid.id) as quoted;

  if bid.id is null then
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

  due_caps := greatest(due_caps, bid.bottlecap_bid);

  if club.reputation < 1 or club.bottlecaps < due_caps then
    raise exception 'CANNOT AFFORD THIS KID';
  end if;

  update public.teams
  set reputation = reputation - 1
  where id = club.id
    and reputation >= 1;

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
  values (bid.id, kid.season_id, club.id, 0, 0, false);
  perform private.settle_recruit(kid.id);
end;
$func$;

create or replace function private.raise_recruit_bid(target_player uuid, purse text)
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
  price_caps integer;
  due_caps integer;
  delta_caps integer;
begin
  if uid is null or not exists (select 1 from public.profiles where id = uid) then
    raise exception 'SIGN IN FIRST';
  end if;
  if purse is distinct from 'bottlecaps' then
    raise exception 'A BID IS BOTTLECAPS';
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

  select quoted.bottlecaps
  into price_caps
  from private.coach_recruit_price(club.id, kid.id) as quoted;

  due_caps := greatest(price_caps, bid.bottlecap_bid + 1);
  delta_caps := due_caps - mine.bottlecaps_offered;

  if club.id = bid.high_team_id then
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

create or replace function private.cover_recruit_bid(target_player uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $func$
begin
  if target_player is null then
    raise exception 'A BID IS BOTTLECAPS';
  end if;
  raise exception 'A BID IS BOTTLECAPS';
end;
$func$;
create or replace function private.pass_recruit(target_player uuid)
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
  prior text;
  next_team uuid;
begin
  if uid is null or not exists (select 1 from public.profiles where id = uid) then
    raise exception 'SIGN IN FIRST';
  end if;

  select * into kid
  from public.players
  where id = target_player
  for update;

  if kid.id is null or kid.team_id is not null or kid.offer is null then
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
     or (
       bid.id is not null
       and (
         teams.id = bid.high_team_id
         or exists (
           select 1
           from public.recruit_offers
           where recruit_offers.bid_id = bid.id
             and recruit_offers.team_id = teams.id
         )
       )
     )
  order by teams.id
  for update;

  select * into club
  from public.teams
  where teams.id = club.id;

  if club.id is null then
    raise exception 'YOU ARE NOT IN THIS SEASON';
  end if;

  select choice into prior
  from public.recruit_passes
  where player_id = kid.id
    and team_id = club.id;

  if prior = 'pass' then
    perform private.settle_recruit(kid.id);
    return;
  end if;
  if prior is not null then
    raise exception 'YOU ALREADY CHOSE';
  end if;

  insert into public.recruit_passes (player_id, season_id, team_id, choice)
  values (kid.id, kid.season_id, club.id, 'pass');

  if kid.offer = 'tryout' then
    perform private.settle_recruit(kid.id);
    return;
  end if;

  if kid.offer is distinct from 'price' then
    raise exception 'THAT KID IS NOT ON THE BOARD';
  end if;

  if bid.id is not null and bid.high_team_id = club.id then
    perform private.refund_recruit_offer(bid.id, club.id);

    select offers.team_id into next_team
    from public.recruit_offers as offers
    join public.teams as clubs_row on clubs_row.id = offers.team_id
    where offers.bid_id = bid.id
      and offers.team_id <> club.id
      and clubs_row.practice = false
      and not exists (
        select 1
        from public.recruit_passes as passed
        where passed.player_id = kid.id
          and passed.team_id = offers.team_id
          and passed.choice = 'pass'
      )
      and clubs_row.bottlecaps >= bid.bottlecap_bid
      and (
        select count(*)
        from public.players as roster
        where roster.team_id = clubs_row.id
      ) < open_season.roster_cap
    order by offers.created_at, offers.id
    limit 1;

    if next_team is null then
      update public.recruit_bids
      set status = 'closed'
      where id = bid.id;
    else
      update public.teams
      set bottlecaps = bottlecaps - bid.bottlecap_bid
      where id = next_team
        and bottlecaps >= bid.bottlecap_bid;

      if not found then
        update public.recruit_bids
        set status = 'closed'
        where id = bid.id;
      else
        update public.recruit_offers
        set reputation_offered = 0,
            bottlecaps_offered = bid.bottlecap_bid,
            covered = false
        where bid_id = bid.id
          and team_id = next_team;

        update public.recruit_bids
        set high_team_id = next_team,
            reputation_bid = 0
        where id = bid.id;
      end if;
    end if;
  end if;

  perform private.settle_recruit(kid.id);
end;
$func$;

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
          bottlecap_cost = cap_cost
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


comment on function private.enter_recruit_bid(uuid) is 'Opens a bottlecap bid and spends 1 reputation immediately, or joins an open bid the same way. The bottlecaps are held only while this coach leads. A pass blocks another entry.';

comment on function private.raise_recruit_bid(uuid, text) is 'Raises an open bid by bottlecaps and spends 1 reputation immediately. A new leader pays the new bottlecaps. The previous leader gets the bottlecaps back. The reputation stays spent.';

comment on function private.cover_recruit_bid(uuid) is 'Bottlecap bids do not convert reputation.';

comment on function private.pass_recruit(uuid) is 'This coach leaves the kid. A leading bottlecap hold is refunded. The reputation already spent stays spent. The earliest coach still in who can pay the bottlecaps becomes the leader.';

comment on function private.settle_recruit(uuid) is 'Awards a priced kid when one coach remains and leads the bid. A tryout joins the lowest reputation club that offered and has room, once every coach has chosen.';

comment on function private.resolve_tryouts(uuid) is 'The first official game a tryout plays keeps the kid on a win. Any other result sends the kid back to the board as a priced recruit. A game the kid does not play leaves the tryout in place.';
