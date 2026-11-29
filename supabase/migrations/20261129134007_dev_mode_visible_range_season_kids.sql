-- Dev mode skips the practice gap. Visible stats stay from 21 to 81.
-- A new bid opens at 1 BC. A team cannot release below nine kids.
-- A kid stays in the season where that kid was created.

alter table public.seasons
  add column dev_mode boolean not null default false;

comment on column public.seasons.dev_mode is
  'When true, practice games skip the daily gap. Those games stay practice games. They are not dev games.';

grant select (dev_mode) on table public.seasons to authenticated;

drop function public.create_season(text, integer[], integer, integer, integer);
drop function private.create_season(text, integer[], integer, integer, integer);

create or replace function private.create_season(
  season_name text,
  weekdays integer[],
  practice_days integer,
  season_weeks integer,
  rounds integer,
  dev_mode boolean default false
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
    dev_mode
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
    dev_mode
  )
  returning id into new_id;

  return new_id;
end;
$func$;

comment on function private.create_season(text, integer[], integer, integer, integer, boolean) is
  'A commissioner opens a season. Draft rounds start at 9. Dev mode allows unlimited practice games and still stores the practice interval.';

revoke all on function private.create_season(text, integer[], integer, integer, integer, boolean) from public, anon, authenticated, service_role;
grant execute on function private.create_season(text, integer[], integer, integer, integer, boolean) to authenticated;

create function public.create_season(
  season_name text,
  official_weekdays integer[],
  practice_every_days integer,
  weeks integer,
  draft_rounds integer,
  dev_mode boolean default false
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
    dev_mode
  );
$func$;

comment on function public.create_season(text, integer[], integer, integer, integer, boolean) is
  'Signed-in coach opens a season. Dev mode allows unlimited practice games.';

revoke all on function public.create_season(text, integer[], integer, integer, integer, boolean) from public, anon;
grant execute on function public.create_season(text, integer[], integer, integer, integer, boolean) to authenticated;

create function private.roll_visible(center numeric, spread numeric)
returns integer
language plpgsql
volatile
set search_path = ''
as $func$
begin
  return least(81, greatest(21, private.roll_stat(center, spread)));
end;
$func$;

comment on function private.roll_visible(numeric, numeric) is
  'A visible rating. The roll stays from 21 to 81. Hidden ratings still use roll_stat and can reach 1 or 100.';

revoke all on function private.roll_visible(numeric, numeric) from public, anon, authenticated, service_role;

create function private.clamp_visible_stats(stats jsonb)
returns jsonb
language sql
immutable
set search_path = ''
as $func$
  select case
    when stats is null or jsonb_typeof(stats) <> 'object' or stats = '{}'::jsonb then stats
    else (
      select jsonb_object_agg(
        item.key,
        case
          when item.key in ('contact', 'power', 'eye', 'speed', 'glove', 'arm', 'stamina')
            and jsonb_typeof(item.value) = 'number'
          then to_jsonb(least(81, greatest(21, round((item.value #>> '{}')::numeric)::integer)))
          else item.value
        end
      )
      from jsonb_each(stats) as item(key, value)
    )
  end;
$func$;

comment on function private.clamp_visible_stats(jsonb) is
  'Clamps the seven visible ratings to 21 through 81. Other keys stay as they are.';

revoke all on function private.clamp_visible_stats(jsonb) from public, anon, authenticated, service_role;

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
        'barrel_accuracy', private.roll_stat(contact, hidden_spread),
        'swing_timing', private.roll_stat(contact, hidden_spread),
        'two_strike_fight', private.roll_stat(contact, hidden_spread),
        'soft_contact', private.roll_stat(contact, hidden_spread),
        'consistency', private.roll_stat(contact, hidden_spread),
        'raw_strength', private.roll_stat(power, hidden_spread),
        'launch_tendency', private.roll_stat(power, hidden_spread),
        'backspin_carry', private.roll_stat(power, hidden_spread),
        'strike_zone_judgment', private.roll_stat(eye, hidden_spread),
        'pitch_recognition', private.roll_stat(eye, hidden_spread),
        'patience', private.roll_stat(eye, hidden_spread),
        'chase_discipline', private.roll_stat(eye, hidden_spread),
        'first_step', private.roll_stat(speed, hidden_spread),
        'top_speed', private.roll_stat(speed, hidden_spread),
        'slide_agility', private.roll_stat(speed, hidden_spread),
        'baserunning_reads', private.roll_stat(speed, hidden_spread),
        'hands_softness', private.roll_stat(glove, hidden_spread),
        'range_first_step', private.roll_stat(glove, hidden_spread),
        'reaction', private.roll_stat(glove, hidden_spread),
        'reliability', private.roll_stat(glove, hidden_spread),
        'arm_strength', private.roll_stat(arm, hidden_spread),
        'accuracy', private.roll_stat(arm, hidden_spread),
        'release_quickness', private.roll_stat(arm, hidden_spread),
        'carry', private.roll_stat(arm, hidden_spread),
        'fade_resistance', private.roll_stat(stamina, hidden_spread),
        'late_game_energy', private.roll_stat(stamina, hidden_spread),
        'recovery', private.roll_stat(stamina, hidden_spread),
        'heat_weather_tolerance', private.roll_stat(stamina, hidden_spread),
        'focus_endurance', private.roll_stat(stamina, hidden_spread)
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
  'Inserts kids for one season. purpose pool is the forming-season call. purpose recruiting prices each kid from the season rules and the visible stats. About one in four offers a tryout. About one in twenty brings a home help from the kid or the family. Visible stats stay from 21 to 81. Hidden stats cluster on the matching visible stat and can reach 1 or 100.';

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

  select status, practice_every_days, settings_version, commissioner_id, dev_mode
  into v_status, v_days, v_settings, v_boss, v_dev_mode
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

  if not dev_game and not coalesce(v_dev_mode, false) and v_last is not null and v_last + make_interval(days => v_days) > now() then
    v_ready := v_last + make_interval(days => v_days);
    v_local := v_ready at time zone 'UTC';
    raise exception '%', format(
      'PRACTICE AGAIN %s %s %s',
      (array['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'])[extract(dow from v_local)::integer + 1],
      (array['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'])[extract(month from v_local)::integer],
      extract(day from v_local)::integer
    );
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
      'barrel_accuracy', private.roll_stat(gen_contact, v_hidden_spread),
      'swing_timing', private.roll_stat(gen_contact, v_hidden_spread),
      'two_strike_fight', private.roll_stat(gen_contact, v_hidden_spread),
      'soft_contact', private.roll_stat(gen_contact, v_hidden_spread),
      'consistency', private.roll_stat(gen_contact, v_hidden_spread),
      'raw_strength', private.roll_stat(gen_power, v_hidden_spread),
      'launch_tendency', private.roll_stat(gen_power, v_hidden_spread),
      'backspin_carry', private.roll_stat(gen_power, v_hidden_spread),
      'strike_zone_judgment', private.roll_stat(gen_eye, v_hidden_spread),
      'pitch_recognition', private.roll_stat(gen_eye, v_hidden_spread),
      'patience', private.roll_stat(gen_eye, v_hidden_spread),
      'chase_discipline', private.roll_stat(gen_eye, v_hidden_spread),
      'first_step', private.roll_stat(gen_speed, v_hidden_spread),
      'top_speed', private.roll_stat(gen_speed, v_hidden_spread),
      'slide_agility', private.roll_stat(gen_speed, v_hidden_spread),
      'baserunning_reads', private.roll_stat(gen_speed, v_hidden_spread),
      'hands_softness', private.roll_stat(gen_glove, v_hidden_spread),
      'range_first_step', private.roll_stat(gen_glove, v_hidden_spread),
      'reaction', private.roll_stat(gen_glove, v_hidden_spread),
      'reliability', private.roll_stat(gen_glove, v_hidden_spread),
      'arm_strength', private.roll_stat(gen_arm, v_hidden_spread),
      'accuracy', private.roll_stat(gen_arm, v_hidden_spread),
      'release_quickness', private.roll_stat(gen_arm, v_hidden_spread),
      'carry', private.roll_stat(gen_arm, v_hidden_spread),
      'fade_resistance', private.roll_stat(gen_stamina, v_hidden_spread),
      'late_game_energy', private.roll_stat(gen_stamina, v_hidden_spread),
      'recovery', private.roll_stat(gen_stamina, v_hidden_spread),
      'heat_weather_tolerance', private.roll_stat(gen_stamina, v_hidden_spread),
      'focus_endurance', private.roll_stat(gen_stamina, v_hidden_spread)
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
  'The signed-in coach plays one practice once nine kids are assigned and the batting order is filled. A short card raises ASSIGN THE NINE FIRST before any neighborhood kid is invented. dev_game skips the gap and does not count as the last practice. Dev mode on the season skips the gap and still records a practice game. Standings stay put. The small bottlecap purse is added here. Invented kids use visible stats from 21 to 81.';

drop function public.start_dev_game(uuid);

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
        bottlecap_cost = cap_cost
    where id = target_player
      and team_id = kid.team_id;
  else
    update public.players
    set team_id = null,
        tryout_status = null,
        offer = null,
        reputation_cost = null,
        bottlecap_cost = null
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
  'The kid''s coach clears team_id and drops that kid from the lineup. A roster of nine or fewer raises THE TEAM NEEDS NINE KIDS. Once the season is active or completed, the kid goes to the recruiting board as a priced recruit. A stored price is kept. Otherwise the price comes from the season rules and the kid''s stats. During the draft, the kid returns to the pool.';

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
    due_caps := 1;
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

  due_caps := greatest(1, bid.bottlecap_bid);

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

  due_caps := bid.bottlecap_bid + 1;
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

create function private.keep_kid_in_season()
returns trigger
language plpgsql
security definer
set search_path = ''
as $func$
declare
  club_season uuid;
begin
  new.base_stats := private.clamp_visible_stats(new.base_stats);
  if tg_op = 'UPDATE' and new.season_id is distinct from old.season_id then
    raise exception 'A KID STAYS IN ONE SEASON';
  end if;
  if new.team_id is not null then
    select season_id
    into club_season
    from public.teams
    where id = new.team_id;
    if club_season is distinct from new.season_id then
      raise exception 'A KID STAYS IN ONE SEASON';
    end if;
  end if;
  return new;
end;
$func$;

comment on function private.keep_kid_in_season() is
  'Keeps a kid in one season, and keeps visible stats from 21 to 81.';

revoke all on function private.keep_kid_in_season() from public, anon, authenticated, service_role;

create trigger players_keep_in_season
  before insert or update
  on public.players
  for each row
  execute function private.keep_kid_in_season();

create function private.keep_lineup_in_season()
returns trigger
language plpgsql
security definer
set search_path = ''
as $func$
declare
  kid_season uuid;
  club_season uuid;
begin
  select season_id
  into kid_season
  from public.players
  where id = new.player_id;
  select season_id
  into club_season
  from public.teams
  where id = new.team_id;
  if kid_season is distinct from club_season then
    raise exception 'A KID STAYS IN ONE SEASON';
  end if;
  return new;
end;
$func$;

comment on function private.keep_lineup_in_season() is
  'A lineup spot only accepts a kid from that team''s season.';

revoke all on function private.keep_lineup_in_season() from public, anon, authenticated, service_role;

create trigger lineups_keep_in_season
  before insert or update
  on public.lineups
  for each row
  execute function private.keep_lineup_in_season();

update public.players
set base_stats = private.clamp_visible_stats(base_stats)
where exists (
  select 1
  from jsonb_each(base_stats) as kv(key, value)
  where kv.key in ('contact', 'power', 'eye', 'speed', 'glove', 'arm', 'stamina')
    and jsonb_typeof(kv.value) = 'number'
    and ((kv.value #>> '{}')::numeric < 21 or (kv.value #>> '{}')::numeric > 81)
);

update public.lineup_locks as locks
set card = jsonb_set(
  locks.card,
  '{slots}',
  (
    select jsonb_agg(
      case
        when jsonb_typeof(listed.slot -> 'base_stats') = 'object' then
          jsonb_set(
            listed.slot,
            '{base_stats}',
            private.clamp_visible_stats(listed.slot -> 'base_stats')
          )
        else listed.slot
      end
      order by listed.ordinality
    )
    from jsonb_array_elements(locks.card -> 'slots') with ordinality as listed(slot, ordinality)
  )
)
where jsonb_typeof(locks.card -> 'slots') = 'array'
  and exists (
    select 1
    from jsonb_array_elements(locks.card -> 'slots') as listed(slot)
    cross join lateral jsonb_each(
      case
        when jsonb_typeof(listed.slot -> 'base_stats') = 'object' then listed.slot -> 'base_stats'
        else '{}'::jsonb
      end
    ) as kv(key, value)
    where kv.key in ('contact', 'power', 'eye', 'speed', 'glove', 'arm', 'stamina')
      and jsonb_typeof(kv.value) = 'number'
      and ((kv.value #>> '{}')::numeric < 21 or (kv.value #>> '{}')::numeric > 81)
  );
