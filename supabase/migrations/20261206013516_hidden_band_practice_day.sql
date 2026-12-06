-- Hidden ratings stay within 20 of the visible rating they belong to.
-- A practice opens at local midnight after the calendar gap.

create function private.practice_zone(zone text)
returns text
language sql
stable
set search_path = ''
as $func$
  select case
    when exists (
      select 1
      from pg_catalog.pg_timezone_names as names
      where names.name = coalesce(nullif(btrim(zone), ''), 'UTC')
    ) then coalesce(nullif(btrim(zone), ''), 'UTC')
    else 'UTC'
  end;
$func$;

comment on function private.practice_zone(text) is
  'The season timezone when Postgres knows that name. Otherwise UTC.';

revoke all on function private.practice_zone(text) from public, anon, authenticated, service_role;

create function private.practice_opens(last_at timestamptz, days integer, zone text)
returns timestamptz
language plpgsql
stable
set search_path = ''
as $func$
declare
  used text := private.practice_zone(zone);
  local timestamp;
begin
  if last_at is null or days is null or days < 1 then
    return null;
  end if;
  local := date_trunc('day', last_at at time zone used) + make_interval(days => days);
  return local at time zone used;
end;
$func$;

comment on function private.practice_opens(timestamptz, integer, text) is
  'Local midnight, in the season timezone, that many calendar days after the last practice. A daily practice opens at the next midnight.';

revoke all on function private.practice_opens(timestamptz, integer, text) from public, anon, authenticated, service_role;

create function private.roll_hidden(center numeric, spread numeric)
returns integer
language plpgsql
volatile
set search_path = ''
as $func$
declare
  rolled integer := private.roll_stat(center, spread);
  base integer := round(coalesce(center, 50))::integer;
  low integer := greatest(1, base - 20);
  high integer := least(100, base + 20);
begin
  if high < low then
    high := low;
  end if;
  if rolled < low then
    rolled := low;
  end if;
  if rolled > high then
    rolled := high;
  end if;
  if rolled < 1 then
    return 1;
  end if;
  if rolled > 100 then
    return 100;
  end if;
  return rolled;
end;
$func$;

comment on function private.roll_hidden(numeric, numeric) is
  'A hidden rating clustered on one visible rating. It stays within 20 of that rating and still stops at 1 and at 100. The visible rating is rolled on its own.';

revoke all on function private.roll_hidden(numeric, numeric) from public, anon, authenticated, service_role;


create or replace function private.generate_kids(target_season uuid, kid_count integer, purpose text)
returns integer
language plpgsql
security definer
set search_path = ''
as $func$
declare
  found_season public.seasons;
  rules jsonb;
  spread numeric;
  hidden_spread numeric;
  existing integer;
  given text;
  family text;
  nick text;
  kid_sex text;
  contact integer;
  power integer;
  eye integer;
  speed integer;
  glove integer;
  arm integer;
  stamina integer;
  stats jsonb;
  base_rep numeric;
  base_caps numeric;
  strength numeric;
  rep_cost integer;
  cap_cost integer;
  offer_kind text;
  pref text;
  brought text;
begin
  if purpose = 'pool' then
    if kid_count is null or kid_count < 1 or kid_count > 40 then
      raise exception 'CALL BETWEEN 1 AND 40 KIDS';
    end if;
  elsif purpose = 'recruiting' then
    if kid_count is null or kid_count < 1 or kid_count > 80 then
      raise exception 'THAT WAVE IS THE WRONG SIZE';
    end if;
  else
    raise exception 'THAT CALL IS NOT READY';
  end if;

  select * into found_season
  from public.seasons
  where id = target_season
  for update;

  if not found then
    raise exception 'THAT SEASON IS NOT HERE';
  end if;
  if purpose = 'pool' and found_season.status <> 'forming' then
    raise exception 'CALL THE KIDS WHILE THE SEASON IS FORMING';
  end if;
  if purpose = 'recruiting' and found_season.status not in ('active', 'completed') then
    raise exception 'RECRUITING WAITS FOR THE SEASON';
  end if;

  select count(*) into existing
  from public.players
  where season_id = target_season;
  if existing + kid_count > 200 then
    raise exception 'THE BLOCK IS FULL OF KIDS';
  end if;

  select settings into rules
  from public.game_settings
  where version = found_season.settings_version;
  if rules is null or jsonb_typeof(rules -> 'initial_stat_variability') <> 'number' then
    raise exception 'THE SEASON RULES ARE MISSING';
  end if;
  spread := (rules ->> 'initial_stat_variability')::numeric;
  if spread < 0 or spread > 50 then
    raise exception 'THE SEASON RULES ARE MISSING';
  end if;
  hidden_spread := greatest(4, spread / 3);

  if purpose = 'recruiting' then
    if jsonb_typeof(rules -> 'recruiting_base_rep') <> 'number'
      or jsonb_typeof(rules -> 'recruiting_base_caps') <> 'number' then
      raise exception 'THE SEASON RULES ARE MISSING';
    end if;
    base_rep := (rules ->> 'recruiting_base_rep')::numeric;
    base_caps := (rules ->> 'recruiting_base_caps')::numeric;
    if base_rep < 0 or base_rep > 1000 or base_caps < 0 or base_caps > 1000 then
      raise exception 'THE SEASON RULES ARE MISSING';
    end if;
  end if;

  for _step in 1..kid_count loop
    select name, sex into given, kid_sex from private.given_names order by random() limit 1;
    select name into family from private.family_names order by random() limit 1;
    if given is null or family is null or kid_sex is null then
      raise exception 'THE NAME LIST IS EMPTY';
    end if;
    nick := null;
    if random() < 0.08 then
      select name into nick from private.nicknames order by random() limit 1;
    end if;

    contact := private.roll_visible(50, spread);
    power := private.roll_visible(50, spread);
    eye := private.roll_visible(50, spread);
    speed := private.roll_visible(50, spread);
    glove := private.roll_visible(50, spread);
    arm := private.roll_visible(50, spread);
    stamina := private.roll_visible(50, spread);
    stats := jsonb_build_object(
      'contact', contact,
      'power', power,
      'eye', eye,
      'speed', speed,
      'glove', glove,
      'arm', arm,
      'stamina', stamina
    );

    rep_cost := null;
    cap_cost := null;
    offer_kind := null;
    pref := null;
    if purpose = 'recruiting' then
      strength := (contact + power + eye + speed + glove + arm + stamina)::numeric / 7;
      rep_cost := greatest(1, round(base_rep * strength / 50))::integer;
      cap_cost := greatest(1, round(base_caps * strength / 50))::integer;
      if random() < 0.25 then
        offer_kind := 'tryout';
      else
        offer_kind := 'price';
      end if;
      if random() < 0.30 then
        pref := 'underdog';
      end if;
    end if;

    brought := private.roll_home_perk();

    insert into public.players (
      season_id,
      team_id,
      given_name,
      family_name,
      nickname,
      sex,
      flavor,
      base_stats,
      hidden_stats,
      tryout_status,
      penalty_until_game_id,
      experience,
      settings_version,
      reputation_cost,
      bottlecap_cost,
      preference,
      offer,
      home_perk
    )
    values (
      target_season,
      null,
      given,
      family,
      nick,
      kid_sex,
      private.kid_flavor(stats),
      stats,
      jsonb_build_object(
        'barrel_accuracy', private.roll_hidden(contact, hidden_spread),
        'swing_timing', private.roll_hidden(contact, hidden_spread),
        'two_strike_fight', private.roll_hidden(contact, hidden_spread),
        'soft_contact', private.roll_hidden(contact, hidden_spread),
        'consistency', private.roll_hidden(contact, hidden_spread),
        'raw_strength', private.roll_hidden(power, hidden_spread),
        'launch_tendency', private.roll_hidden(power, hidden_spread),
        'backspin_carry', private.roll_hidden(power, hidden_spread),
        'strike_zone_judgment', private.roll_hidden(eye, hidden_spread),
        'pitch_recognition', private.roll_hidden(eye, hidden_spread),
        'patience', private.roll_hidden(eye, hidden_spread),
        'chase_discipline', private.roll_hidden(eye, hidden_spread),
        'first_step', private.roll_hidden(speed, hidden_spread),
        'top_speed', private.roll_hidden(speed, hidden_spread),
        'slide_agility', private.roll_hidden(speed, hidden_spread),
        'baserunning_reads', private.roll_hidden(speed, hidden_spread),
        'hands_softness', private.roll_hidden(glove, hidden_spread),
        'range_first_step', private.roll_hidden(glove, hidden_spread),
        'reaction', private.roll_hidden(glove, hidden_spread),
        'reliability', private.roll_hidden(glove, hidden_spread),
        'arm_strength', private.roll_hidden(arm, hidden_spread),
        'accuracy', private.roll_hidden(arm, hidden_spread),
        'release_quickness', private.roll_hidden(arm, hidden_spread),
        'carry', private.roll_hidden(arm, hidden_spread),
        'fade_resistance', private.roll_hidden(stamina, hidden_spread),
        'late_game_energy', private.roll_hidden(stamina, hidden_spread),
        'recovery', private.roll_hidden(stamina, hidden_spread),
        'heat_weather_tolerance', private.roll_hidden(stamina, hidden_spread),
        'focus_endurance', private.roll_hidden(stamina, hidden_spread)
      ),
      null,
      null,
      0,
      found_season.settings_version,
      rep_cost,
      cap_cost,
      pref,
      offer_kind,
      brought
    );
  end loop;

  return kid_count;
end;
$func$;

comment on function private.generate_kids(uuid, integer, text) is
  'Inserts kids for one season. purpose pool is the forming-season call. purpose recruiting prices each kid from the season rules and the visible stats. About one in four offers a tryout. About one in twenty brings a home help from the kid or the family. Visible stats stay from 21 to 81. Hidden stats cluster on the matching visible stat, stay within 20 of it, and can reach 1 or 100.';

create or replace function private.start_practice(target_team uuid, dev_game boolean)
returns uuid
language plpgsql
security definer
set search_path = ''
as $func$
declare
  uid uuid := (select auth.uid());
  v_coach uuid;
  v_season uuid;
  v_status text;
  v_days integer;
  v_settings integer;
  v_boss uuid;
  v_dev_mode boolean;
  v_zone text;
  v_rules jsonb;
  v_variability numeric;
  v_spread numeric;
  v_hidden_spread numeric;
  seen uuid[];
  fresh uuid[];
  bench uuid[];
  v_last timestamptz;
  v_ready timestamptz;
  v_local timestamp;
  v_foe uuid;
  v_foe_name text;
  v_seed bigint;
  v_starts timestamptz;
  v_weather jsonb;
  v_game uuid;
  v_placed boolean;
  v_attempt integer;
  coach_card jsonb;
  coach_secret jsonb;
  foe_slots jsonb;
  foe_secret jsonb;
  foe_card jsonb;
  slot_no integer := 0;
  gen_id uuid;
  gen_given text;
  gen_family text;
  gen_nick text;
  gen_sex text;
  gen_contact integer;
  gen_power integer;
  gen_eye integer;
  gen_speed integer;
  gen_glove integer;
  gen_arm integer;
  gen_stamina integer;
  gen_base jsonb;
  gen_hidden jsonb;
  v_prior_sub text;
  v_prior_claims text;
  v_reward integer;
  v_status_after text;
  v_narrative text;
begin
  if uid is null or not exists (select 1 from public.profiles where id = uid) then
    raise exception 'SIGN IN FIRST';
  end if;

  select coach_id, season_id
  into v_coach, v_season
  from public.teams
  where id = target_team;

  if not found then
    raise exception 'THAT TEAM IS NOT HERE';
  end if;
  if v_coach is distinct from uid then
    raise exception 'THAT TEAM IS NOT YOURS';
  end if;

  select coalesce(array_agg(seat.player_id order by seat.player_id), '{}'::uuid[])
  into seen
  from public.lineups as seat
  where seat.team_id = target_team;

  select coalesce(array_agg(picked.id order by picked.id), '{}'::uuid[])
  into bench
  from (
    select players.id
    from public.players as players
    where players.team_id = target_team
      and not exists (
        select 1
        from public.lineups as seat
        where seat.team_id = target_team
          and seat.player_id = players.id
      )
    order by players.id
    limit 9
  ) as picked;

  if cardinality(seen) + cardinality(bench) > 0 then
    perform 1
    from public.players
    where id = any (seen || bench)
    order by id
    for update;
  end if;

  select coach_id, season_id
  into v_coach, v_season
  from public.teams
  where id = target_team
  for update;

  if not found or v_coach is distinct from uid then
    raise exception 'THAT TEAM IS NOT YOURS';
  end if;

  select coalesce(array_agg(seat.player_id order by seat.player_id), '{}'::uuid[])
  into fresh
  from public.lineups as seat
  where seat.team_id = target_team;

  if fresh is distinct from seen then
    raise exception 'THE LINEUP CHANGED';
  end if;

  select status, practice_every_days, settings_version, commissioner_id, dev_mode, interaction_timezone
  into v_status, v_days, v_settings, v_boss, v_dev_mode, v_zone
  from public.seasons
  where id = v_season;

  if not found then
    raise exception 'THAT SEASON IS NOT HERE';
  end if;
  if v_status is distinct from 'active' then
    raise exception 'PRACTICE STARTS WHEN THE SEASON DOES';
  end if;
  if v_boss is null then
    raise exception 'THE COMMISSIONER IS NOT HERE';
  end if;

  select max(starts_at)
  into v_last
  from public.games
  where is_practice
    and dev = false
    and (home_team_id = target_team or away_team_id = target_team);

  if not dev_game and not coalesce(v_dev_mode, false) and v_last is not null then
    v_zone := private.practice_zone(v_zone);
    v_ready := private.practice_opens(v_last, v_days, v_zone);
    if v_ready is not null and v_ready > now() then
      v_local := v_ready at time zone v_zone;
      raise exception '%', format(
        'PRACTICE AGAIN %s %s %s · 12:00 AM',
        (array['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'])[extract(dow from v_local)::integer + 1],
        (array['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'])[extract(month from v_local)::integer],
        extract(day from v_local)::integer
      );
    end if;
  end if;

  select settings
  into v_rules
  from public.game_settings
  where version = v_settings;

  if v_rules is null
    or jsonb_typeof(v_rules -> 'weather_variability') <> 'number'
    or jsonb_typeof(v_rules -> 'initial_stat_variability') <> 'number'
    or v_rules ->> 'practice_bottlecap_reward' !~ '^[0-9]+$'
  then
    raise exception 'THE RULES ARE NOT HERE';
  end if;

  v_variability := (v_rules ->> 'weather_variability')::numeric;
  v_spread := (v_rules ->> 'initial_stat_variability')::numeric;
  if v_variability < 0 or v_variability > 1 or v_spread < 0 or v_spread > 50 then
    raise exception 'THE RULES ARE NOT HERE';
  end if;
  v_hidden_spread := greatest(4, v_spread / 3);

  select id
  into v_foe
  from public.teams
  where season_id = v_season
    and practice
  for update;

  if not found then
    v_foe_name := 'NEIGHBORHOOD';
    if exists (
      select 1
      from public.teams
      where season_id = v_season
        and lower(name) = lower(v_foe_name)
    ) then
      v_foe_name := 'THE BLOCK';
    end if;
    if exists (
      select 1
      from public.teams
      where season_id = v_season
        and lower(name) = lower(v_foe_name)
    ) then
      v_foe_name := 'PRACTICE CLUB';
    end if;
    if exists (
      select 1
      from public.teams
      where season_id = v_season
        and lower(name) = lower(v_foe_name)
    ) then
      raise exception 'THE BLOCK IS FULL OF NAMES';
    end if;

    begin
      insert into public.teams (
        season_id,
        coach_id,
        name,
        bottlecaps,
        reputation,
        settings_version,
        practice
      )
      values (v_season, v_boss, v_foe_name, 0, 0, v_settings, true)
      returning id into v_foe;
    exception
      when unique_violation then
        select id
        into v_foe
        from public.teams
        where season_id = v_season
          and practice
        for update;
        if v_foe is null then
          raise exception 'THE BLOCK IS FULL OF NAMES';
        end if;
    end;
  end if;

  select jsonb_build_object(
    'slots', (
      select jsonb_agg(lined.slot_row order by lined.slot_no)
      from (
        select
          n.slot_no,
          jsonb_build_object(
            'slot', n.slot_no,
            'player_id', player.id,
            'given_name', player.given_name,
            'family_name', player.family_name,
            'nickname', player.nickname,
            'sex', player.sex,
            'base_stats', player.base_stats
          ) as slot_row
        from generate_series(1, 9) as n(slot_no)
        left join public.lineups as seat
          on seat.team_id = target_team
         and seat.slot = n.slot_no
        left join public.players as player
          on player.id = seat.player_id
         and player.team_id = target_team
      ) as lined
    ),
    'items', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'item_id', packed.item_id,
          'name', shelf.name,
          'remaining_games', 1,
          'effect', packed.effect
        )
        order by packed.bought_at, packed.id
      )
      from public.team_items as packed
      join public.clubhouse_items as shelf on shelf.id = packed.item_id
      where packed.team_id = target_team
    ), '[]'::jsonb)
  )
  into coach_card;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'player_id', player.id,
      'slot', seat.slot,
      'base_stats', player.base_stats,
      'hidden_stats', player.hidden_stats,
      'tryout_status', player.tryout_status,
      'penalty_until_game_id', player.penalty_until_game_id
    )
    order by seat.slot
  ), '[]'::jsonb)
  into coach_secret
  from public.lineups as seat
  join public.players as player
    on player.id = seat.player_id
   and player.team_id = target_team
  where seat.team_id = target_team;

  -- Empty spots stay empty. A short card does not start, and no kid is
  -- invented to fill it. The neighborhood nine is built only after this.
  if (
    select count(distinct slot ->> 'player_id')
    from jsonb_array_elements(coach_card -> 'slots') as slot
    where slot ->> 'slot' ~ '^[1-9]$'
      and nullif(slot ->> 'player_id', '') is not null
  ) is distinct from 9 then
    raise exception 'ASSIGN THE NINE FIRST';
  end if;

  select
    coalesce(jsonb_agg(
      jsonb_build_object(
        'slot', lined.n,
        'player_id', lined.id,
        'given_name', lined.given_name,
        'family_name', lined.family_name,
        'nickname', lined.nickname,
        'sex', lined.sex,
        'base_stats', lined.base_stats
      )
      order by lined.n
    ), '[]'::jsonb),
    coalesce(jsonb_agg(
      jsonb_build_object(
        'player_id', lined.id,
        'slot', lined.n,
        'base_stats', lined.base_stats,
        'hidden_stats', lined.hidden_stats,
        'tryout_status', lined.tryout_status,
        'penalty_until_game_id', lined.penalty_until_game_id
      )
      order by lined.n
    ), '[]'::jsonb),
    coalesce(max(lined.n), 0)
  into foe_slots, foe_secret, slot_no
  from (
    select
      row_number() over (order by players.id)::integer as n,
      players.id,
      players.given_name,
      players.family_name,
      players.nickname,
      players.sex,
      players.base_stats,
      players.hidden_stats,
      players.tryout_status,
      players.penalty_until_game_id
    from public.players as players
    where players.id = any (bench)
      and players.team_id = target_team
      and not exists (
        select 1
        from public.lineups as seat
        where seat.team_id = target_team
          and seat.player_id = players.id
      )
  ) as lined;

  -- The coach's empty spots never reach this loop. These kids are the
  -- other side, after the bench, and they exist only for this game.
  while slot_no < 9 loop
    slot_no := slot_no + 1;
    gen_id := gen_random_uuid();
    select name, sex
    into gen_given, gen_sex
    from private.given_names
    order by random()
    limit 1;
    select name
    into gen_family
    from private.family_names
    order by random()
    limit 1;
    if gen_given is null or gen_family is null or gen_sex is null then
      raise exception 'THE NAME LIST IS EMPTY';
    end if;
    gen_nick := null;
    if random() < 0.08 then
      select name
      into gen_nick
      from private.nicknames
      order by random()
      limit 1;
    end if;

    gen_contact := private.roll_visible(50, v_spread);
    gen_power := private.roll_visible(50, v_spread);
    gen_eye := private.roll_visible(50, v_spread);
    gen_speed := private.roll_visible(50, v_spread);
    gen_glove := private.roll_visible(50, v_spread);
    gen_arm := private.roll_visible(50, v_spread);
    gen_stamina := private.roll_visible(50, v_spread);
    gen_base := jsonb_build_object(
      'contact', gen_contact,
      'power', gen_power,
      'eye', gen_eye,
      'speed', gen_speed,
      'glove', gen_glove,
      'arm', gen_arm,
      'stamina', gen_stamina
    );
    gen_hidden := jsonb_build_object(
      'barrel_accuracy', private.roll_hidden(gen_contact, v_hidden_spread),
      'swing_timing', private.roll_hidden(gen_contact, v_hidden_spread),
      'two_strike_fight', private.roll_hidden(gen_contact, v_hidden_spread),
      'soft_contact', private.roll_hidden(gen_contact, v_hidden_spread),
      'consistency', private.roll_hidden(gen_contact, v_hidden_spread),
      'raw_strength', private.roll_hidden(gen_power, v_hidden_spread),
      'launch_tendency', private.roll_hidden(gen_power, v_hidden_spread),
      'backspin_carry', private.roll_hidden(gen_power, v_hidden_spread),
      'strike_zone_judgment', private.roll_hidden(gen_eye, v_hidden_spread),
      'pitch_recognition', private.roll_hidden(gen_eye, v_hidden_spread),
      'patience', private.roll_hidden(gen_eye, v_hidden_spread),
      'chase_discipline', private.roll_hidden(gen_eye, v_hidden_spread),
      'first_step', private.roll_hidden(gen_speed, v_hidden_spread),
      'top_speed', private.roll_hidden(gen_speed, v_hidden_spread),
      'slide_agility', private.roll_hidden(gen_speed, v_hidden_spread),
      'baserunning_reads', private.roll_hidden(gen_speed, v_hidden_spread),
      'hands_softness', private.roll_hidden(gen_glove, v_hidden_spread),
      'range_first_step', private.roll_hidden(gen_glove, v_hidden_spread),
      'reaction', private.roll_hidden(gen_glove, v_hidden_spread),
      'reliability', private.roll_hidden(gen_glove, v_hidden_spread),
      'arm_strength', private.roll_hidden(gen_arm, v_hidden_spread),
      'accuracy', private.roll_hidden(gen_arm, v_hidden_spread),
      'release_quickness', private.roll_hidden(gen_arm, v_hidden_spread),
      'carry', private.roll_hidden(gen_arm, v_hidden_spread),
      'fade_resistance', private.roll_hidden(gen_stamina, v_hidden_spread),
      'late_game_energy', private.roll_hidden(gen_stamina, v_hidden_spread),
      'recovery', private.roll_hidden(gen_stamina, v_hidden_spread),
      'heat_weather_tolerance', private.roll_hidden(gen_stamina, v_hidden_spread),
      'focus_endurance', private.roll_hidden(gen_stamina, v_hidden_spread)
    );

    foe_slots := foe_slots || jsonb_build_array(jsonb_build_object(
      'slot', slot_no,
      'player_id', gen_id,
      'given_name', gen_given,
      'family_name', gen_family,
      'nickname', gen_nick,
      'sex', gen_sex,
      'base_stats', gen_base
    ));
    foe_secret := foe_secret || jsonb_build_array(jsonb_build_object(
      'player_id', gen_id,
      'slot', slot_no,
      'base_stats', gen_base,
      'hidden_stats', gen_hidden,
      'tryout_status', null,
      'penalty_until_game_id', null
    ));
  end loop;

  if coach_card is null or jsonb_array_length(coach_card -> 'slots') is distinct from 9
    or jsonb_array_length(foe_slots) is distinct from 9
  then
    raise exception 'THE CARD DID NOT LOCK';
  end if;
  foe_card := jsonb_build_object('slots', foe_slots, 'items', '[]'::jsonb);

  v_seed := ('x' || substr(md5(target_team::text || ':' || clock_timestamp()::text || ':' || gen_random_uuid()::text), 1, 15))::bit(60)::bigint;
  v_weather := private.generate_weather(v_seed, v_variability);
  v_starts := clock_timestamp();
  v_placed := false;
  for v_attempt in 1..8 loop
    begin
      insert into public.games (
        season_id,
        home_team_id,
        away_team_id,
        starts_at,
        status,
        weather,
        seed,
        settings_version,
        result,
        narrative,
        is_practice,
        dev
      )
      values (
        v_season,
        target_team,
        v_foe,
        v_starts,
        'scheduled',
        v_weather,
        v_seed,
        v_settings,
        null,
        null,
        true,
        dev_game
      )
      returning id into v_game;
      v_placed := true;
    exception
      when unique_violation then
        v_starts := v_starts + interval '1 microsecond';
    end;
    exit when v_placed;
  end loop;
  if not v_placed or v_game is null then
    raise exception 'PRACTICE DID NOT FIT THE DAY';
  end if;

  insert into public.lineup_locks (game_id, team_id, card)
  values
    (v_game, target_team, coach_card),
    (v_game, v_foe, foe_card);

  insert into private.lineup_lock_secrets (game_id, team_id, kids)
  values
    (v_game, target_team, coach_secret),
    (v_game, v_foe, foe_secret);

  v_prior_sub := current_setting('request.jwt.claim.sub', true);
  v_prior_claims := current_setting('request.jwt.claims', true);
  perform set_config('request.jwt.claim.sub', v_boss::text, true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', v_boss)::text, true);

  begin
    perform public.play_game_now(v_game);
    perform set_config('request.jwt.claim.sub', coalesce(v_prior_sub, ''), true);
    perform set_config('request.jwt.claims', coalesce(v_prior_claims, ''), true);
  exception
    when others then
      perform set_config('request.jwt.claim.sub', coalesce(v_prior_sub, ''), true);
      perform set_config('request.jwt.claims', coalesce(v_prior_claims, ''), true);
      raise;
  end;

  select status, narrative
  into v_status_after, v_narrative
  from public.games
  where id = v_game;

  if v_status_after is distinct from 'final' or v_narrative is null or btrim(v_narrative) = '' then
    raise exception 'PRACTICE DID NOT PLAY';
  end if;

  select (settings ->> 'practice_bottlecap_reward')::integer
  into v_reward
  from public.game_settings
  where version = v_settings;

  if v_reward is null or v_reward < 0 then
    raise exception 'THE RULES ARE NOT HERE';
  end if;

  update public.teams
  set bottlecaps = bottlecaps + v_reward
  where id = target_team;

  return v_game;
end;
$func$;

comment on function private.start_practice(uuid, boolean) is
  'The signed-in coach plays one practice once nine kids are assigned and the batting order is filled. A short card raises ASSIGN THE NINE FIRST before any neighborhood kid is invented. dev_game skips the gap and does not count as the last practice. Dev mode on the season skips the gap and still records a practice game. Standings stay put. The small bottlecap purse is added here. Invented kids use visible stats from 21 to 81. Invented hidden stats stay within 20 of the visible stat. The next practice opens at local midnight after the calendar gap.';
