-- A finished game can name both nines: the field spot, the batting spot, and the kid.
-- The lock card stays unread. Hidden stats stay off. A game that is not final returns nothing.

update public.clubhouse_items as item
set blurb = next.blurb
from (
  values
    ('extra_baseballs', 'A SPARE BALL CUTS DOWN ON FIELDING ERRORS.'),
    ('metal_bat', 'ONE KID GETS A LITTLE MORE POP.')
) as next(id, blurb)
where item.id = next.id;

create function private.game_lineups(target_game uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $func$
declare
  uid uuid := (select auth.uid());
  game public.games;
begin
  if uid is null or target_game is null then
    return '[]'::jsonb;
  end if;

  select *
  into game
  from public.games
  where games.id = target_game;

  if not found or game.status is distinct from 'final' then
    return '[]'::jsonb;
  end if;

  if not (
    exists (
      select 1
      from public.teams
      where teams.season_id = game.season_id
        and teams.coach_id = uid
        and not teams.practice
    )
    or exists (
      select 1
      from public.seasons
      where seasons.id = game.season_id
        and seasons.commissioner_id = uid
    )
  ) then
    return '[]'::jsonb;
  end if;

  return coalesce((
    select jsonb_agg(side.card order by side.ord, side.team_id)
    from (
      select
        locks.team_id,
        case when locks.team_id = game.away_team_id then 0 else 1 end as ord,
        jsonb_build_object(
          'team_id', locks.team_id,
          'slots', (
            select jsonb_agg(seat.slot_row order by seat.slot_no)
            from (
              select
                n.slot_no,
                case
                  when found.elem is null or nullif(found.elem ->> 'player_id', '') is null then
                    jsonb_build_object('slot', n.slot_no)
                  when (found.elem ->> 'batting_order') ~ '^[1-9]$' then
                    jsonb_strip_nulls(jsonb_build_object(
                      'slot', n.slot_no,
                      'batting_order', (found.elem ->> 'batting_order')::integer,
                      'player_id', found.elem ->> 'player_id',
                      'given_name', found.elem ->> 'given_name',
                      'family_name', found.elem ->> 'family_name',
                      'nickname', nullif(found.elem ->> 'nickname', '')
                    ))
                  else
                    jsonb_strip_nulls(jsonb_build_object(
                      'slot', n.slot_no,
                      'player_id', found.elem ->> 'player_id',
                      'given_name', found.elem ->> 'given_name',
                      'family_name', found.elem ->> 'family_name',
                      'nickname', nullif(found.elem ->> 'nickname', '')
                    ))
                end as slot_row
              from generate_series(1, 9) as n(slot_no)
              left join lateral (
                select listed.elem
                from jsonb_array_elements(coalesce(locks.card -> 'slots', '[]'::jsonb)) as listed(elem)
                where (listed.elem ->> 'slot')::integer = n.slot_no
                limit 1
              ) as found on true
            ) as seat
          )
        ) as card
      from public.lineup_locks as locks
      where locks.game_id = game.id
        and locks.team_id in (game.away_team_id, game.home_team_id)
    ) as side
  ), '[]'::jsonb);
end;
$func$;

comment on function private.game_lineups(uuid) is
  'Both nines from a final game this coach can see. Field spot, batting spot, and the kid name. Hidden stats stay off. Any other game returns nothing.';

revoke all on function private.game_lineups(uuid) from public, anon, authenticated, service_role;
grant execute on function private.game_lineups(uuid) to authenticated;

create function public.game_lineups(game_id uuid)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $func$
  select private.game_lineups(game_id);
$func$;

comment on function public.game_lineups(uuid) is
  'Signed-in coach reads both nines from a final game in a season they can see.';

revoke all on function public.game_lineups(uuid) from public, anon;
grant execute on function public.game_lineups(uuid) to authenticated;
