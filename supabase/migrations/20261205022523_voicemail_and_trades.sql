-- A coach leaves a typed voicemail for another coach in the same season.
-- A trade is one of those tapes. It expires on the turn clock.
-- The swap waits until both kids are off a locked card.
-- Bottlecaps on the offer are held until the trade is done, refused, or pulled back.

alter table public.turn_clocks drop constraint turn_clocks_kind;
alter table public.turn_clocks add constraint turn_clocks_kind
  check (kind in ('draft', 'bid', 'tryout', 'lock', 'trade'));

comment on column public.turn_clocks.subject_id is
  'Draft uses the season. A bid uses the bid. A tryout uses the kid. A lock uses the game. A trade uses the trade.';

create table public.trades (
  id uuid primary key default gen_random_uuid(),
  season_id uuid not null references public.seasons (id) on delete cascade,
  from_team_id uuid not null references public.teams (id) on delete cascade,
  to_team_id uuid not null references public.teams (id) on delete cascade,
  from_player_id uuid not null references public.players (id) on delete cascade,
  to_player_id uuid not null references public.players (id) on delete cascade,
  from_coach uuid not null references public.profiles (id),
  to_coach uuid not null references public.profiles (id),
  bottlecaps integer not null default 0,
  pay_side text not null default 'none',
  status text not null default 'open',
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  answered_at timestamptz,
  constraint trades_teams check (from_team_id <> to_team_id),
  constraint trades_kids check (from_player_id <> to_player_id),
  constraint trades_coaches check (from_coach <> to_coach),
  constraint trades_caps check (bottlecaps >= 0 and bottlecaps <= 1000000),
  constraint trades_pay check (pay_side in ('none', 'from', 'to')),
  constraint trades_money check (
    (pay_side = 'none' and bottlecaps = 0)
    or (pay_side in ('from', 'to') and bottlecaps > 0)
  ),
  constraint trades_status check (status in ('open', 'accepted', 'done', 'declined', 'expired', 'cancelled'))
);

comment on table public.trades is
  'One kid for another kid. pay_side from means the sender included bottlecaps. pay_side to means the sender asked for bottlecaps. Accepted trades wait out a lock, then swap.';

comment on column public.trades.expires_at is
  'The real instant the offer is refused if the other coach has not answered. The timer that produced it counts only inside the season window.';

create index trades_season_idx on public.trades (season_id, status);
create index trades_from_player_idx on public.trades (from_player_id);
create index trades_to_player_idx on public.trades (to_player_id);

alter table public.trades enable row level security;

create policy trades_select on public.trades
  for select to authenticated
  using (
    (from_coach = (select auth.uid()) or to_coach = (select auth.uid()))
    and exists (
      select 1
      from public.teams
      where teams.season_id = trades.season_id
        and teams.coach_id = (select auth.uid())
    )
  );

revoke all on table public.trades from public, anon;
grant select on table public.trades to authenticated;

create unique index trades_from_open_idx on public.trades (from_player_id) where status in ('open', 'accepted');
create unique index trades_to_open_idx on public.trades (to_player_id) where status in ('open', 'accepted');

create table public.voicemails (
  id uuid primary key default gen_random_uuid(),
  season_id uuid not null references public.seasons (id) on delete cascade,
  from_coach uuid not null references public.profiles (id),
  to_coach uuid not null references public.profiles (id),
  body text not null,
  created_at timestamptz not null default now(),
  heard_at timestamptz,
  trade_id uuid references public.trades (id) on delete set null,
  constraint voicemails_body check (char_length(btrim(body)) between 1 and 240),
  constraint voicemails_not_self check (from_coach <> to_coach)
);

comment on table public.voicemails is
  'A typed message on another coach''s machine. Each season has its own tapes. A trade offer is one of these tapes.';

create index voicemails_inbox_idx on public.voicemails (season_id, to_coach) where heard_at is null;
create index voicemails_pair_idx on public.voicemails (season_id, from_coach, to_coach, created_at);

alter table public.voicemails enable row level security;

create policy voicemails_select on public.voicemails
  for select to authenticated
  using (
    (from_coach = (select auth.uid()) or to_coach = (select auth.uid()))
    and exists (
      select 1
      from public.teams
      where teams.season_id = voicemails.season_id
        and teams.coach_id = (select auth.uid())
    )
  );

revoke all on table public.voicemails from public, anon;
grant select on table public.voicemails to authenticated;

alter publication supabase_realtime add table public.voicemails;
alter publication supabase_realtime add table public.trades;

create function private.kid_is_locked(target_player uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $func$
  select exists (
    select 1
    from public.lineup_locks as locks
    join public.games as games on games.id = locks.game_id
    cross join lateral jsonb_array_elements(coalesce(locks.card -> 'slots', '[]'::jsonb)) as slot(elem)
    where games.status is distinct from 'final'
      and nullif(slot.elem ->> 'player_id', '')::uuid = target_player
  );
$func$;

comment on function private.kid_is_locked(uuid) is
  'True when that kid is on a card for a game that is not final.';

revoke all on function private.kid_is_locked(uuid) from public, anon, authenticated, service_role;

create function private.drop_tape(
  target_season uuid,
  sender uuid,
  recipient uuid,
  words text,
  target_trade uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $func$
declare
  cleaned text := upper(btrim(coalesce(words, '')));
begin
  if sender is null or recipient is null or sender = recipient or cleaned = '' then
    return;
  end if;
  if char_length(cleaned) > 240 then
    cleaned := left(cleaned, 240);
  end if;
  insert into public.voicemails (season_id, from_coach, to_coach, body, trade_id)
  values (target_season, sender, recipient, cleaned, target_trade);
end;
$func$;

revoke all on function private.drop_tape(uuid, uuid, uuid, text, uuid) from public, anon, authenticated, service_role;

create function private.refund_trade(trade public.trades)
returns void
language plpgsql
security definer
set search_path = ''
as $func$
begin
  if trade.bottlecaps is null or trade.bottlecaps <= 0 then
    return;
  end if;
  if trade.pay_side = 'from' then
    update public.teams
    set bottlecaps = bottlecaps + trade.bottlecaps
    where id = trade.from_team_id;
  elsif trade.pay_side = 'to' and trade.status = 'accepted' then
    update public.teams
    set bottlecaps = bottlecaps + trade.bottlecaps
    where id = trade.to_team_id;
  end if;
end;
$func$;

comment on function private.refund_trade(public.trades) is
  'Returns bottlecaps still held on an offer. An ask is held only after it is accepted.';

revoke all on function private.refund_trade(public.trades) from public, anon, authenticated, service_role;

create function private.clear_trade_clock(target_trade uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $func$
begin
  delete from public.turn_clocks
  where kind = 'trade'
    and subject_id = target_trade;
end;
$func$;

revoke all on function private.clear_trade_clock(uuid) from public, anon, authenticated, service_role;

create function private.expire_trade(target_trade uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $func$
declare
  trade public.trades;
begin
  select * into trade
  from public.trades
  where id = target_trade
  for update;

  if trade.id is null or trade.status is distinct from 'open' then
    perform private.clear_trade_clock(target_trade);
    return;
  end if;

  perform private.refund_trade(trade);
  update public.trades
  set status = 'expired',
      answered_at = now()
  where id = trade.id;
  perform private.clear_trade_clock(trade.id);
  perform private.drop_tape(
    trade.season_id,
    trade.to_coach,
    trade.from_coach,
    'THE TAPE RAN OUT ON THE TRADE.',
    trade.id
  );
end;
$func$;

comment on function private.expire_trade(uuid) is
  'Refuses an unanswered trade, returns any bottlecaps the sender parked, and leaves that on the sender''s machine.';

revoke all on function private.expire_trade(uuid) from public, anon, authenticated, service_role;

create function private.finish_trade(target_trade uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $func$
declare
  trade public.trades;
  from_kid uuid;
  to_kid uuid;
  from_team uuid;
  to_team uuid;
begin
  select * into trade
  from public.trades
  where id = target_trade
  for update;

  if trade.id is null or trade.status is distinct from 'accepted' then
    return;
  end if;

  if trade.from_player_id < trade.to_player_id then
    from_kid := trade.from_player_id;
    to_kid := trade.to_player_id;
  else
    from_kid := trade.to_player_id;
    to_kid := trade.from_player_id;
  end if;

  perform 1 from public.players where id = from_kid for update;
  perform 1 from public.players where id = to_kid for update;

  if not exists (
    select 1 from public.players
    where id = trade.from_player_id and team_id = trade.from_team_id
  ) or not exists (
    select 1 from public.players
    where id = trade.to_player_id and team_id = trade.to_team_id
  ) then
    perform private.refund_trade(trade);
    update public.trades
    set status = 'cancelled',
        answered_at = coalesce(answered_at, now())
    where id = trade.id;
    perform private.drop_tape(trade.season_id, trade.from_coach, trade.to_coach, 'THE TRADE FELL THROUGH.', trade.id);
    perform private.drop_tape(trade.season_id, trade.to_coach, trade.from_coach, 'THE TRADE FELL THROUGH.', trade.id);
    return;
  end if;

  if private.kid_is_locked(trade.from_player_id) or private.kid_is_locked(trade.to_player_id) then
    return;
  end if;

  if trade.from_team_id < trade.to_team_id then
    from_team := trade.from_team_id;
    to_team := trade.to_team_id;
  else
    from_team := trade.to_team_id;
    to_team := trade.from_team_id;
  end if;
  perform 1 from public.teams where id = from_team for update;
  perform 1 from public.teams where id = to_team for update;

  if trade.pay_side = 'from' and trade.bottlecaps > 0 then
    update public.teams
    set bottlecaps = bottlecaps + trade.bottlecaps
    where id = trade.to_team_id;
  elsif trade.pay_side = 'to' and trade.bottlecaps > 0 then
    update public.teams
    set bottlecaps = bottlecaps + trade.bottlecaps
    where id = trade.from_team_id;
  end if;

  update public.players
  set team_id = trade.to_team_id
  where id = trade.from_player_id
    and team_id = trade.from_team_id;
  update public.players
  set team_id = trade.from_team_id
  where id = trade.to_player_id
    and team_id = trade.to_team_id;

  delete from public.lineups
  where player_id in (trade.from_player_id, trade.to_player_id);

  update public.trades
  set status = 'done'
  where id = trade.id;

  perform private.drop_tape(trade.season_id, trade.from_coach, trade.to_coach, 'THE TRADE WENT THROUGH.', trade.id);
  perform private.drop_tape(trade.season_id, trade.to_coach, trade.from_coach, 'THE TRADE WENT THROUGH.', trade.id);
end;
$func$;

comment on function private.finish_trade(uuid) is
  'Swaps the two kids once both are off a locked card, pays the parked bottlecaps, and takes both kids off their old nines.';

revoke all on function private.finish_trade(uuid) from public, anon, authenticated, service_role;

create function private.resolve_ready_trades()
returns void
language plpgsql
security definer
set search_path = ''
as $func$
declare
  target uuid;
begin
  for target in
    select id
    from public.trades
    where status = 'accepted'
    order by created_at, id
  loop
    perform private.finish_trade(target);
  end loop;
end;
$func$;

revoke all on function private.resolve_ready_trades() from public, anon, authenticated, service_role;

create function private.coach_in_season(target_season uuid, target_coach uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $func$
  select exists (
    select 1
    from public.teams
    where season_id = target_season
      and coach_id = target_coach
      and not practice
  );
$func$;

revoke all on function private.coach_in_season(uuid, uuid) from public, anon, authenticated, service_role;

create function private.leave_voicemail(target_season uuid, recipient uuid, words text)
returns void
language plpgsql
security definer
set search_path = ''
as $func$
declare
  uid uuid := (select auth.uid());
  cleaned text := upper(btrim(coalesce(words, '')));
begin
  if uid is null or not exists (select 1 from public.profiles where id = uid) then
    raise exception 'SIGN IN FIRST';
  end if;
  if not private.coach_in_season(target_season, uid) then
    raise exception 'YOU ARE NOT IN THIS SEASON';
  end if;
  if recipient is null or recipient = uid or not private.coach_in_season(target_season, recipient) then
    raise exception 'THAT COACH IS NOT HERE';
  end if;
  if cleaned = '' then
    raise exception 'SAY SOMETHING';
  end if;
  if char_length(cleaned) > 240 then
    raise exception 'THE TAPE HOLDS 240 CHARACTERS';
  end if;
  perform private.drop_tape(target_season, uid, recipient, cleaned, null);
end;
$func$;

comment on function private.leave_voicemail(uuid, uuid, text) is
  'Leaves a typed voicemail for another coach in this season. The tape stores it in capitals and holds 240 characters.';

revoke all on function private.leave_voicemail(uuid, uuid, text) from public, anon, authenticated, service_role;

create function public.leave_voicemail(season_id uuid, to_coach uuid, body text)
returns void
language sql
security definer
set search_path = ''
as $func$
  select private.leave_voicemail(season_id, to_coach, body);
$func$;

comment on function public.leave_voicemail(uuid, uuid, text) is
  'The signed-in coach leaves a voicemail for another coach in that season.';

revoke all on function public.leave_voicemail(uuid, uuid, text) from public, anon;
grant execute on function public.leave_voicemail(uuid, uuid, text) to authenticated;

create function private.hear_voicemails(target_season uuid, other_coach uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $func$
declare
  uid uuid := (select auth.uid());
begin
  if uid is null or not exists (select 1 from public.profiles where id = uid) then
    raise exception 'SIGN IN FIRST';
  end if;
  if not private.coach_in_season(target_season, uid) then
    raise exception 'YOU ARE NOT IN THIS SEASON';
  end if;
  update public.voicemails
  set heard_at = now()
  where season_id = target_season
    and to_coach = uid
    and from_coach = other_coach
    and heard_at is null;
end;
$func$;

revoke all on function private.hear_voicemails(uuid, uuid) from public, anon, authenticated, service_role;

create function public.hear_voicemails(season_id uuid, other_coach uuid)
returns void
language sql
security definer
set search_path = ''
as $func$
  select private.hear_voicemails(season_id, other_coach);
$func$;

comment on function public.hear_voicemails(uuid, uuid) is
  'Marks the tapes that coach left for the signed-in coach as heard.';

revoke all on function public.hear_voicemails(uuid, uuid) from public, anon;
grant execute on function public.hear_voicemails(uuid, uuid) to authenticated;

create function private.kid_busy(target_player uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $func$
  select exists (
    select 1
    from public.trades
    where status in ('open', 'accepted')
      and (from_player_id = target_player or to_player_id = target_player)
  );
$func$;

revoke all on function private.kid_busy(uuid) from public, anon, authenticated, service_role;

create function private.offer_trade(
  my_player uuid,
  their_player uuid,
  caps integer,
  side text
)
returns void
language plpgsql
security definer
set search_path = ''
as $func$
declare
  uid uuid := (select auth.uid());
  first_id uuid;
  second_id uuid;
  first_row public.players;
  second_row public.players;
  mine public.players;
  theirs public.players;
  my_team public.teams;
  their_team public.teams;
  open_season public.seasons;
  pay text;
  amount integer;
  due timestamptz;
  trade_id uuid;
  mine_name text;
  their_name text;
  words text;
begin
  if uid is null or not exists (select 1 from public.profiles where id = uid) then
    raise exception 'SIGN IN FIRST';
  end if;
  if my_player is null or their_player is null or my_player = their_player then
    raise exception 'PICK A KID';
  end if;
  amount := coalesce(caps, 0);
  if amount < 0 or amount > 1000000 then
    raise exception 'THAT BID IS TOO HIGH';
  end if;
  pay := case
    when amount = 0 then 'none'
    when side in ('from', 'to') then side
    else ''
  end;
  if amount > 0 and pay not in ('from', 'to') then
    raise exception 'PICK WHO SENDS THE BOTTLECAPS';
  end if;

  if my_player < their_player then
    first_id := my_player;
    second_id := their_player;
  else
    first_id := their_player;
    second_id := my_player;
  end if;
  select * into first_row from public.players where id = first_id for update;
  select * into second_row from public.players where id = second_id for update;
  if first_id = my_player then
    mine := first_row;
    theirs := second_row;
  else
    mine := second_row;
    theirs := first_row;
  end if;

  if mine.id is null or theirs.id is null then
    raise exception 'THAT KID IS NOT HERE';
  end if;
  if mine.team_id is null or mine.team_id is distinct from (
    select id from public.teams where id = mine.team_id and coach_id = uid and not practice
  ) then
    raise exception 'THAT KID IS NOT ON YOUR TEAM';
  end if;
  if theirs.team_id is null or theirs.season_id is distinct from mine.season_id then
    raise exception 'THAT KID IS NOT HERE';
  end if;

  if mine.team_id < theirs.team_id then
    select * into my_team from public.teams where id = mine.team_id for update;
    select * into their_team from public.teams where id = theirs.team_id for update;
  else
    select * into their_team from public.teams where id = theirs.team_id for update;
    select * into my_team from public.teams where id = mine.team_id for update;
  end if;
  if my_team.id is null or their_team.id is null or their_team.practice or my_team.practice then
    raise exception 'THAT KID IS NOT HERE';
  end if;
  if their_team.coach_id is null or their_team.coach_id = uid then
    raise exception 'THAT COACH IS NOT HERE';
  end if;
  if my_team.id = their_team.id then
    raise exception 'THAT KID IS ALREADY ON YOUR TEAM';
  end if;

  select * into open_season from public.seasons where id = mine.season_id;
  if open_season.status is distinct from 'active' then
    raise exception 'THE SEASON IS NOT PLAYING';
  end if;
  if open_season.turn_hours is null or open_season.turn_hours < 1 then
    raise exception 'THE TURN IS NOT SET';
  end if;
  if private.kid_busy(mine.id) or private.kid_busy(theirs.id) then
    raise exception 'THAT KID IS IN A TRADE';
  end if;

  if pay = 'from' then
    update public.teams
    set bottlecaps = bottlecaps - amount
    where id = my_team.id
      and bottlecaps >= amount;
    if not found then
      raise exception 'CANNOT PAY THE BOTTLECAPS';
    end if;
  end if;

  due := private.turn_due(
    now(),
    open_season.interaction_any_time,
    open_season.window_start_minute,
    open_season.window_end_minute,
    open_season.interaction_timezone,
    open_season.turn_hours
  );

  insert into public.trades (
    season_id, from_team_id, to_team_id, from_player_id, to_player_id,
    from_coach, to_coach, bottlecaps, pay_side, status, expires_at
  ) values (
    open_season.id, my_team.id, their_team.id, mine.id, theirs.id,
    uid, their_team.coach_id, amount, pay, 'open', due
  )
  returning id into trade_id;

  perform private.keep_turn_clock(
    open_season.id, 'trade', trade_id, their_team.id, 'answer', due
  );

  mine_name := coalesce(nullif(upper(btrim(concat_ws(' ', mine.given_name, mine.family_name))), ''), 'KID');
  their_name := coalesce(nullif(upper(btrim(concat_ws(' ', theirs.given_name, theirs.family_name))), ''), 'KID');
  words := 'TRADE OFFER. I WILL SEND ' || mine_name || ' FOR ' || their_name || '.';
  if pay = 'from' then
    words := words || ' I AM SENDING ' || amount::text || ' BC WITH THEM.';
  elsif pay = 'to' then
    words := words || ' SEND ' || amount::text || ' BC WITH YOURS.';
  end if;
  perform private.drop_tape(open_season.id, uid, their_team.coach_id, words, trade_id);
end;
$func$;

comment on function private.offer_trade(uuid, uuid, integer, text) is
  'Offers one of this coach''s kids for another coach''s kid. The roster can already be nine. Bottlecaps can go with the offer or be asked for. A locked kid can be offered. The other coach has one turn to answer.';

revoke all on function private.offer_trade(uuid, uuid, integer, text) from public, anon, authenticated, service_role;

create function public.offer_trade(my_player uuid, their_player uuid, bottlecaps integer, pay_side text)
returns void
language sql
security definer
set search_path = ''
as $func$
  select private.offer_trade(my_player, their_player, bottlecaps, pay_side);
$func$;

comment on function public.offer_trade(uuid, uuid, integer, text) is
  'The signed-in coach offers a trade. pay_side is from when they send bottlecaps, to when they ask for them, and none when the amount is 0.';

revoke all on function public.offer_trade(uuid, uuid, integer, text) from public, anon;
grant execute on function public.offer_trade(uuid, uuid, integer, text) to authenticated;

create function private.answer_trade(target_trade uuid, take boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $func$
declare
  uid uuid := (select auth.uid());
  trade public.trades;
begin
  if uid is null or not exists (select 1 from public.profiles where id = uid) then
    raise exception 'SIGN IN FIRST';
  end if;

  select * into trade
  from public.trades
  where id = target_trade
  for update;

  if trade.id is null or trade.status is distinct from 'open' then
    raise exception 'THAT TRADE IS NOT OPEN';
  end if;
  if trade.to_coach is distinct from uid then
    raise exception 'THAT TRADE IS NOT YOURS TO ANSWER';
  end if;
  if trade.expires_at <= now() then
    perform private.expire_trade(trade.id);
    return;
  end if;

  if not coalesce(take, false) then
    perform private.refund_trade(trade);
    update public.trades
    set status = 'declined',
        answered_at = now()
    where id = trade.id;
    perform private.clear_trade_clock(trade.id);
    perform private.drop_tape(trade.season_id, trade.to_coach, trade.from_coach, 'I WILL PASS ON THAT TRADE.', trade.id);
    return;
  end if;

  if trade.pay_side = 'to' and trade.bottlecaps > 0 then
    update public.teams
    set bottlecaps = bottlecaps - trade.bottlecaps
    where id = trade.to_team_id
      and coach_id = uid
      and bottlecaps >= trade.bottlecaps;
    if not found then
      raise exception 'CANNOT PAY THE BOTTLECAPS';
    end if;
  end if;

  update public.trades
  set status = 'accepted',
      answered_at = now()
  where id = trade.id;
  perform private.clear_trade_clock(trade.id);

  if private.kid_is_locked(trade.from_player_id) or private.kid_is_locked(trade.to_player_id) then
    perform private.drop_tape(
      trade.season_id,
      trade.to_coach,
      trade.from_coach,
      'I WILL TAKE THAT TRADE. IT WAITS UNTIL BOTH KIDS ARE OFF A CARD.',
      trade.id
    );
    return;
  end if;

  perform private.drop_tape(trade.season_id, trade.to_coach, trade.from_coach, 'I WILL TAKE THAT TRADE.', trade.id);
  perform private.finish_trade(trade.id);
end;
$func$;

comment on function private.answer_trade(uuid, boolean) is
  'The other coach takes the trade or passes. A take can land while either kid is locked. The kids switch after both locks lift.';

revoke all on function private.answer_trade(uuid, boolean) from public, anon, authenticated, service_role;

create function public.answer_trade(trade_id uuid, take boolean)
returns void
language sql
security definer
set search_path = ''
as $func$
  select private.answer_trade(trade_id, take);
$func$;

comment on function public.answer_trade(uuid, boolean) is
  'The coach who was offered the trade takes it or passes.';

revoke all on function public.answer_trade(uuid, boolean) from public, anon;
grant execute on function public.answer_trade(uuid, boolean) to authenticated;

create function private.cancel_trade(target_trade uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $func$
declare
  uid uuid := (select auth.uid());
  trade public.trades;
begin
  if uid is null or not exists (select 1 from public.profiles where id = uid) then
    raise exception 'SIGN IN FIRST';
  end if;
  select * into trade
  from public.trades
  where id = target_trade
  for update;
  if trade.id is null or trade.status is distinct from 'open' then
    raise exception 'THAT TRADE IS NOT OPEN';
  end if;
  if trade.from_coach is distinct from uid then
    raise exception 'THAT TRADE IS NOT YOURS';
  end if;
  if trade.expires_at <= now() then
    perform private.expire_trade(trade.id);
    return;
  end if;
  perform private.refund_trade(trade);
  update public.trades
  set status = 'cancelled',
      answered_at = now()
  where id = trade.id;
  perform private.clear_trade_clock(trade.id);
  perform private.drop_tape(trade.season_id, trade.from_coach, trade.to_coach, 'I PULLED THAT TRADE BACK.', trade.id);
end;
$func$;

revoke all on function private.cancel_trade(uuid) from public, anon, authenticated, service_role;

create function public.cancel_trade(trade_id uuid)
returns void
language sql
security definer
set search_path = ''
as $func$
  select private.cancel_trade(trade_id);
$func$;

comment on function public.cancel_trade(uuid) is
  'The coach who left the trade pulls it back before it is answered. Parked bottlecaps come back.';

revoke all on function public.cancel_trade(uuid) from public, anon;
grant execute on function public.cancel_trade(uuid) to authenticated;

create function public.settle_open_trades()
returns void
language plpgsql
security definer
set search_path = ''
as $func$
declare
  uid uuid := (select auth.uid());
begin
  if uid is null or not exists (select 1 from public.profiles where id = uid) then
    raise exception 'SIGN IN FIRST';
  end if;
  perform private.resolve_ready_trades();
end;
$func$;

comment on function public.settle_open_trades() is
  'Finishes accepted trades whose kids are both off a locked card.';

revoke all on function public.settle_open_trades() from public, anon;
grant execute on function public.settle_open_trades() to authenticated;

create or replace function private.take_turn(clock public.turn_clocks)
returns void
language plpgsql
security definer
set search_path = ''
as $func$
declare
  coach uuid;
  kid uuid;
  prior_sub text;
  prior_claims text;
begin
  select teams.coach_id into coach
  from public.teams
  where teams.id = clock.team_id;

  if coach is null then
    raise exception 'THAT TEAM IS NOT HERE';
  end if;

  prior_sub := current_setting('request.jwt.claim.sub', true);
  prior_claims := current_setting('request.jwt.claims', true);
  perform set_config('request.jwt.claim.sub', coach::text, true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', coach)::text, true);

  begin
    if clock.kind = 'draft' then
      select players.id into kid
      from public.players
      where players.season_id = clock.season_id
        and players.team_id is null
        and players.offer is null
      order by random()
      limit 1;
      if kid is null then
        raise exception 'NO KIDS LEFT';
      end if;
      perform private.draft_pick(clock.season_id, kid);
    elsif clock.kind = 'bid' then
      select bids.player_id into kid
      from public.recruit_bids as bids
      where bids.id = clock.subject_id;
      if kid is null then
        raise exception 'THAT BID IS NOT OPEN';
      end if;
      perform private.pass_recruit(kid);
    elsif clock.kind = 'tryout' then
      perform private.pass_recruit(clock.subject_id);
    elsif clock.kind = 'lock' then
      perform private.lock_lineup(clock.subject_id);
    elsif clock.kind = 'trade' then
      perform private.expire_trade(clock.subject_id);
    else
      raise exception 'THAT TURN IS NOT HERE';
    end if;
    perform set_config('request.jwt.claim.sub', coalesce(prior_sub, ''), true);
    perform set_config('request.jwt.claims', coalesce(prior_claims, ''), true);
  exception
    when others then
      perform set_config('request.jwt.claim.sub', coalesce(prior_sub, ''), true);
      perform set_config('request.jwt.claims', coalesce(prior_claims, ''), true);
      raise;
  end;
end;
$func$;

comment on function private.take_turn(public.turn_clocks) is
  'Takes a blocking turn for the club on the clock. A draft pick is random, a bid or tryout is a pass, a ready card locks, and a trade expires.';

revoke all on function private.take_turn(public.turn_clocks) from public, anon, authenticated, service_role;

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

  if exists (
    select 1
    from public.lineup_locks as locks
    join public.games as games on games.id = locks.game_id
    cross join lateral jsonb_array_elements(coalesce(locks.card -> 'slots', '[]'::jsonb)) as slot(elem)
    where locks.team_id = kid.team_id
      and games.status is distinct from 'final'
      and nullif(slot.elem ->> 'player_id', '')::uuid = kid.id
  ) then
    raise exception 'THAT KID IS LOCKED INTO A GAME';
  end if;

  if exists (
    select 1
    from public.trades
    where status in ('open', 'accepted')
      and (from_player_id = kid.id or to_player_id = kid.id)
  ) then
    raise exception 'THAT KID IS IN A TRADE';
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
        bottlecap_cost = cap_cost,
        board_passes = 0
    where id = target_player
      and team_id = kid.team_id;
  else
    update public.players
    set team_id = null,
        tryout_status = null,
        offer = null,
        reputation_cost = null,
        bottlecap_cost = null,
        board_passes = 0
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
  'The kid''s coach clears team_id and drops that kid from the lineup. A kid on a card that is not final raises THAT KID IS LOCKED INTO A GAME. A kid in an open or accepted trade raises THAT KID IS IN A TRADE. A roster of nine or fewer raises THE TEAM NEEDS NINE KIDS. Once the season is active or completed, the kid goes to the recruiting board as a priced recruit and the pass cycles start over. A stored price is kept. Otherwise the price comes from the season rules and the kid''s stats. During the draft, the kid returns to the pool.';

create or replace function private.process_due_games()
returns void
language plpgsql
security definer
set search_path = ''
as $func$
declare
  gid uuid;
begin
  perform private.settle_due_turns();
  for gid in
    select games.id
    from public.games as games
    where games.status = 'scheduled'
      and games.is_practice = false
      and games.starts_at <= now()
    order by games.starts_at, games.id
  loop
    begin
      perform private.settle_due_game(gid);
    exception
      when others then
        raise warning 'OFFICIAL GAME % SKIPPED: %', gid, sqlerrm;
    end;
  end loop;
  perform private.recruit_for_played_days();
  perform private.recruit_quiet_days();
  perform private.close_due_bids();
  perform private.resolve_ready_trades();
end;
$func$;

comment on function private.process_due_games() is
  'Takes due turns, plays due official games, adds that day''s recruits, rolls a quiet day, settles recruits whose coaches have chosen, and finishes trades whose kids are off a card.';

revoke all on function private.process_due_games() from public, anon, authenticated, service_role;
