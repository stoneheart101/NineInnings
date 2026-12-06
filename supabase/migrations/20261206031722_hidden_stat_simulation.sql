-- Games read hidden ratings only.
-- The number on the card is what the coach sees. A pitch, a swing, a glove, and a throw read the hidden sheet.
-- Each plate appearance uses one hidden plate skill and one hidden pitcher skill.
-- A ball in play uses one hidden contact skill, one hidden power skill, and one hidden glove skill.
-- A send uses one hidden speed skill and one hidden arm skill.
-- A packed bat names the kid who swings it.

create or replace function private.sim_keys(draw_pa integer, hot boolean)
returns jsonb
language sql
immutable
set search_path = ''
as $func$
  select jsonb_build_object(
    'plate_key', (array['patience', 'strike_zone_judgment', 'chase_discipline', 'pitch_recognition', 'swing_timing', 'two_strike_fight'])[1 + mod(coalesce(draw_pa, 0), 6)],
    'pitcher_key', case when coalesce(hot, false)
      then (array['focus_endurance', 'fade_resistance', 'late_game_energy', 'recovery', 'heat_weather_tolerance'])[1 + mod(coalesce(draw_pa, 0), 5)]
      else (array['focus_endurance', 'fade_resistance', 'late_game_energy', 'recovery'])[1 + mod(coalesce(draw_pa, 0), 4)]
    end,
    'barrel_key', (array['barrel_accuracy', 'soft_contact', 'consistency'])[1 + mod(coalesce(draw_pa, 0), 3)],
    'pop_key', (array['raw_strength', 'launch_tendency', 'backspin_carry'])[1 + mod(coalesce(draw_pa, 0), 3)],
    'mitt_key', (array['hands_softness', 'range_first_step', 'reaction', 'reliability'])[1 + mod(coalesce(draw_pa, 0), 4)],
    'legs_key', (array['first_step', 'top_speed', 'slide_agility', 'baserunning_reads'])[1 + mod(coalesce(draw_pa, 0), 4)],
    'wing_key', (array['arm_strength', 'accuracy', 'release_quickness', 'carry'])[1 + mod(coalesce(draw_pa, 0), 4)]
  );
$func$;

comment on function private.sim_keys(integer, boolean) is
  'Which hidden skill a plate appearance reads. The same spot in the order comes back around, so no one skill runs the game.';

revoke all on function private.sim_keys(integer, boolean) from public, anon, authenticated, service_role;

create or replace function private.hidden_rating(doc jsonb, key text)
returns numeric
language sql
immutable
set search_path = ''
as $func$
  select least(100::numeric, greatest(1::numeric, coalesce((doc -> 'hidden' ->> key)::numeric, 50)));
$func$;

comment on function private.hidden_rating(jsonb, text) is
  'One hidden rating on a kid. A missing sheet reads as 50. The visible card is not on this sheet.';

revoke all on function private.hidden_rating(jsonb, text) from public, anon, authenticated, service_role;

create or replace function private.kid_at(doc jsonb, slot integer)
returns jsonb
language sql
immutable
set search_path = ''
as $func$
  select kid
  from jsonb_array_elements(coalesce(doc, '[]'::jsonb)) as kid
  where (kid ->> 'slot')::integer = slot
  limit 1;
$func$;

comment on function private.kid_at(jsonb, integer) is
  'The kid standing in that field slot.';

revoke all on function private.kid_at(jsonb, integer) from public, anon, authenticated, service_role;

create or replace function private.game_sheet(
  hidden jsonb,
  penalty boolean,
  gloves boolean,
  bat boolean,
  perks text[]
)
returns jsonb
language plpgsql
immutable
set search_path = ''
as $func$
declare
  sheet jsonb := '{}'::jsonb;
  key text;
  value numeric;
  perk text;
  seen text[] := '{}';
  bump text[];
begin
  for key in select unnest(private.clipboard_hidden_keys()) loop
    value := least(100::numeric, greatest(1::numeric, coalesce((hidden ->> key)::numeric, 50)));
    if coalesce(penalty, false) then
      value := value * 0.92;
    end if;
    sheet := sheet || jsonb_build_object(key, value);
  end loop;

  if coalesce(gloves, false) then
    foreach key in array array['hands_softness', 'range_first_step', 'reaction', 'reliability'] loop
      sheet := jsonb_set(sheet, array[key], to_jsonb(least(100::numeric, greatest(1::numeric, (sheet ->> key)::numeric + 6))));
    end loop;
  end if;

  if perks is not null then
    foreach perk in array perks loop
      if perk is null or btrim(perk) = '' or perk = any (seen) then
        continue;
      end if;
      seen := seen || perk;
      bump := case perk
        when 'short_fence' then array['raw_strength', 'launch_tendency', 'backspin_carry']
        when 'mowed_grass' then array['raw_strength', 'launch_tendency', 'backspin_carry']
        when 'fast_grass' then array['first_step', 'top_speed', 'slide_agility', 'baserunning_reads']
        when 'brothers_van' then array['first_step', 'top_speed', 'slide_agility', 'baserunning_reads']
        when 'loud_block' then array['barrel_accuracy', 'swing_timing', 'two_strike_fight', 'soft_contact', 'consistency']
        when 'high_sun' then array['hands_softness', 'range_first_step', 'reaction', 'reliability']
        when 'sisters_sewing' then array['hands_softness', 'range_first_step', 'reaction', 'reliability']
        when 'familiar_mound' then array['arm_strength', 'accuracy', 'release_quickness', 'carry', 'fade_resistance', 'late_game_energy', 'recovery', 'focus_endurance']
        when 'careful_raking' then array['arm_strength', 'accuracy', 'release_quickness', 'carry']
        when 'moms_muffins' then array['fade_resistance', 'late_game_energy', 'recovery', 'focus_endurance']
        else array[]::text[]
      end;
      if bump is null or cardinality(bump) = 0 then
        continue;
      end if;
      foreach key in array bump loop
        sheet := jsonb_set(sheet, array[key], to_jsonb(least(100::numeric, greatest(1::numeric, (sheet ->> key)::numeric + 4))));
      end loop;
    end loop;
  end if;

  if coalesce(bat, false) then
    foreach key in array array['raw_strength', 'launch_tendency', 'backspin_carry'] loop
      sheet := jsonb_set(sheet, array[key], to_jsonb(least(100::numeric, greatest(1::numeric, (sheet ->> key)::numeric * 1.15))));
    end loop;
  end if;

  return sheet;
end;
$func$;

comment on function private.game_sheet(jsonb, boolean, boolean, boolean, text[]) is
  'The hidden sheet for one kid in one game. A penalty comes off first. Gloves, park helps, and a packed bat are added after. The same help counts once. The visible card is not an input.';

revoke all on function private.game_sheet(jsonb, boolean, boolean, boolean, text[]) from public, anon, authenticated, service_role;

create or replace function private.plate_ratings(
  batter jsonb,
  pitcher jsonb,
  draw_pa integer,
  hot boolean,
  hot_fade numeric,
  pitcher_outs integer
)
returns jsonb
language plpgsql
immutable
set search_path = ''
as $func$
declare
  keys jsonb := private.sim_keys(draw_pa, hot);
  plate_key text := keys ->> 'plate_key';
  pitch_key text := keys ->> 'pitcher_key';
  plate_rating numeric := private.hidden_rating(batter, plate_key);
  oppose numeric := private.hidden_rating(pitcher, pitch_key);
begin
  if pitch_key = 'recovery' and coalesce(pitcher_outs, 0) > 12 then
    oppose := oppose - greatest(0, 55 - oppose) * least(1.0, (pitcher_outs - 12)::numeric / 15);
  end if;
  if pitch_key = 'heat_weather_tolerance' and coalesce(hot, false) and coalesce(hot_fade, 0) > 0 then
    oppose := oppose - least(18, hot_fade * 80 * greatest(0.5, (70 - oppose) / 50));
  end if;
  oppose := least(100::numeric, greatest(1::numeric, oppose));
  return jsonb_build_object(
    'plate_key', plate_key,
    'pitcher_key', pitch_key,
    'plate_rating', plate_rating,
    'oppose_rating', oppose,
    'margin', plate_rating - oppose
  );
end;
$func$;

comment on function private.plate_ratings(jsonb, jsonb, integer, boolean, numeric, integer) is
  'One hidden plate skill against one hidden pitcher skill. A tired arm and a hot day only change the skill that was drawn.';

revoke all on function private.plate_ratings(jsonb, jsonb, integer, boolean, numeric, integer) from public, anon, authenticated, service_role;

create or replace function private.bip_ratings(
  batter jsonb,
  fielder jsonb,
  runner jsonb,
  thrower jsonb,
  draw_pa integer
)
returns jsonb
language plpgsql
immutable
set search_path = ''
as $func$
declare
  keys jsonb := private.sim_keys(draw_pa, false);
  barrel_key text := keys ->> 'barrel_key';
  pop_key text := keys ->> 'pop_key';
  mitt_key text := keys ->> 'mitt_key';
  legs_key text := keys ->> 'legs_key';
  wing_key text := keys ->> 'wing_key';
  run_legs numeric;
  wing numeric;
begin
  if runner is not null and thrower is not null then
    run_legs := private.hidden_rating(runner, legs_key);
    wing := private.hidden_rating(thrower, wing_key);
  end if;
  return jsonb_build_object(
    'barrel_key', barrel_key,
    'pop_key', pop_key,
    'mitt_key', mitt_key,
    'legs_key', legs_key,
    'wing_key', wing_key,
    'hit_rating', private.hidden_rating(batter, barrel_key),
    'pop_rating', private.hidden_rating(batter, pop_key),
    'mitt_rating', private.hidden_rating(fielder, mitt_key),
    'legs_rating', private.hidden_rating(batter, legs_key),
    'run_legs', run_legs,
    'wing', wing
  );
end;
$func$;

comment on function private.bip_ratings(jsonb, jsonb, jsonb, jsonb, integer) is
  'Hidden contact, power, and glove for a ball in play. Speed and arm are read only when a runner is going.';

revoke all on function private.bip_ratings(jsonb, jsonb, jsonb, jsonb, integer) from public, anon, authenticated, service_role;

create or replace function private.note_play(best jsonb, margin numeric, ok boolean, stat text, pole text, kid jsonb)
returns jsonb
language sql
immutable
set search_path = ''
as $func$
  select case
    when coalesce(ok, false)
      and kid is not null
      and coalesce(stat, '') <> ''
      and pole in ('pos', 'neg')
      and margin >= 12
      and margin > coalesce((best ->> 'gap')::numeric, 0)
    then jsonb_build_object(
      'gap', margin,
      'event', jsonb_build_object(
        'stat', stat,
        'pole', pole,
        'name', coalesce(kid ->> 'name', ''),
        'batter_id', coalesce(kid ->> 'player_id', '')
      )
    )
    else coalesce(best, jsonb_build_object('gap', 0))
  end;
$func$;

comment on function private.note_play(jsonb, numeric, boolean, text, text, jsonb) is
  'Keeps the clearest hidden-skill note from the half. A small gap stays quiet.';

revoke all on function private.note_play(jsonb, numeric, boolean, text, text, jsonb) from public, anon, authenticated, service_role;

create or replace function private.load_side(target_game uuid, target_team uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $func$
declare
  card jsonb;
  secret jsonb;
  kids jsonb := '[]'::jsonb;
  row jsonb;
  item jsonb;
  gloves boolean := false;
  bat_slots integer[] := '{}';
  slot_no integer;
  hidden jsonb;
  sheet jsonb;
  given text;
  family text;
  kid_name text;
  penalized boolean;
  perk text;
  extras text[];
  all_perks text[];
begin
  select locks.card, locks.home_perk, locks.kid_perks
  into card, perk, extras
  from public.lineup_locks as locks
  where locks.game_id = target_game
    and locks.team_id = target_team;

  select sec.kids
  into secret
  from private.lineup_lock_secrets as sec
  where sec.game_id = target_game
    and sec.team_id = target_team;

  if card is null or secret is null or jsonb_typeof(secret) is distinct from 'array' then
    raise exception 'THE CARD IS NOT LOCKED';
  end if;

  if extras is null then
    extras := '{}'::text[];
  end if;
  if perk is not null or cardinality(extras) > 0 then
    perform 1
    from public.games as game
    where game.id = target_game
      and game.home_team_id = target_team;
    if not found then
      perk := null;
      extras := '{}'::text[];
    end if;
  end if;
  all_perks := extras;
  if perk is not null and not (perk = any (all_perks)) then
    all_perks := array[perk] || all_perks;
  end if;

  for item in select elem from jsonb_array_elements(coalesce(card -> 'items', '[]'::jsonb)) as elem
  loop
    if item -> 'effect' ->> 'kind' = 'gloves' then
      gloves := true;
    elsif item -> 'effect' ->> 'kind' = 'bat' and (item -> 'effect' ->> 'slot') ~ '^[1-9]$' then
      bat_slots := bat_slots || (item -> 'effect' ->> 'slot')::integer;
    end if;
  end loop;

  for row in
    select elem
    from jsonb_array_elements(secret) as elem
    order by private.batting_rank(elem), (elem ->> 'slot')::integer
  loop
    if jsonb_typeof(row) is distinct from 'object' then
      continue;
    end if;
    slot_no := (row ->> 'slot')::integer;
    if slot_no is null or slot_no < 1 or slot_no > 9 or row ->> 'player_id' is null then
      continue;
    end if;

    hidden := coalesce(row -> 'hidden_stats', '{}'::jsonb);
    given := null;
    family := null;

    select elem ->> 'given_name', elem ->> 'family_name'
    into given, family
    from jsonb_array_elements(coalesce(card -> 'slots', '[]'::jsonb)) as elem
    where elem ->> 'player_id' = row ->> 'player_id'
    limit 1;

    kid_name := nullif(btrim(concat_ws(' ', given, family)), '');
    if kid_name is null then
      kid_name := 'KID';
    end if;

    penalized := nullif(row ->> 'penalty_until_game_id', '') is not null;
    sheet := private.game_sheet(hidden, penalized, gloves, slot_no = any (bat_slots), all_perks);

    kids := kids || jsonb_build_array(jsonb_build_object(
      'player_id', row ->> 'player_id',
      'slot', slot_no,
      'name', kid_name,
      'hidden', sheet,
      'tryout', row ->> 'tryout_status' = 'playing',
      'penalty', penalized,
      'sparked', false,
      'penned', false,
      'ab', 0,
      'h', 0,
      'r', 0,
      'rbi', 0,
      'bb', 0,
      'k', 0,
      'outs', 0
    ));
  end loop;

  return kids;
end;
$func$;

comment on function private.load_side(uuid, uuid) is
  'The locked nine for one side. The simulator reads the hidden sheet only. A home lock adds 4 to the matching hidden skills for its frozen coach perk and for each family help, once. Gloves add 6 to the glove skills. A packed bat adds a little pop for that kid. An away side gains no park help. The sheet is not returned to the client.';

create or replace function private.play_half(ctx jsonb)
returns jsonb
language plpgsql
volatile
set search_path = ''
as $func$
declare
  seed bigint := (ctx ->> 'seed')::bigint;
  pa integer := coalesce((ctx ->> 'pa')::integer, 0);
  inning integer := coalesce((ctx ->> 'inning')::integer, 1);
  half_name text := coalesce(ctx ->> 'half', 'top');
  lineup jsonb := coalesce(ctx -> 'lineup', '[]'::jsonb);
  fielding jsonb := coalesce(ctx -> 'fielding', '[]'::jsonb);
  bat integer := coalesce((ctx ->> 'bat')::integer, 0);
  team_runs integer := coalesce((ctx ->> 'team_runs')::integer, 0);
  other_runs integer := coalesce((ctx ->> 'other_runs')::integer, 0);
  walkoff boolean := coalesce((ctx ->> 'walkoff')::boolean, false);
  contact_mul numeric := coalesce((ctx ->> 'contact_mul')::numeric, 1);
  power_mul numeric := coalesce((ctx ->> 'power_mul')::numeric, 1);
  error_mul numeric := coalesce((ctx ->> 'error_mul')::numeric, 1);
  hot_fade numeric := coalesce((ctx ->> 'hot_fade')::numeric, 0);
  sky text := coalesce(ctx ->> 'sky', 'clear');
  wind text := coalesce(ctx ->> 'wind', 'calm');
  strength numeric := coalesce((ctx ->> 'strength')::numeric, 1);
  n integer;
  field_n integer;
  outs integer := 0;
  half_runs integer := 0;
  half_hits integer := 0;
  half_errors integer := 0;
  half_lob integer := 0;
  half_dp integer := 0;
  events jsonb := '[]'::jsonb;
  b1 integer := 0;
  b2 integer := 0;
  b3 integer := 0;
  ue1 boolean := false;
  ue2 boolean := false;
  ue3 boolean := false;
  inning_blown boolean := false;
  phantom integer := 0;
  idx integer;
  pit integer := 0;
  i integer;
  fade_rating numeric := 50;
  gassed boolean := false;
  hot boolean := false;
  faded boolean := false;
  best jsonb := jsonb_build_object('gap', 0);
  draw_pa integer;
  batter jsonb;
  pitcher jsonb;
  fielder jsonb;
  thrower jsonb;
  runner_kid jsonb;
  plate jsonb;
  bip jsonb;
  plate_key text;
  pitch_key text;
  plate_rating numeric;
  oppose_rating numeric;
  contact_key text;
  power_key text;
  glove_key text;
  speed_key text;
  arm_key text;
  hit_rating numeric;
  pop_rating numeric;
  mitt_rating numeric;
  legs_rating numeric;
  run_legs numeric;
  wing numeric;
  on_ground boolean;
  throw_slot integer;
  dp_p numeric;
  r0 numeric;
  r1 numeric;
  r2 numeric;
  r3 numeric;
  r4 numeric;
  r5 numeric;
  r6 numeric;
  r7 numeric;
  walk_p numeric;
  k_p numeric;
  hit_p numeric;
  error_p numeric;
  hr_p numeric;
  tp_p numeric;
  db_p numeric;
  attempt numeric;
  thrown numeric;
  scale numeric;
  scored jsonb;
  runner integer;
  run_n integer;
  earned_n integer;
  outs_mark integer;
  po_mark integer;
  slot_no integer;
begin
  n := coalesce(jsonb_array_length(lineup), 0);
  field_n := coalesce(jsonb_array_length(fielding), 0);

  for i in 0..field_n - 1 loop
    if (fielding -> i ->> 'slot')::integer = 1 and pit = 0 then
      pit := i + 1;
    end if;
  end loop;
  if pit > 0 then
    fade_rating := private.hidden_rating(fielding -> (pit - 1), 'fade_resistance');
  end if;
  gassed := inning >= 7 and fade_rating < 48;
  hot := hot_fade > 0;

  if n = 0 then
    if pit > 0 then
      fielding := private.bump_line(fielding, pit, 'outs', 3);
      fielding := private.credit_slot(fielding, 1, 'po', 3);
    end if;
    return jsonb_build_object(
      'lineup', lineup,
      'fielding', fielding,
      'bat', bat,
      'pa', pa,
      'half_runs', 0,
      'half_hits', 0,
      'half_errors', 0,
      'half_lob', 0,
      'half_dp', 0,
      'events', events
    );
  end if;

  while outs < 3 loop
    if walkoff and (team_runs + half_runs) > other_runs then
      exit;
    end if;
    if pa >= 400 then
      raise exception 'THE GAME RAN TOO LONG';
    end if;

    idx := (bat % n) + 1;
    bat := bat + 1;
    draw_pa := pa;
    r0 := private.game_roll(seed, pa * 8);
    r1 := private.game_roll(seed, pa * 8 + 1);
    r2 := private.game_roll(seed, pa * 8 + 2);
    r3 := private.game_roll(seed, pa * 8 + 3);
    r4 := private.game_roll(seed, pa * 8 + 4);
    r5 := private.game_roll(seed, pa * 8 + 5);
    pa := pa + 1;
    r6 := private.game_roll(seed, (pa - 1) * 8 + 6);
    r7 := private.game_roll(seed, (pa - 1) * 8 + 7);
    outs_mark := outs;
    po_mark := private.po_total(fielding);
    wing := null;
    run_legs := null;

    if (lineup -> (idx - 1) ->> 'tryout') = 'true'
      and (lineup -> (idx - 1) ->> 'sparked') is distinct from 'true' then
      events := events || jsonb_build_array(jsonb_build_object(
        'inning', inning,
        'half', half_name,
        'tag', 'tryout_spark',
        'batter_id', lineup -> (idx - 1) ->> 'player_id',
        'name', lineup -> (idx - 1) ->> 'name'
      ));
      lineup := jsonb_set(lineup, array[(idx - 1)::text, 'sparked'], 'true'::jsonb, true);
    end if;
    if (lineup -> (idx - 1) ->> 'penalty') = 'true'
      and (lineup -> (idx - 1) ->> 'penned') is distinct from 'true' then
      events := events || jsonb_build_array(jsonb_build_object(
        'inning', inning,
        'half', half_name,
        'tag', 'penalty_effort',
        'batter_id', lineup -> (idx - 1) ->> 'player_id',
        'name', lineup -> (idx - 1) ->> 'name'
      ));
      lineup := jsonb_set(lineup, array[(idx - 1)::text, 'penned'], 'true'::jsonb, true);
    end if;
    if gassed and not faded then
      events := events || jsonb_build_array(jsonb_build_object(
        'inning', inning,
        'half', half_name,
        'tag', 'late_fade',
        'batter_id', case when pit > 0 then fielding -> (pit - 1) ->> 'player_id' else lineup -> (idx - 1) ->> 'player_id' end,
        'name', case when pit > 0 then fielding -> (pit - 1) ->> 'name' else lineup -> (idx - 1) ->> 'name' end
      ));
      faded := true;
    end if;

    batter := lineup -> (idx - 1);
    pitcher := case when pit > 0 then fielding -> (pit - 1) else null end;
    plate := private.plate_ratings(
      batter,
      pitcher,
      draw_pa,
      hot,
      hot_fade,
      case when pit > 0 then coalesce((pitcher ->> 'outs')::integer, 0) else 0 end
    );
    plate_key := plate ->> 'plate_key';
    pitch_key := plate ->> 'pitcher_key';
    plate_rating := coalesce((plate ->> 'plate_rating')::numeric, 50);
    oppose_rating := coalesce((plate ->> 'oppose_rating')::numeric, 50);
    walk_p := 0.055 + case plate_key
      when 'patience' then (plate_rating - oppose_rating) / 420
      when 'strike_zone_judgment' then (plate_rating - oppose_rating) / 480
      when 'chase_discipline' then (plate_rating - oppose_rating) / 700
      else (plate_rating - oppose_rating) / 900
    end;
    walk_p := least(0.16, greatest(0.02, walk_p));
    k_p := 0.15 + case plate_key
      when 'swing_timing' then (oppose_rating - plate_rating) / 380
      when 'two_strike_fight' then (oppose_rating - plate_rating) / 400
      when 'chase_discipline' then (oppose_rating - plate_rating) / 420
      when 'pitch_recognition' then (oppose_rating - plate_rating) / 450
      when 'strike_zone_judgment' then (oppose_rating - plate_rating) / 600
      else (oppose_rating - plate_rating) / 900
    end;
    k_p := least(0.28, greatest(0.06, k_p));
    if walk_p + k_p > 0.80 then
      scale := 0.80 / (walk_p + k_p);
      walk_p := walk_p * scale;
      k_p := k_p * scale;
    end if;

    if r0 < walk_p then
      lineup := private.bump_line(lineup, idx, 'bb', 1);
      if pit > 0 then
        fielding := private.bump_line(fielding, pit, 'pbb', 1);
      end if;
      if b1 > 0 and b2 > 0 and b3 > 0 then
        scored := private.score_group(lineup, array[b3], idx, true);
        lineup := scored -> 'lineup';
        run_n := (scored ->> 'runs')::integer;
        half_runs := half_runs + run_n;
        earned_n := case when run_n > 0 and not ue3 and not inning_blown then run_n else 0 end;
        fielding := private.charge_pitcher(fielding, pit, run_n, earned_n);
        b3 := b2;
        ue3 := ue2;
        b2 := b1;
        ue2 := ue1;
        b1 := idx;
        ue1 := inning_blown;
      elsif b1 > 0 and b2 > 0 then
        b3 := b2;
        ue3 := ue2;
        b2 := b1;
        ue2 := ue1;
        b1 := idx;
        ue1 := inning_blown;
      elsif b1 > 0 then
        b2 := b1;
        ue2 := ue1;
        b1 := idx;
        ue1 := inning_blown;
      else
        b1 := idx;
        ue1 := inning_blown;
      end if;
      if plate_rating >= oppose_rating then
        if draw_pa % 2 = 0 then
          best := private.note_play(best, plate_rating - oppose_rating, true, plate_key, 'pos', batter);
        else
          best := private.note_play(best, plate_rating - oppose_rating, true, pitch_key, 'neg', pitcher);
        end if;
      end if;
    elsif r0 < walk_p + k_p then
      lineup := private.bump_line(lineup, idx, 'ab', 1);
      lineup := private.bump_line(lineup, idx, 'k', 1);
      outs := outs + 1;
      if pit > 0 then
        fielding := private.bump_line(fielding, pit, 'outs', 1);
        fielding := private.bump_line(fielding, pit, 'pk', 1);
      end if;
      fielding := private.credit_slot(fielding, 2, 'po', 1);
      if oppose_rating >= plate_rating then
        if draw_pa % 2 = 0 then
          best := private.note_play(best, oppose_rating - plate_rating, true, pitch_key, 'pos', pitcher);
        else
          best := private.note_play(best, oppose_rating - plate_rating, true, plate_key, 'neg', batter);
        end if;
      end if;
    else
      on_ground := r7 < 0.55;
      if on_ground then
        slot_no := private.play_slot('ground', r6);
      else
        slot_no := private.play_slot('fly', r6);
      end if;
      throw_slot := private.play_slot('fly', r6);
      fielder := private.kid_at(fielding, slot_no);
      thrower := private.kid_at(fielding, throw_slot);
      runner_kid := case when b2 > 0 then lineup -> (b2 - 1) else null end;
      bip := private.bip_ratings(batter, fielder, runner_kid, thrower, draw_pa);
      contact_key := bip ->> 'barrel_key';
      power_key := bip ->> 'pop_key';
      glove_key := bip ->> 'mitt_key';
      speed_key := bip ->> 'legs_key';
      arm_key := bip ->> 'wing_key';
      hit_rating := coalesce((bip ->> 'hit_rating')::numeric, 50);
      pop_rating := coalesce((bip ->> 'pop_rating')::numeric, 50);
      mitt_rating := coalesce((bip ->> 'mitt_rating')::numeric, 50);
      legs_rating := coalesce((bip ->> 'legs_rating')::numeric, 50);
      run_legs := (bip ->> 'run_legs')::numeric;
      wing := (bip ->> 'wing')::numeric;
      hit_p := least(0.48, greatest(0.12, 0.27 + (hit_rating - mitt_rating) / 320));
      hit_p := least(0.62, greatest(0.08, hit_p * contact_mul));
      error_p := least(0.12, greatest(0.01, (0.02 + greatest(0, 55 - mitt_rating) / 800) * error_mul));
      if hit_p + error_p > 0.90 then
        error_p := greatest(0.01, 0.90 - hit_p);
      end if;

      if r1 < hit_p then
        lineup := private.bump_line(lineup, idx, 'ab', 1);
        lineup := private.bump_line(lineup, idx, 'h', 1);
        half_hits := half_hits + 1;
        if pit > 0 then
          fielding := private.bump_line(fielding, pit, 'ph', 1);
        end if;
        if hit_rating >= mitt_rating then
          if draw_pa % 2 = 0 then
            best := private.note_play(best, hit_rating - mitt_rating, true, contact_key, 'pos', batter);
          else
            best := private.note_play(best, hit_rating - mitt_rating, true, glove_key, 'neg', fielder);
          end if;
        end if;
        hr_p := 0.034 + ((pop_rating - 50) / 400) * power_mul;
        if power_key in ('launch_tendency', 'backspin_carry') then
          hr_p := hr_p + 0.008;
        end if;
        hr_p := least(0.22, greatest(0.01, hr_p));
        tp_p := least(0.08, greatest(0.005, 0.015 + (legs_rating - 50) / 900));
        db_p := least(0.30, greatest(0.08, 0.14 + (pop_rating - 45) / 500 + (legs_rating - 50) / 800));

        if r2 < hr_p then
          earned_n := 0;
          if not inning_blown then
            if b3 > 0 and not ue3 then earned_n := earned_n + 1; end if;
            if b2 > 0 and not ue2 then earned_n := earned_n + 1; end if;
            if b1 > 0 and not ue1 then earned_n := earned_n + 1; end if;
            earned_n := earned_n + 1;
          end if;
          scored := private.score_group(lineup, array[b3, b2, b1, idx], idx, true);
          lineup := scored -> 'lineup';
          run_n := (scored ->> 'runs')::integer;
          half_runs := half_runs + run_n;
          fielding := private.charge_pitcher(fielding, pit, run_n, least(earned_n, run_n));
          b1 := 0;
          b2 := 0;
          b3 := 0;
          ue1 := false;
          ue2 := false;
          ue3 := false;
          if wind = 'out' then
            events := events || jsonb_build_array(jsonb_build_object(
              'inning', inning,
              'half', half_name,
              'tag', 'wind_carried',
              'batter_id', lineup -> (idx - 1) ->> 'player_id',
              'name', lineup -> (idx - 1) ->> 'name'
            ));
          end if;
          if pop_rating >= 58 then
            best := private.note_play(best, pop_rating - 46, true, power_key, 'pos', batter);
          end if;
        elsif r2 < hr_p + tp_p then
          earned_n := 0;
          if not inning_blown then
            if b3 > 0 and not ue3 then earned_n := earned_n + 1; end if;
            if b2 > 0 and not ue2 then earned_n := earned_n + 1; end if;
            if b1 > 0 and not ue1 then earned_n := earned_n + 1; end if;
          end if;
          scored := private.score_group(lineup, array[b3, b2, b1], idx, true);
          lineup := scored -> 'lineup';
          run_n := (scored ->> 'runs')::integer;
          half_runs := half_runs + run_n;
          fielding := private.charge_pitcher(fielding, pit, run_n, least(earned_n, run_n));
          b1 := 0;
          b2 := 0;
          ue1 := false;
          ue2 := false;
          b3 := idx;
          ue3 := inning_blown;
          if legs_rating >= 55 then
            best := private.note_play(best, legs_rating - 43, true, speed_key, 'pos', batter);
          end if;
        elsif r2 < hr_p + tp_p + db_p then
          earned_n := 0;
          if not inning_blown then
            if b3 > 0 and not ue3 then earned_n := earned_n + 1; end if;
            if b2 > 0 and not ue2 then earned_n := earned_n + 1; end if;
          end if;
          scored := private.score_group(lineup, array[b3, b2], idx, true);
          lineup := scored -> 'lineup';
          run_n := (scored ->> 'runs')::integer;
          half_runs := half_runs + run_n;
          fielding := private.charge_pitcher(fielding, pit, run_n, least(earned_n, run_n));
          b3 := 0;
          ue3 := false;
          b2 := 0;
          ue2 := false;
          if b1 > 0 then
            b3 := b1;
            ue3 := ue1;
          end if;
          b1 := 0;
          ue1 := false;
          b2 := idx;
          ue2 := inning_blown;
          if legs_rating >= 55 then
            best := private.note_play(best, legs_rating - 43, true, speed_key, 'pos', batter);
          end if;
        else
          if b3 > 0 then
            earned_n := case when not ue3 and not inning_blown then 1 else 0 end;
            scored := private.score_group(lineup, array[b3], idx, true);
            lineup := scored -> 'lineup';
            run_n := (scored ->> 'runs')::integer;
            half_runs := half_runs + run_n;
            fielding := private.charge_pitcher(fielding, pit, run_n, least(earned_n, run_n));
            b3 := 0;
            ue3 := false;
          end if;
          if b2 > 0 then
            if run_legs is null then
              run_legs := 50;
            end if;
            if wing is null then
              wing := 50;
            end if;
            attempt := least(0.55, greatest(0.05, 0.14 + (run_legs - wing) / 240));
            thrown := least(0.72, greatest(0.18, 0.42 + (wing - run_legs) / 220));
            if outs < 2 and r3 < attempt then
              if r4 < thrown then
                runner := b2;
                outs := outs + 1;
                if pit > 0 then
                  fielding := private.bump_line(fielding, pit, 'outs', 1);
                end if;
                fielding := private.credit_slot(fielding, throw_slot, 'a', 1);
                fielding := private.credit_slot(fielding, 2, 'po', 1);
                events := events || jsonb_build_array(jsonb_build_object(
                  'inning', inning,
                  'half', half_name,
                  'tag', 'awkward_slide',
                  'batter_id', lineup -> (runner - 1) ->> 'player_id',
                  'name', lineup -> (runner - 1) ->> 'name'
                ));
                if wing >= run_legs then
                  if draw_pa % 2 = 0 then
                    best := private.note_play(best, wing - run_legs, true, arm_key, 'pos', thrower);
                  else
                    best := private.note_play(best, wing - run_legs, true, speed_key, 'neg', runner_kid);
                  end if;
                end if;
                b2 := 0;
                ue2 := false;
              else
                earned_n := case when not ue2 and not inning_blown then 1 else 0 end;
                scored := private.score_group(lineup, array[b2], idx, true);
                lineup := scored -> 'lineup';
                run_n := (scored ->> 'runs')::integer;
                half_runs := half_runs + run_n;
                fielding := private.charge_pitcher(fielding, pit, run_n, least(earned_n, run_n));
                if run_legs >= 55 then
                  best := private.note_play(best, run_legs - 43, true, speed_key, 'pos', runner_kid);
                end if;
                if wing < run_legs then
                  best := private.note_play(best, run_legs - wing, true, arm_key, 'neg', thrower);
                end if;
                b2 := 0;
                ue2 := false;
              end if;
            else
              if run_legs >= 55 then
                best := private.note_play(best, run_legs - 43, true, speed_key, 'pos', runner_kid);
              end if;
              b3 := b2;
              ue3 := ue2;
              b2 := 0;
              ue2 := false;
            end if;
          end if;
          if b1 > 0 then
            b2 := b1;
            ue2 := ue1;
            b1 := 0;
            ue1 := false;
          end if;
          b1 := idx;
          ue1 := inning_blown;
        end if;
      elsif r1 < hit_p + error_p then
        lineup := private.bump_line(lineup, idx, 'ab', 1);
        half_errors := half_errors + 1;
        if outs + phantom >= 2 then
          inning_blown := true;
        end if;
        phantom := phantom + 1;
        fielding := private.credit_slot(fielding, slot_no, 'e', 1);
        if mitt_rating <= hit_rating then
          if draw_pa % 2 = 0 then
            best := private.note_play(best, hit_rating - mitt_rating, true, contact_key, 'pos', batter);
          else
            best := private.note_play(best, hit_rating - mitt_rating, true, glove_key, 'neg', fielder);
          end if;
        end if;
        if sky in ('light_rain', 'heavy_rain') then
          events := events || jsonb_build_array(jsonb_build_object(
            'inning', inning,
            'half', half_name,
            'tag', 'rain_misplay',
            'batter_id', lineup -> (idx - 1) ->> 'player_id',
            'name', lineup -> (idx - 1) ->> 'name'
          ));
        end if;
        if b3 > 0 then
          scored := private.score_group(lineup, array[b3], idx, false);
          lineup := scored -> 'lineup';
          run_n := (scored ->> 'runs')::integer;
          half_runs := half_runs + run_n;
          fielding := private.charge_pitcher(fielding, pit, run_n, 0);
        end if;
        b3 := b2;
        ue3 := ue2;
        b2 := b1;
        ue2 := ue1;
        b1 := idx;
        ue1 := true;
      else
        lineup := private.bump_line(lineup, idx, 'ab', 1);
        dp_p := 0.16;
        if wing is not null then
          dp_p := least(0.28, greatest(0.06, 0.16 + (wing - 50) / 500));
        end if;
        if b1 > 0 and outs <= 1 and r4 < dp_p then
          outs := outs + 2;
          b1 := 0;
          ue1 := false;
          if pit > 0 then
            fielding := private.bump_line(fielding, pit, 'outs', 2);
          end if;
          fielding := private.credit_dp(fielding, 1 + floor(least(0.999999, greatest(0, r6)) * 3)::integer);
          half_dp := half_dp + 1;
        else
          outs := outs + 1;
          if pit > 0 then
            fielding := private.bump_line(fielding, pit, 'outs', 1);
          end if;
          if on_ground then
            if slot_no = 3 or r7 < 0.08 then
              fielding := private.credit_slot(fielding, slot_no, 'po', 1);
            else
              fielding := private.credit_slot(fielding, slot_no, 'a', 1);
              fielding := private.credit_slot(fielding, 3, 'po', 1);
            end if;
          else
            fielding := private.credit_slot(fielding, slot_no, 'po', 1);
          end if;
        end if;
        if mitt_rating >= hit_rating then
          if draw_pa % 2 = 0 then
            best := private.note_play(best, mitt_rating - hit_rating, true, glove_key, 'pos', fielder);
          else
            best := private.note_play(best, mitt_rating - hit_rating, true, contact_key, 'neg', batter);
          end if;
        end if;
        if pop_rating <= 40 then
          best := private.note_play(best, 52 - pop_rating, true, power_key, 'neg', batter);
        end if;
        if sky = 'fog' and r5 < least(0.40, 0.22 * strength) then
          events := events || jsonb_build_array(jsonb_build_object(
            'inning', inning,
            'half', half_name,
            'tag', 'fog_lost',
            'batter_id', lineup -> (idx - 1) ->> 'player_id',
            'name', lineup -> (idx - 1) ->> 'name'
          ));
        end if;
      end if;
    end if;

  end loop;

  half_lob := (case when b1 > 0 then 1 else 0 end)
    + (case when b2 > 0 then 1 else 0 end)
    + (case when b3 > 0 then 1 else 0 end);

  if jsonb_typeof(best -> 'event') = 'object' then
    events := events || jsonb_build_array(
      (best -> 'event') || jsonb_build_object('inning', inning, 'half', half_name, 'tag', 'stat')
    );
  end if;

  return jsonb_build_object(
    'lineup', lineup,
    'fielding', fielding,
    'bat', bat,
    'pa', pa,
    'half_runs', half_runs,
    'half_hits', half_hits,
    'half_errors', half_errors,
    'half_lob', half_lob,
    'half_dp', half_dp,
    'events', events
  );
end;
$func$;

comment on function private.play_half(jsonb) is
  'One half inning. Each plate appearance reads one hidden plate skill against one hidden pitcher skill. A ball in play reads one hidden contact skill, one hidden power skill, and the fielder''s hidden glove skill. A send reads the runner''s hidden speed against the thrower''s hidden arm. Visible ratings are not read. Putouts name the fielder who completed the out.';

revoke all on function private.play_half(jsonb) from public, anon, authenticated, service_role;

create or replace function private.used_clubhouse_items(target_game uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $func$
  select coalesce(
    (
      select jsonb_agg(
        jsonb_strip_nulls(jsonb_build_object(
          'team_id', packed.team_id,
          'name', packed.name,
          'kid', packed.kid
        ))
        order by packed.side_ord, packed.item_ord
      )
      from (
        select
          locks.team_id,
          case locks.team_id
            when games.away_team_id then 0
            when games.home_team_id then 1
            else 2
          end as side_ord,
          items.ord as item_ord,
          coalesce(nullif(btrim(items.item ->> 'name'), ''), 'ITEM') as name,
          case
            when items.item -> 'effect' ->> 'kind' = 'bat'
              and (items.item -> 'effect' ->> 'slot') ~ '^[1-9]$'
            then (
              select nullif(
                btrim(concat_ws(' ', seat.elem ->> 'given_name', seat.elem ->> 'family_name'))
                || case
                  when nullif(btrim(seat.elem ->> 'nickname'), '') is not null
                    then ' "' || btrim(seat.elem ->> 'nickname') || '"'
                  else ''
                end,
                ''
              )
              from jsonb_array_elements(coalesce(locks.card -> 'slots', '[]'::jsonb)) as seat(elem)
              where seat.elem ->> 'slot' = (items.item -> 'effect' ->> 'slot')
              limit 1
            )
            else null
          end as kid
        from public.games as games
        join public.lineup_locks as locks
          on locks.game_id = games.id
        cross join lateral jsonb_array_elements(locks.card -> 'items')
          with ordinality as items(item, ord)
        where games.id = target_game
          and games.status = 'final'
          and jsonb_typeof(locks.card -> 'items') = 'array'
          and (select auth.uid()) is not null
      ) as packed
    ),
    '[]'::jsonb
  );
$func$;

comment on function private.used_clubhouse_items(uuid) is
  'Item names packed on the cards of one final game. A bat assigned to a slot names that kid. A game that is not final, or a caller who is not signed in, returns an empty list. Hidden ratings stay unread.';

revoke all on function private.used_clubhouse_items(uuid) from public, anon, authenticated, service_role;
grant execute on function private.used_clubhouse_items(uuid) to authenticated;
