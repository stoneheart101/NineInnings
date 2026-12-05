-- A coach can mark another coach's kid for a trade.
-- The mark is that coach's alone. The policy does not read teams.practice.

create table public.trade_marks (
  coach_id uuid not null references public.profiles (id) on delete cascade,
  player_id uuid not null references public.players (id) on delete cascade,
  constraint trade_marks_pk primary key (coach_id, player_id)
);

comment on table public.trade_marks is
  'Kids one coach has marked to offer in a trade. Only another coach''s kid can be marked. Nothing here is shared.';

create index trade_marks_player_idx on public.trade_marks (player_id);

alter table public.trade_marks enable row level security;

create policy trade_marks_select on public.trade_marks
  for select to authenticated
  using (coach_id = (select auth.uid()));

create policy trade_marks_insert on public.trade_marks
  for insert to authenticated
  with check (
    coach_id = (select auth.uid())
    and exists (
      select 1
      from public.players as kid
      join public.teams as club on club.id = kid.team_id
      where kid.id = player_id
        and club.coach_id <> (select auth.uid())
    )
  );

create policy trade_marks_delete on public.trade_marks
  for delete to authenticated
  using (coach_id = (select auth.uid()));

revoke all on table public.trade_marks from public, anon;
grant select, insert, delete on table public.trade_marks to authenticated;
