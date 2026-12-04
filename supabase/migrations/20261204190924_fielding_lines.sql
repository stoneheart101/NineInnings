-- Putouts, assists, errors, and double plays stay with the fielders.
-- Pitching hits, runs, walks, and strikeouts stay with the pitcher.
-- The pitcher's outs are innings pitched. They are not that pitcher's putouts.
-- Team errors belong to the club that was in the field.

create or replace function private.bump_line(doc jsonb, idx integer, stat text, n integer)
returns jsonb
language plpgsql
immutable
set search_path = ''
as $func$
declare
  cur integer;
begin
  if doc is null or idx is null or idx < 1 or n is null or n = 0 then
    return doc;
  end if;
  if stat not in (
    'ab', 'h', 'r', 'rbi', 'bb', 'k', 'outs',
    'po', 'a', 'e', 'dp',
    'ph', 'pr', 'per', 'pbb', 'pk'
  ) then
    return doc;
  end if;
  cur := coalesce((doc -> (idx - 1) ->> stat)::integer, 0);
  return jsonb_set(doc, array[(idx - 1)::text, stat], to_jsonb(cur + n), true);
end;
$func$;

comment on function private.bump_line(jsonb, integer, text, integer) is
  'Adds to one counting stat on a working lineup. Hidden ratings are not a stat it will write.';

revoke all on function private.bump_line(jsonb, integer, text, integer) from public, anon, authenticated, service_role;

create or replace function private.line_from(kid jsonb, team uuid)
returns jsonb
language sql
immutable
set search_path = ''
as $func$
  select jsonb_build_object(
    'team_id', team,
    'player_id', kid ->> 'player_id',
    'slot', (kid ->> 'slot')::integer,
    'name', kid ->> 'name',
    'ab', coalesce((kid ->> 'ab')::integer, 0),
    'h', coalesce((kid ->> 'h')::integer, 0),
    'r', coalesce((kid ->> 'r')::integer, 0),
    'rbi', coalesce((kid ->> 'rbi')::integer, 0),
    'bb', coalesce((kid ->> 'bb')::integer, 0),
    'k', coalesce((kid ->> 'k')::integer, 0),
    'outs', coalesce((kid ->> 'outs')::integer, 0),
    'po', coalesce((kid ->> 'po')::integer, 0),
    'a', coalesce((kid ->> 'a')::integer, 0),
    'e', coalesce((kid ->> 'e')::integer, 0),
    'dp', coalesce((kid ->> 'dp')::integer, 0),
    'ph', coalesce((kid ->> 'ph')::integer, 0),
    'pr', coalesce((kid ->> 'pr')::integer, 0),
    'per', coalesce((kid ->> 'per')::integer, 0),
    'pbb', coalesce((kid ->> 'pbb')::integer, 0),
    'pk', coalesce((kid ->> 'pk')::integer, 0)
  );
$func$;

comment on function private.line_from(jsonb, uuid) is
  'One kid line for the stored result. Batting, pitching, and defense. Hidden ratings stay off.';

revoke all on function private.line_from(jsonb, uuid) from public, anon, authenticated, service_role;

create or replace function private.credit_slot(fielding jsonb, slot integer, stat text, n integer)
returns jsonb
language plpgsql
immutable
set search_path = ''
as $func$
declare
  i integer;
  nlen integer;
  at integer := 0;
begin
  if fielding is null or slot is null or n is null or n = 0 then
    return fielding;
  end if;
  nlen := coalesce(jsonb_array_length(fielding), 0);
  for i in 0..nlen - 1 loop
    if (fielding -> i ->> 'slot')::integer = slot then
      at := i + 1;
      exit;
    end if;
  end loop;
  if at = 0 and stat = 'po' then
    for i in 0..nlen - 1 loop
      if (fielding -> i ->> 'slot')::integer = 1 then
        at := i + 1;
        exit;
      end if;
    end loop;
  end if;
  if at = 0 then
    return fielding;
  end if;
  return private.bump_line(fielding, at, stat, n);
end;
$func$;

comment on function private.credit_slot(jsonb, integer, text, integer) is
  'Adds a fielding stat to the kid in that slot. A missing putout falls back to the pitcher so the outs still add up.';

revoke all on function private.credit_slot(jsonb, integer, text, integer) from public, anon, authenticated, service_role;

create or replace function private.charge_pitcher(fielding jsonb, pit integer, runs integer, earned integer)
returns jsonb
language plpgsql
immutable
set search_path = ''
as $func$
begin
  if fielding is null or pit is null or pit < 1 or runs is null or runs <= 0 then
    return fielding;
  end if;
  fielding := private.bump_line(fielding, pit, 'pr', runs);
  if earned is not null and earned > 0 then
    fielding := private.bump_line(fielding, pit, 'per', least(earned, runs));
  end if;
  return fielding;
end;
$func$;

comment on function private.charge_pitcher(jsonb, integer, integer, integer) is
  'Charges the pitcher with runs allowed, and the earned ones among them.';

revoke all on function private.charge_pitcher(jsonb, integer, integer, integer) from public, anon, authenticated, service_role;

create or replace function private.play_slot(kind text, roll numeric)
returns integer
language sql
immutable
set search_path = ''
as $func$
  select case kind
    when 'fly' then (array[7, 8, 9, 7, 8, 9, 8, 7, 9, 6, 4, 5])[1 + floor(least(0.999999, greatest(0, coalesce(roll, 0))) * 12)::integer]
    when 'ground' then (array[6, 6, 4, 4, 5, 3, 1, 6, 4, 5])[1 + floor(least(0.999999, greatest(0, coalesce(roll, 0))) * 10)::integer]
    when 'error' then (array[6, 4, 5, 3, 9, 8, 7, 2, 1, 6])[1 + floor(least(0.999999, greatest(0, coalesce(roll, 0))) * 10)::integer]
    else 8
  end;
$func$;

comment on function private.play_slot(text, numeric) is
  'Picks the fielder for a fly, a ground ball, or an error. The draw does not change the play.';

revoke all on function private.play_slot(text, numeric) from public, anon, authenticated, service_role;

create or replace function private.credit_dp(fielding jsonb, style integer)
returns jsonb
language plpgsql
immutable
set search_path = ''
as $func$
declare
  doc jsonb := fielding;
begin
  if style = 2 then
    doc := private.credit_slot(doc, 4, 'a', 1);
    doc := private.credit_slot(doc, 4, 'dp', 1);
    doc := private.credit_slot(doc, 6, 'po', 1);
    doc := private.credit_slot(doc, 6, 'a', 1);
    doc := private.credit_slot(doc, 6, 'dp', 1);
  elsif style = 3 then
    doc := private.credit_slot(doc, 5, 'a', 1);
    doc := private.credit_slot(doc, 5, 'dp', 1);
    doc := private.credit_slot(doc, 4, 'po', 1);
    doc := private.credit_slot(doc, 4, 'a', 1);
    doc := private.credit_slot(doc, 4, 'dp', 1);
  else
    doc := private.credit_slot(doc, 6, 'a', 1);
    doc := private.credit_slot(doc, 6, 'dp', 1);
    doc := private.credit_slot(doc, 4, 'po', 1);
    doc := private.credit_slot(doc, 4, 'a', 1);
    doc := private.credit_slot(doc, 4, 'dp', 1);
  end if;
  doc := private.credit_slot(doc, 3, 'po', 1);
  doc := private.credit_slot(doc, 3, 'dp', 1);
  return doc;
end;
$func$;

comment on function private.credit_dp(jsonb, integer) is
  'Two putouts on a double play. 6-4-3, 4-6-3, or 5-4-3. Everyone who touched it gets a double play.';

revoke all on function private.credit_dp(jsonb, integer) from public, anon, authenticated, service_role;

create or replace function private.po_total(fielding jsonb)
returns integer
language sql
immutable
set search_path = ''
as $func$
  select coalesce(sum(coalesce((kid ->> 'po')::integer, 0)), 0)::integer
  from jsonb_array_elements(coalesce(fielding, '[]'::jsonb)) as kid;
$func$;

revoke all on function private.po_total(jsonb) from public, anon, authenticated, service_role;

create or replace function private.fill_putouts(fielding jsonb, pit integer, before_po integer, outs_n integer)
returns jsonb
language plpgsql
immutable
set search_path = ''
as $func$
declare
  gap integer;
begin
  gap := coalesce(outs_n, 0) - (private.po_total(fielding) - coalesce(before_po, 0));
  if gap > 0 and pit is not null and pit > 0 then
    fielding := private.bump_line(fielding, pit, 'po', gap);
  end if;
  return fielding;
end;
$func$;

comment on function private.fill_putouts(jsonb, integer, integer, integer) is
  'Gives the pitcher any putout the play did not already name, so team putouts still equal the outs.';

revoke all on function private.fill_putouts(jsonb, integer, integer, integer) from public, anon, authenticated, service_role;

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
  glove_sum numeric := 0;
  glove_n integer := 0;
  arm_sum numeric := 0;
  arm_n integer := 0;
  field_glove numeric := 50;
  field_arm numeric := 50;
  cmd numeric := 50;
  fade_amt numeric := 0;
  fade_rating numeric := 50;
  heat_tol numeric := 50;
  eye numeric;
  contact numeric;
  power numeric;
  speed numeric;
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
  faded boolean := false;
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
    elsif (fielding -> i ->> 'slot')::integer between 2 and 9 then
      glove_sum := glove_sum + coalesce((fielding -> i ->> 'glove')::numeric, 50);
      arm_sum := arm_sum + coalesce((fielding -> i ->> 'arm')::numeric, 50);
      glove_n := glove_n + 1;
      arm_n := arm_n + 1;
    end if;
  end loop;
  if glove_n > 0 then
    field_glove := glove_sum / glove_n;
    field_arm := arm_sum / arm_n;
  end if;
  if pit > 0 then
    cmd := coalesce((fielding -> (pit - 1) ->> 'cmd')::numeric, 50);
    fade_rating := coalesce((fielding -> (pit - 1) ->> 'fade')::numeric, 50);
    heat_tol := coalesce((fielding -> (pit - 1) ->> 'heat')::numeric, 50);
  end if;
  if inning >= 7 then
    fade_amt := greatest(0, (65 - fade_rating) / 180);
    if hot_fade > 0 then
      fade_amt := fade_amt + hot_fade * least(1.5, greatest(0.25, 1 - (heat_tol - 50) / 120));
    end if;
    fade_amt := least(0.40, greatest(0, fade_amt));
    cmd := cmd * (1 - fade_amt);
    field_glove := field_glove * (1 - fade_amt * 0.55);
  end if;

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
    if inning >= 7 and fade_amt > 0.08 and not faded then
      events := events || jsonb_build_array(jsonb_build_object(
        'inning', inning,
        'half', half_name,
        'tag', 'late_fade',
        'batter_id', case when pit > 0 then fielding -> (pit - 1) ->> 'player_id' else lineup -> (idx - 1) ->> 'player_id' end,
        'name', case when pit > 0 then fielding -> (pit - 1) ->> 'name' else lineup -> (idx - 1) ->> 'name' end
      ));
      faded := true;
    end if;

    eye := coalesce((lineup -> (idx - 1) ->> 'eye')::numeric, 50);
    contact := coalesce((lineup -> (idx - 1) ->> 'contact')::numeric, 50);
    walk_p := least(0.20, greatest(0.03, 0.05 + (eye - cmd) / 400));
    k_p := least(0.32, greatest(0.05, 0.10 + (cmd - eye) / 350));
    if walk_p + k_p > 0.85 then
      scale := 0.85 / (walk_p + k_p);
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
    elsif r0 < walk_p + k_p then
      lineup := private.bump_line(lineup, idx, 'ab', 1);
      lineup := private.bump_line(lineup, idx, 'k', 1);
      outs := outs + 1;
      if pit > 0 then
        fielding := private.bump_line(fielding, pit, 'outs', 1);
        fielding := private.bump_line(fielding, pit, 'pk', 1);
      end if;
      fielding := private.credit_slot(fielding, 2, 'po', 1);
    else
      hit_p := least(0.50, greatest(0.15, 0.28 + (contact - field_glove) / 300));
      hit_p := least(0.70, greatest(0.05, hit_p * contact_mul));
      error_p := least(0.12, greatest(0.01, (0.02 + greatest(0, 55 - field_glove) / 800) * error_mul));
      if hit_p + error_p > 0.92 then
        error_p := greatest(0.01, 0.92 - hit_p);
      end if;

      if r1 < hit_p then
        lineup := private.bump_line(lineup, idx, 'ab', 1);
        lineup := private.bump_line(lineup, idx, 'h', 1);
        half_hits := half_hits + 1;
        if pit > 0 then
          fielding := private.bump_line(fielding, pit, 'ph', 1);
        end if;
        power := coalesce((lineup -> (idx - 1) ->> 'power')::numeric, 50) * power_mul;
        if (lineup -> (idx - 1) ->> 'bat') = 'true' then
          power := power * 1.15;
        end if;
        speed := coalesce((lineup -> (idx - 1) ->> 'speed')::numeric, 50);
        hr_p := least(0.22, greatest(0.01, 0.04 + (power - 50) / 350));
        tp_p := least(0.08, greatest(0.005, 0.015 + (speed - 50) / 900));
        db_p := least(0.30, greatest(0.08, 0.14 + (power - 45) / 500 + (speed - 50) / 800));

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
            attempt := least(0.60, greatest(0.05, 0.12 + (speed - field_arm) / 220));
            thrown := least(0.75, greatest(0.15, 0.40 + (field_arm - speed) / 200));
            if outs < 2 and r3 < attempt then
              if r4 < thrown then
                runner := b2;
                outs := outs + 1;
                if pit > 0 then
                  fielding := private.bump_line(fielding, pit, 'outs', 1);
                end if;
                fielding := private.credit_slot(fielding, private.play_slot('fly', r6), 'a', 1);
                fielding := private.credit_slot(fielding, 2, 'po', 1);
                events := events || jsonb_build_array(jsonb_build_object(
                  'inning', inning,
                  'half', half_name,
                  'tag', 'awkward_slide',
                  'batter_id', lineup -> (runner - 1) ->> 'player_id',
                  'name', lineup -> (runner - 1) ->> 'name'
                ));
                b2 := 0;
                ue2 := false;
              else
                earned_n := case when not ue2 and not inning_blown then 1 else 0 end;
                scored := private.score_group(lineup, array[b2], idx, true);
                lineup := scored -> 'lineup';
                run_n := (scored ->> 'runs')::integer;
                half_runs := half_runs + run_n;
                fielding := private.charge_pitcher(fielding, pit, run_n, least(earned_n, run_n));
                b2 := 0;
                ue2 := false;
              end if;
            else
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
        fielding := private.credit_slot(fielding, private.play_slot('error', r6), 'e', 1);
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
        if b1 > 0 and outs <= 1 and r4 < 0.16 then
          outs := outs + 2;
          b1 := 0;
          ue1 := false;
          if pit > 0 then
            fielding := private.bump_line(fielding, pit, 'outs', 2);
          end if;
          fielding := private.credit_dp(fielding, 1 + floor(least(0.999999, greatest(0, r6)) * 3)::integer);
        else
          outs := outs + 1;
          if pit > 0 then
            fielding := private.bump_line(fielding, pit, 'outs', 1);
          end if;
          if r7 < 0.55 then
            slot_no := private.play_slot('ground', r6);
            if slot_no = 3 or r7 < 0.08 then
              fielding := private.credit_slot(fielding, slot_no, 'po', 1);
            else
              fielding := private.credit_slot(fielding, slot_no, 'a', 1);
              fielding := private.credit_slot(fielding, 3, 'po', 1);
            end if;
          else
            fielding := private.credit_slot(fielding, private.play_slot('fly', r6), 'po', 1);
          end if;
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

    fielding := private.fill_putouts(fielding, pit, po_mark, outs - outs_mark);
  end loop;

  half_lob := (case when b1 > 0 then 1 else 0 end)
    + (case when b2 > 0 then 1 else 0 end)
    + (case when b3 > 0 then 1 else 0 end);

  return jsonb_build_object(
    'lineup', lineup,
    'fielding', fielding,
    'bat', bat,
    'pa', pa,
    'half_runs', half_runs,
    'half_hits', half_hits,
    'half_errors', half_errors,
    'half_lob', half_lob,
    'events', events
  );
end;
$func$;

comment on function private.play_half(jsonb) is
  'One half inning. Putouts name the fielder who completed the out. The pitcher keeps innings pitched, hits, runs, walks, and strikeouts.';

revoke all on function private.play_half(jsonb) from public, anon, authenticated, service_role;

create or replace function private.simulate_game(target_game uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $func$
<<sim>>
declare
  uid uuid := (select auth.uid());
  game_id uuid;
  season_id uuid;
  home_id uuid;
  away_id uuid;
  game_status text;
  weather jsonb;
  seed bigint;
  settings_version integer;
  stored jsonb;
  boss uuid;
  away_name text;
  home_name text;
  away jsonb;
  home jsonb;
  strength numeric;
  sky text;
  wind text;
  heat text;
  contact_mul numeric := 1;
  power_mul numeric := 1;
  error_mul numeric := 1;
  hot_fade numeric := 0;
  ball_n integer := 0;
  ice_n integer := 0;
  has_field boolean := false;
  inning integer;
  pa integer := 0;
  away_bat integer := 0;
  home_bat integer := 0;
  away_runs integer := 0;
  home_runs integer := 0;
  away_hits integer := 0;
  home_hits integer := 0;
  away_errors integer := 0;
  home_errors integer := 0;
  away_lob integer := 0;
  home_lob integer := 0;
  away_po integer;
  home_po integer;
  away_ip integer;
  home_ip integer;
  away_e integer;
  home_e integer;
  away_pr integer;
  home_pr integer;
  away_ph integer;
  home_ph integer;
  away_pk integer;
  home_pk integer;
  away_k integer;
  home_k integer;
  innings jsonb := '[]'::jsonb;
  events jsonb := '[]'::jsonb;
  lines jsonb := '[]'::jsonb;
  top jsonb;
  bot jsonb;
  built jsonb;
  half_away integer;
  half_home integer;
  winner text;
  kid jsonb;
  i integer;
  inning_away integer;
  inning_home integer;
  away_line_runs integer;
  home_line_runs integer;
  away_line_hits integer;
  home_line_hits integer;
  air jsonb;
  shift jsonb;
  shift_hit boolean := false;
  mods jsonb;
begin
  if uid is null then
    raise exception 'SIGN IN FIRST';
  end if;

  select
    games.id,
    games.season_id,
    games.home_team_id,
    games.away_team_id,
    games.status,
    games.weather,
    games.seed,
    games.settings_version,
    games.result
  into
    game_id,
    season_id,
    home_id,
    away_id,
    game_status,
    weather,
    seed,
    settings_version,
    stored
  from public.games as games
  where games.id = target_game
  for update;

  if game_id is null then
    raise exception 'THAT GAME IS NOT HERE';
  end if;

  select seasons.commissioner_id
  into boss
  from public.seasons as seasons
  where seasons.id = season_id;

  if boss is distinct from uid then
    raise exception 'ONLY THE COMMISSIONER PLAYS THIS ONE';
  end if;

  if game_status = 'final' and stored is not null then
    return stored;
  end if;

  if game_status is distinct from 'scheduled' then
    raise exception 'THE GAME HAS ALREADY BEEN PLAYED';
  end if;

  if (
    select count(*)
    from public.lineup_locks as locks
    where locks.game_id = target_game
      and locks.team_id in (away_id, home_id)
  ) < 2 then
    raise exception 'THE CARD IS NOT LOCKED';
  end if;

  select (settings ->> 'weather_effect_strength')::numeric
  into strength
  from public.game_settings as settings
  where settings.version = settings_version;

  if strength is null then
    raise exception 'THE RULES ARE NOT HERE';
  end if;

  select teams.name into away_name from public.teams as teams where teams.id = away_id;
  select teams.name into home_name from public.teams as teams where teams.id = home_id;
  away_name := coalesce(nullif(btrim(away_name), ''), 'TEAM');
  home_name := coalesce(nullif(btrim(home_name), ''), 'TEAM');

  away := private.load_side(target_game, away_id);
  home := private.load_side(target_game, home_id);

  weather := private.realize_weather(weather, seed);
  air := weather -> 'opening';
  shift := weather -> 'shift';
  select
    count(*) filter (where item -> 'effect' ->> 'kind' = 'baseballs'),
    count(*) filter (where item -> 'effect' ->> 'kind' = 'ice_pops'),
    coalesce(bool_or(item -> 'effect' ->> 'kind' = 'field'), false)
  into ball_n, ice_n, has_field
  from public.lineup_locks as locks
  cross join lateral jsonb_array_elements(locks.card -> 'items') as packed(item)
  where locks.game_id = target_game
    and locks.team_id in (away_id, home_id);

  for inning in 1..12 loop
    if jsonb_typeof(shift) = 'object'
      and not shift_hit
      and (shift ->> 'inning')::integer = inning
      and shift ->> 'half' = 'top'
    then
      air := shift;
      shift_hit := true;
    end if;
    mods := private.weather_mods(
      air ->> 'sky',
      air ->> 'wind',
      coalesce(air ->> 'wind_speed', 'calm'),
      air ->> 'heat',
      strength,
      coalesce(ball_n, 0),
      coalesce(ice_n, 0),
      coalesce(has_field, false)
    );
    contact_mul := (mods ->> 'contact_mul')::numeric;
    power_mul := (mods ->> 'power_mul')::numeric;
    error_mul := (mods ->> 'error_mul')::numeric;
    hot_fade := (mods ->> 'hot_fade')::numeric;
    sky := mods ->> 'sky';
    wind := mods ->> 'wind';
    top := private.play_half(jsonb_build_object(
      'seed', seed,
      'pa', pa,
      'inning', inning,
      'half', 'top',
      'lineup', away,
      'fielding', home,
      'bat', away_bat,
      'team_runs', away_runs,
      'other_runs', home_runs,
      'walkoff', false,
      'contact_mul', contact_mul,
      'power_mul', power_mul,
      'error_mul', error_mul,
      'hot_fade', hot_fade,
      'sky', sky,
      'wind', wind,
      'strength', strength
    ));
    away := top -> 'lineup';
    home := top -> 'fielding';
    half_away := (top ->> 'half_runs')::integer;
    away_runs := away_runs + half_away;
    away_hits := away_hits + (top ->> 'half_hits')::integer;
    home_errors := home_errors + (top ->> 'half_errors')::integer;
    away_lob := away_lob + coalesce((top ->> 'half_lob')::integer, 0);
    away_bat := (top ->> 'bat')::integer;
    pa := (top ->> 'pa')::integer;
    events := events || coalesce(top -> 'events', '[]'::jsonb);

    if inning >= 9 and home_runs > away_runs then
      innings := innings || jsonb_build_array(jsonb_build_object(
        'inning', inning,
        'away', half_away,
        'home', null
      ));
      exit;
    end if;

    if jsonb_typeof(shift) = 'object'
      and not shift_hit
      and (shift ->> 'inning')::integer = inning
      and shift ->> 'half' = 'bottom'
    then
      air := shift;
      shift_hit := true;
    end if;
    mods := private.weather_mods(
      air ->> 'sky',
      air ->> 'wind',
      coalesce(air ->> 'wind_speed', 'calm'),
      air ->> 'heat',
      strength,
      coalesce(ball_n, 0),
      coalesce(ice_n, 0),
      coalesce(has_field, false)
    );
    contact_mul := (mods ->> 'contact_mul')::numeric;
    power_mul := (mods ->> 'power_mul')::numeric;
    error_mul := (mods ->> 'error_mul')::numeric;
    hot_fade := (mods ->> 'hot_fade')::numeric;
    sky := mods ->> 'sky';
    wind := mods ->> 'wind';
    bot := private.play_half(jsonb_build_object(
      'seed', seed,
      'pa', pa,
      'inning', inning,
      'half', 'bottom',
      'lineup', home,
      'fielding', away,
      'bat', home_bat,
      'team_runs', home_runs,
      'other_runs', away_runs,
      'walkoff', inning >= 9,
      'contact_mul', contact_mul,
      'power_mul', power_mul,
      'error_mul', error_mul,
      'hot_fade', hot_fade,
      'sky', sky,
      'wind', wind,
      'strength', strength
    ));
    home := bot -> 'lineup';
    away := bot -> 'fielding';
    half_home := (bot ->> 'half_runs')::integer;
    home_runs := home_runs + half_home;
    home_hits := home_hits + (bot ->> 'half_hits')::integer;
    away_errors := away_errors + (bot ->> 'half_errors')::integer;
    home_lob := home_lob + coalesce((bot ->> 'half_lob')::integer, 0);
    home_bat := (bot ->> 'bat')::integer;
    pa := (bot ->> 'pa')::integer;
    events := events || coalesce(bot -> 'events', '[]'::jsonb);
    innings := innings || jsonb_build_array(jsonb_build_object(
      'inning', inning,
      'away', half_away,
      'home', half_home
    ));

    if inning >= 9 and away_runs <> home_runs then
      exit;
    end if;
  end loop;

  if not shift_hit then
    weather := (weather - 'shift') || jsonb_build_object('shift', null);
  end if;

  for i in 0..coalesce(jsonb_array_length(away), 0) - 1 loop
    kid := away -> i;
    lines := lines || jsonb_build_array(private.line_from(kid, away_id));
  end loop;
  for i in 0..coalesce(jsonb_array_length(home), 0) - 1 loop
    kid := home -> i;
    lines := lines || jsonb_build_array(private.line_from(kid, home_id));
  end loop;

  winner := case
    when home_runs > away_runs then 'home'
    when away_runs > home_runs then 'away'
    else 'tie'
  end;

  built := jsonb_build_object(
    'innings', innings,
    'away', jsonb_build_object(
      'team_id', away_id,
      'name', away_name,
      'runs', away_runs,
      'hits', away_hits,
      'errors', away_errors,
      'lob', away_lob
    ),
    'home', jsonb_build_object(
      'team_id', home_id,
      'name', home_name,
      'runs', home_runs,
      'hits', home_hits,
      'errors', home_errors,
      'lob', home_lob
    ),
    'winner', winner,
    'lines', lines,
    'events', events
  );

  select coalesce(sum((inn ->> 'away')::integer), 0)
  into inning_away
  from jsonb_array_elements(innings) as inn;

  select coalesce(sum(
    case
      when jsonb_typeof(inn -> 'home') = 'number' then (inn ->> 'home')::integer
      else 0
    end
  ), 0)
  into inning_home
  from jsonb_array_elements(innings) as inn;

  select
    coalesce(sum((ln ->> 'r')::integer) filter (where ln ->> 'team_id' = away_id::text), 0),
    coalesce(sum((ln ->> 'r')::integer) filter (where ln ->> 'team_id' = home_id::text), 0),
    coalesce(sum((ln ->> 'h')::integer) filter (where ln ->> 'team_id' = away_id::text), 0),
    coalesce(sum((ln ->> 'h')::integer) filter (where ln ->> 'team_id' = home_id::text), 0)
  into away_line_runs, home_line_runs, away_line_hits, home_line_hits
  from jsonb_array_elements(lines) as ln;

  select
    coalesce(sum((ln ->> 'po')::integer) filter (where ln ->> 'team_id' = away_id::text), 0),
    coalesce(sum((ln ->> 'po')::integer) filter (where ln ->> 'team_id' = home_id::text), 0),
    coalesce(sum((ln ->> 'outs')::integer) filter (where ln ->> 'team_id' = away_id::text), 0),
    coalesce(sum((ln ->> 'outs')::integer) filter (where ln ->> 'team_id' = home_id::text), 0),
    coalesce(sum((ln ->> 'e')::integer) filter (where ln ->> 'team_id' = away_id::text), 0),
    coalesce(sum((ln ->> 'e')::integer) filter (where ln ->> 'team_id' = home_id::text), 0),
    coalesce(sum((ln ->> 'pr')::integer) filter (where ln ->> 'team_id' = away_id::text), 0),
    coalesce(sum((ln ->> 'pr')::integer) filter (where ln ->> 'team_id' = home_id::text), 0),
    coalesce(sum((ln ->> 'ph')::integer) filter (where ln ->> 'team_id' = away_id::text), 0),
    coalesce(sum((ln ->> 'ph')::integer) filter (where ln ->> 'team_id' = home_id::text), 0),
    coalesce(sum((ln ->> 'pk')::integer) filter (where ln ->> 'team_id' = away_id::text), 0),
    coalesce(sum((ln ->> 'pk')::integer) filter (where ln ->> 'team_id' = home_id::text), 0),
    coalesce(sum((ln ->> 'k')::integer) filter (where ln ->> 'team_id' = away_id::text), 0),
    coalesce(sum((ln ->> 'k')::integer) filter (where ln ->> 'team_id' = home_id::text), 0)
  into away_po, home_po, away_ip, home_ip, away_e, home_e, away_pr, home_pr, away_ph, home_ph, away_pk, home_pk, away_k, home_k
  from jsonb_array_elements(lines) as ln;

  if inning_away <> away_runs
    or inning_home <> home_runs
    or away_line_runs <> away_runs
    or home_line_runs <> home_runs
    or away_line_hits <> away_hits
    or home_line_hits <> home_hits

    or away_po <> away_ip
    or home_po <> home_ip
    or away_e <> away_errors
    or home_e <> home_errors
    or away_pr <> home_runs
    or home_pr <> away_runs
    or away_ph <> home_hits
    or home_ph <> away_hits
    or away_pk <> home_k
    or home_pk <> away_k
    or exists (
      select 1
      from jsonb_array_elements(lines) as ln
      where (ln ->> 'ab')::integer < 0
        or (ln ->> 'h')::integer < 0
        or (ln ->> 'r')::integer < 0
        or (ln ->> 'rbi')::integer < 0
        or (ln ->> 'bb')::integer < 0
        or (ln ->> 'k')::integer < 0
        or (ln ->> 'outs')::integer < 0
        or (ln ->> 'po')::integer < 0
        or (ln ->> 'a')::integer < 0
        or (ln ->> 'e')::integer < 0
        or (ln ->> 'dp')::integer < 0
        or coalesce((ln ->> 'per')::integer, 0) > coalesce((ln ->> 'pr')::integer, 0)
        or (ln ->> 'h')::integer > (ln ->> 'ab')::integer
    )
  then
    raise exception 'THE BOOKS DO NOT BALANCE';
  end if;

  -- Phase 15 owns the purse, the standings, packed-item counts, and removing this button.
  update public.games as games
  set status = 'final',
      result = built,
      weather = sim.weather
  where games.id = target_game;

  return built;
end;
$func$;


comment on function private.simulate_game(uuid) is
  'Plays a scheduled game from the lock snapshot and the seed. Putouts match the defensive outs. Errors and left on base stay with the right club. The opening weather locks here and may change at one later top or bottom. A final game returns the stored result.';

