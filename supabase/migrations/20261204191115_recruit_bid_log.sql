-- A bid log keeps each raise. The standing bid only stores the current high bid.
-- Coaches can read the log the same way they read recruit_bids.
-- The policy does not read teams.practice. That column is not granted.

create table public.recruit_bid_log (
  id uuid primary key default gen_random_uuid(),
  bid_id uuid not null references public.recruit_bids (id) on delete cascade,
  season_id uuid not null references public.seasons (id) on delete cascade,
  team_id uuid not null references public.teams (id),
  bottlecaps integer not null,
  created_at timestamptz not null default now(),
  constraint recruit_bid_log_bottlecaps check (bottlecaps >= 0)
);

comment on table public.recruit_bid_log is
  'Each opening bid and each later raise. The standing row on recruit_bids stays the current high bid.';

create index recruit_bid_log_season_idx on public.recruit_bid_log (season_id, created_at);
create index recruit_bid_log_bid_idx on public.recruit_bid_log (bid_id, created_at);
create index recruit_bid_log_team_idx on public.recruit_bid_log (team_id);

alter table public.recruit_bid_log enable row level security;

revoke all on table public.recruit_bid_log from public, anon, authenticated, service_role;

grant select (
  id,
  bid_id,
  season_id,
  team_id,
  bottlecaps,
  created_at
) on table public.recruit_bid_log to authenticated;

create policy recruit_bid_log_select
  on public.recruit_bid_log
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.teams
      where teams.season_id = recruit_bid_log.season_id
        and teams.coach_id = (select auth.uid())
    )
    or exists (
      select 1
      from public.seasons
      where seasons.id = recruit_bid_log.season_id
        and seasons.commissioner_id = (select auth.uid())
    )
  );

create or replace function private.log_recruit_bid()
returns trigger
language plpgsql
security definer
set search_path = ''
as $func$
begin
  if tg_op = 'INSERT'
    or new.bottlecap_bid is distinct from old.bottlecap_bid
    or new.high_team_id is distinct from old.high_team_id
  then
    insert into public.recruit_bid_log (bid_id, season_id, team_id, bottlecaps)
    values (new.id, new.season_id, new.high_team_id, new.bottlecap_bid);
  end if;
  return new;
end;
$func$;

comment on function private.log_recruit_bid() is
  'Writes the new high bid when a recruit bid opens or the leader or the amount changes.';

revoke all on function private.log_recruit_bid() from public, anon, authenticated, service_role;

create trigger recruit_bids_log
  after insert or update of bottlecap_bid, high_team_id
  on public.recruit_bids
  for each row
  execute function private.log_recruit_bid();

insert into public.recruit_bid_log (bid_id, season_id, team_id, bottlecaps, created_at)
select bids.id, bids.season_id, bids.high_team_id, bids.bottlecap_bid, bids.opened_at
from public.recruit_bids as bids;
