-- write_clipboard named its locals after the columns it reads.
-- A final game then failed, and the status update rolled back.

create or replace function private.write_clipboard(target_game uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $func$
#variable_conflict use_variable
declare
  played_id uuid;
  played_season uuid;
  played_seed bigint;
  played_status text;
  played_result jsonb;
  played_weather jsonb;
  innings integer;
  warm boolean;
  in_play boolean;
  line jsonb;
  kid_id uuid;
  club_id uuid;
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
  into played_id, played_season, played_seed, played_status, played_result, played_weather
  from public.games as games
  where games.id = target_game;

  if played_id is null or played_status is distinct from 'final' then
    return;
  end if;
  if coalesce(played_result ->> 'forfeit', '') <> '' then
    return;
  end if;
  if jsonb_typeof(played_result -> 'lines') is distinct from 'array' then
    return;
  end if;

  innings := coalesce(jsonb_array_length(played_result -> 'innings'), 0);
  warm := lower(coalesce(played_weather -> 'opening' ->> 'heat', '')) in ('warm', 'hot')
    or lower(coalesce(played_weather -> 'shift' ->> 'heat', '')) in ('warm', 'hot');
  select exists (
    select 1
    from jsonb_array_elements(played_result -> 'lines') as played(item)
    where coalesce((played.item ->> 'ab')::integer, 0) > coalesce((played.item ->> 'k')::integer, 0)
      or coalesce((played.item ->> 'h')::integer, 0) > 0
  ) into in_play;

  for line in
    select elem
    from jsonb_array_elements(played_result -> 'lines') as elem
  loop
    begin
      kid_id := nullif(line ->> 'player_id', '')::uuid;
      club_id := nullif(line ->> 'team_id', '')::uuid;
    exception
      when invalid_text_representation then
        continue;
    end;
    if kid_id is null then
      continue;
    end if;

    select players.hidden_stats
    into hidden
    from public.players as players
    where players.id = kid_id
      and players.season_id = played_season;
    if hidden is null then
      continue;
    end if;

    owner := null;
    if club_id is not null then
      select teams.coach_id
      into owner
      from public.teams as teams
      where teams.id = club_id
        and teams.season_id = played_season
        and teams.practice = false
        and teams.coach_id is not null;
    end if;

    if owner is not null then
      perform private.clipboard_reveal(
        owner,
        kid_id,
        played_id,
        'discovered',
        played_seed,
        private.clipboard_affected(line, innings, warm, in_play),
        hidden
      );
    end if;

    for coach in
      select teams.coach_id
      from public.teams as teams
      where teams.season_id = played_season
        and teams.practice = false
        and teams.coach_id is not null
        and teams.coach_id is distinct from owner
    loop
      if private.game_roll(coalesce(played_seed, 0), private.clipboard_draw(coach, kid_id, 'scout-roll')) < 0.5 then
        perform private.clipboard_reveal(
          coach,
          kid_id,
          played_id,
          'scouted',
          played_seed,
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
