-- The site admin can delete any season. A commissioner still deletes only their own.
-- Coaches cannot read or set profiles.is_admin. The menu asks public.caller_is_admin().

create function public.caller_is_admin()
returns boolean
language sql
stable
security invoker
set search_path = ''
as $func$
  select private.caller_is_admin();
$func$;

comment on function public.caller_is_admin() is
  'True only when the signed-in coach has profiles.is_admin. Coaches cannot set that column.';

revoke all on function public.caller_is_admin() from public, anon, service_role;
grant execute on function public.caller_is_admin() to authenticated;

create or replace function private.delete_season(target_season uuid, season_name text)
returns void
language plpgsql
security definer
set search_path = ''
as $func$
declare
  uid uuid := (select auth.uid());
  open_season public.seasons;
  cleaned text;
begin
  if uid is null then
    raise exception 'SIGN IN FIRST';
  end if;

  select * into open_season
  from public.seasons
  where id = target_season
  for update;

  if open_season.id is null then
    raise exception 'THAT SEASON IS NOT HERE';
  end if;
  if open_season.commissioner_id is distinct from uid
     and not private.caller_is_admin() then
    raise exception 'THE COMMISSIONER DELETES THE SEASON';
  end if;

  cleaned := upper(regexp_replace(btrim(coalesce(season_name, '')), '\s+', ' ', 'g'));
  if cleaned <> open_season.name then
    raise exception 'TYPE THE SEASON NAME';
  end if;

  delete from public.games as games
  where games.season_id = target_season
    or games.home_team_id in (select teams.id from public.teams as teams where teams.season_id = target_season)
    or games.away_team_id in (select teams.id from public.teams as teams where teams.season_id = target_season);

  delete from public.recruit_bid_log as log
  where log.season_id = target_season
    or log.team_id in (select teams.id from public.teams as teams where teams.season_id = target_season);

  delete from public.recruit_offers as offers
  where offers.season_id = target_season
    or offers.team_id in (select teams.id from public.teams as teams where teams.season_id = target_season);

  delete from public.recruit_passes as passes
  where passes.season_id = target_season
    or passes.team_id in (select teams.id from public.teams as teams where teams.season_id = target_season);

  delete from public.recruit_bids as bids
  where bids.season_id = target_season
    or bids.high_team_id in (select teams.id from public.teams as teams where teams.season_id = target_season);

  delete from public.players as players
  where players.season_id = target_season
    or players.team_id in (select teams.id from public.teams as teams where teams.season_id = target_season);

  delete from public.teams as teams
  where teams.season_id = target_season;

  delete from public.seasons as seasons
  where seasons.id = target_season;
end;
$func$;

comment on function private.delete_season(uuid, text) is
  'The commissioner, or the site admin, deletes one season after the typed name matches. Teams, games, and kids go with it.';

comment on function public.delete_season(uuid, text) is
  'The signed-in commissioner deletes their season after typing its name. The site admin can delete any season the same way.';
