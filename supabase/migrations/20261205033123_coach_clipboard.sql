-- A coach's clipboard is that coach's alone.
-- A game reveals one hidden stat that affected each kid who played for that coach.
-- Another coach learns one hidden stat about half the time, from the same game.
-- The number stored is the number at the moment it was learned.

create function private.clipboard_hidden_keys()
returns text[]
language sql
immutable
set search_path = ''
as $func$
  select array[
    'barrel_accuracy', 'swing_timing', 'two_strike_fight', 'soft_contact', 'consistency',
    'raw_strength', 'launch_tendency', 'backspin_carry',
    'strike_zone_judgment', 'pitch_recognition', 'patience', 'chase_discipline',
    'first_step', 'top_speed', 'slide_agility', 'baserunning_reads',
    'hands_softness', 'range_first_step', 'reaction', 'reliability',
    'arm_strength', 'accuracy', 'release_quickness', 'carry',
    'fade_resistance', 'late_game_energy', 'recovery', 'heat_weather_tolerance', 'focus_endurance'
  ];
$func$;

comment on function private.clipboard_hidden_keys() is
  'The hidden ratings a clipboard may name. The same list the kid row stores.';

revoke all on function private.clipboard_hidden_keys() from public, anon, authenticated, service_role;

create function private.clipboard_affected(line jsonb, innings integer, warm boolean, in_play boolean)
returns text[]
language plpgsql
immutable
set search_path = ''
as $func$
declare
  keys text[] := array[]::text[];
  ab integer := coalesce((line ->> 'ab')::integer, 0);
  hits integer := coalesce((line ->> 'h')::integer, 0);
  walks integer := coalesce((line ->> 'bb')::integer, 0);
  strikeouts integer := coalesce((line ->> 'k')::integer, 0);
  outs integer := coalesce((line ->> 'outs')::integer, 0);
  putouts integer := coalesce((line ->> 'po')::integer, 0);
  assists integer := coalesce((line ->> 'a')::integer, 0);
  errors integer := coalesce((line ->> 'e')::integer, 0);
  pitching_hits integer := coalesce((line ->> 'ph')::integer, 0);
  pitching_walks integer := coalesce((line ->> 'pbb')::integer, 0);
  pitching_strikeouts integer := coalesce((line ->> 'pk')::integer, 0);
  slot integer := coalesce((line ->> 'slot')::integer, 0);
  pitched boolean := outs > 0 or pitching_hits > 0 or pitching_walks > 0 or pitching_strikeouts > 0;
  late boolean := coalesce(innings, 0) >= 7;
begin
  if ab > 0 or walks > 0 or strikeouts > 0 then
    keys := keys || array['strike_zone_judgment', 'pitch_recognition', 'patience', 'chase_discipline'];
  end if;
  if ab > strikeouts then
    keys := keys || array['barrel_accuracy', 'swing_timing', 'two_strike_fight', 'soft_contact', 'consistency'];
  end if;
  if hits > 0 then
    keys := keys || array[
      'raw_strength', 'launch_tendency', 'backspin_carry',
      'first_step', 'top_speed', 'slide_agility', 'baserunning_reads'
    ];
  end if;
  if pitched or assists > 0 then
    keys := keys || array['arm_strength', 'accuracy', 'release_quickness', 'carry'];
  end if;
  if pitched and late then
    keys := keys || array['fade_resistance', 'late_game_energy', 'recovery', 'focus_endurance'];
    if warm then
      keys := keys || array['heat_weather_tolerance'];
    end if;
  end if;
  if putouts > 0 or assists > 0 or errors > 0 or (slot between 2 and 9 and in_play) then
    keys := keys || array['hands_softness', 'range_first_step', 'reaction', 'reliability'];
  end if;
  return (
    select coalesce(array_agg(distinct item order by item), array[]::text[])
    from unnest(keys) as item
  );
end;
$func$;

comment on function private.clipboard_affected(jsonb, integer, boolean, boolean) is
  'Hidden ratings that entered this kid''s game. Eye on a plate appearance, contact on a ball in play, power and speed on a hit, arm on a pitch or a throw, fade from the seventh, heat in warm or hot air, glove on a chance or in the field when a ball was in play.';

revoke all on function private.clipboard_affected(jsonb, integer, boolean, boolean) from public, anon, authenticated, service_role;

create function private.clipboard_draw(coach uuid, player uuid, salt text)
returns integer
language sql
immutable
set search_path = ''
as $func$
  select ((hashtext(coach::text || ':' || player::text || ':' || salt)::bigint & 2147483647) % 2000000000)::integer;
$func$;

comment on function private.clipboard_draw(uuid, uuid, text) is
  'A stable draw index for one coach, one kid, and one purpose. The game seed still chooses the result.';

revoke all on function private.clipboard_draw(uuid, uuid, text) from public, anon, authenticated, service_role;

create function private.clipboard_choose(seed bigint, draw_index integer, choices text[])
returns text
language sql
immutable
set search_path = ''
as $func$
  select choices[1 + floor(private.game_roll(seed, draw_index) * cardinality(choices))::integer]
  where choices is not null and cardinality(choices) > 0;
$func$;

comment on function private.clipboard_choose(bigint, integer, text[]) is
  'Picks one hidden rating with the game seed. The same seed and the same list pick the same rating.';

revoke all on function private.clipboard_choose(bigint, integer, text[]) from public, anon, authenticated, service_role;

create function private.clipboard_open(hidden jsonb, wanted text[], known text[])
returns text[]
language sql
immutable
set search_path = ''
as $func$
  select coalesce(array_agg(key order by key), array[]::text[])
  from unnest(coalesce(wanted, array[]::text[])) as key
  where jsonb_typeof(hidden -> key) = 'number'
    and not (key = any (coalesce(known, array[]::text[])));
$func$;

comment on function private.clipboard_open(jsonb, text[], text[]) is
  'Hidden ratings this coach has not learned yet, limited to the wanted list, and only when the kid actually has that number.';

revoke all on function private.clipboard_open(jsonb, text[], text[]) from public, anon, authenticated, service_role;

create table public.coach_clipboard (
  coach_id uuid not null references public.profiles (id) on delete cascade,
  player_id uuid not null references public.players (id) on delete cascade,
  stat_key text not null,
  stat_value integer not null,
  kind text not null,
  game_id uuid references public.games (id) on delete cascade,
  revealed_at timestamptz not null default now(),
  constraint coach_clipboard_pk primary key (coach_id, player_id, stat_key),
  constraint coach_clipboard_kind check (kind in ('discovered', 'scouted')),
  constraint coach_clipboard_value check (stat_value between 1 and 100),
  constraint coach_clipboard_key check (stat_key in (
    'barrel_accuracy', 'swing_timing', 'two_strike_fight', 'soft_contact', 'consistency',
    'raw_strength', 'launch_tendency', 'backspin_carry',
    'strike_zone_judgment', 'pitch_recognition', 'patience', 'chase_discipline',
    'first_step', 'top_speed', 'slide_agility', 'baserunning_reads',
    'hands_softness', 'range_first_step', 'reaction', 'reliability',
    'arm_strength', 'accuracy', 'release_quickness', 'carry',
    'fade_resistance', 'late_game_energy', 'recovery', 'heat_weather_tolerance', 'focus_endurance'
  ))
);

comment on table public.coach_clipboard is
  'Hidden ratings one coach has learned about one kid. Discovered means the kid played for that coach. Scouted means the kid played for someone else. Nothing here is shared.';

create unique index coach_clipboard_game_idx
  on public.coach_clipboard (coach_id, player_id, game_id);

alter table public.coach_clipboard enable row level security;

create policy coach_clipboard_select on public.coach_clipboard
  for select to authenticated
  using (coach_id = (select auth.uid()));

revoke all on table public.coach_clipboard from public, anon;
grant select on table public.coach_clipboard to authenticated;

create function private.clipboard_reveal(
  coach uuid,
  player uuid,
  target_game uuid,
  learn_kind text,
  seed bigint,
  affected text[],
  hidden jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $func$
declare
  known text[];
  pool text[];
  choice text;
  amount integer;
begin
  if coach is null or player is null or target_game is null or hidden is null then
    return;
  end if;
  if learn_kind not in ('discovered', 'scouted') then
    return;
  end if;
  if exists (
    select 1
    from public.coach_clipboard as notes
    where notes.coach_id = coach
      and notes.player_id = player
      and notes.game_id = target_game
  ) then
    return;
  end if;

  select coalesce(array_agg(notes.stat_key), array[]::text[])
  into known
  from public.coach_clipboard as notes
  where notes.coach_id = coach
    and notes.player_id = player;

  pool := private.clipboard_open(hidden, affected, known);
  if learn_kind = 'scouted' and cardinality(pool) = 0 then
    pool := private.clipboard_open(hidden, private.clipboard_hidden_keys(), known);
  end if;
  if cardinality(pool) = 0 then
    return;
  end if;

  choice := private.clipboard_choose(coalesce(seed, 0), private.clipboard_draw(coach, player, learn_kind), pool);
  if choice is null or jsonb_typeof(hidden -> choice) is distinct from 'number' then
    return;
  end if;
  amount := least(100, greatest(1, round((hidden ->> choice)::numeric)::integer));

  insert into public.coach_clipboard (coach_id, player_id, stat_key, stat_value, kind, game_id)
  values (coach, player, choice, amount, learn_kind, target_game)
  on conflict do nothing;
end;
$func$;

comment on function private.clipboard_reveal(uuid, uuid, uuid, text, bigint, text[], jsonb) is
  'Writes one new hidden rating for one coach and one kid from one game. A discovered note stays inside the ratings that affected that kid. A scouted note prefers those, then any rating still unknown.';

revoke all on function private.clipboard_reveal(uuid, uuid, uuid, text, bigint, text[], jsonb) from public, anon, authenticated, service_role;

create function private.write_clipboard(target_game uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $func$
declare
  game_id uuid;
  season_id uuid;
  seed bigint;
  status text;
  result jsonb;
  weather jsonb;
  innings integer;
  warm boolean;
  in_play boolean;
  line jsonb;
  player_id uuid;
  team_id uuid;
  owner uuid;
  hidden jsonb;
  coach uuid;
begin
  select
    games.id,
    games.season_id,
    games.seed,
    games.status,
    games.result,
    games.weather
  into game_id, season_id, seed, status, result, weather
  from public.games as games
  where games.id = target_game;

  if game_id is null or status is distinct from 'final' then
    return;
  end if;
  if coalesce(result ->> 'forfeit', '') <> '' then
    return;
  end if;
  if jsonb_typeof(result -> 'lines') is distinct from 'array' then
    return;
  end if;

  innings := coalesce(jsonb_array_length(result -> 'innings'), 0);
  warm := lower(coalesce(weather -> 'opening' ->> 'heat', '')) in ('warm', 'hot')
    or lower(coalesce(weather -> 'shift' ->> 'heat', '')) in ('warm', 'hot');
  select exists (
    select 1
    from jsonb_array_elements(result -> 'lines') as played(line)
    where coalesce((played.line ->> 'ab')::integer, 0) > coalesce((played.line ->> 'k')::integer, 0)
      or coalesce((played.line ->> 'h')::integer, 0) > 0
  ) into in_play;

  for line in
    select elem
    from jsonb_array_elements(result -> 'lines') as elem
  loop
    begin
      player_id := nullif(line ->> 'player_id', '')::uuid;
      team_id := nullif(line ->> 'team_id', '')::uuid;
    exception
      when invalid_text_representation then
        continue;
    end;
    if player_id is null then
      continue;
    end if;

    select players.hidden_stats
    into hidden
    from public.players as players
    where players.id = player_id
      and players.season_id = season_id;
    if hidden is null then
      continue;
    end if;

    owner := null;
    if team_id is not null then
      select teams.coach_id
      into owner
      from public.teams as teams
      where teams.id = team_id
        and teams.season_id = season_id
        and teams.practice = false
        and teams.coach_id is not null;
    end if;

    if owner is not null then
      perform private.clipboard_reveal(
        owner,
        player_id,
        game_id,
        'discovered',
        seed,
        private.clipboard_affected(line, innings, warm, in_play),
        hidden
      );
    end if;

    for coach in
      select teams.coach_id
      from public.teams as teams
      where teams.season_id = season_id
        and teams.practice = false
        and teams.coach_id is not null
        and teams.coach_id is distinct from owner
    loop
      if private.game_roll(coalesce(seed, 0), private.clipboard_draw(coach, player_id, 'scout-roll')) < 0.5 then
        perform private.clipboard_reveal(
          coach,
          player_id,
          game_id,
          'scouted',
          seed,
          private.clipboard_affected(line, innings, warm, in_play),
          hidden
        );
      end if;
    end loop;
  end loop;
end;
$func$;

comment on function private.write_clipboard(uuid) is
  'After a played game, each coach discovers one affecting hidden rating for each of their own kids, and scouts one hidden rating for each other kid about half the time. A forfeit writes nothing. A generated kid who is not on a roster is skipped.';

revoke all on function private.write_clipboard(uuid) from public, anon, authenticated, service_role;

create function private.games_note_clipboard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $func$
begin
  if new.status = 'final' and old.status is distinct from 'final' then
    perform private.write_clipboard(new.id);
  end if;
  return new;
end;
$func$;

comment on function private.games_note_clipboard() is
  'Notes the clipboard when a scheduled game becomes final.';

revoke all on function private.games_note_clipboard() from public, anon, authenticated, service_role;

create trigger games_note_clipboard
  after update of status on public.games
  for each row
  execute function private.games_note_clipboard();
