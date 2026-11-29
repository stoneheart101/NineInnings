-- A new season needs at least 9 draft rounds, so each club leaves the draft full.
-- Seasons already opened keep the rounds they have. The table check stays at 1.

create or replace function private.create_season(
  season_name text,
  weekdays integer[],
  practice_days integer,
  season_weeks integer,
  rounds integer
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
    settings_version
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
    rules.version
  )
  returning id into new_id;

  return new_id;
end;
$func$;

comment on function private.create_season(text, integer[], integer, integer, integer) is
  'A commissioner opens a season. Draft rounds start at 9 so each club can field a nine, and they stop at the roster cap.';
