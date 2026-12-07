-- A forming season is joined from an invite. The commissioner names Google
-- accounts, shares one link, and only those accounts can name a team.

create table public.season_invites (
  season_id uuid primary key references public.seasons (id) on delete cascade,
  token text not null unique,
  created_at timestamptz not null default now(),
  constraint season_invites_token check (token ~ '^[0-9a-f]{64}$')
);

comment on table public.season_invites is
  'One share link for a season. The token is the secret. The commissioner reads it and sends it.';

create table public.season_invite_emails (
  season_id uuid not null references public.season_invites (season_id) on delete cascade,
  email text not null,
  created_at timestamptz not null default now(),
  primary key (season_id, email),
  constraint season_invite_emails_email check (
    email = lower(email)
    and email ~ '^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$'
  )
);

comment on table public.season_invite_emails is
  'Google accounts that may use this season''s invite. The address is stored in lowercase.';

create index season_invite_emails_email_idx on public.season_invite_emails (email);

create table public.season_invite_notices (
  user_id uuid not null references public.profiles (id) on delete cascade,
  season_id uuid not null references public.seasons (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, season_id)
);

comment on table public.season_invite_notices is
  'A coach who already has an account can see a bell for a forming season they were invited to.';

alter table public.season_invite_notices replica identity full;

alter table public.season_invites enable row level security;
alter table public.season_invite_emails enable row level security;
alter table public.season_invite_notices enable row level security;

revoke all on table public.season_invites from public, anon, authenticated, service_role;
revoke all on table public.season_invite_emails from public, anon, authenticated, service_role;
revoke all on table public.season_invite_notices from public, anon, authenticated, service_role;

grant select (season_id, token, created_at) on table public.season_invites to authenticated;
grant select (season_id, email, created_at) on table public.season_invite_emails to authenticated;
grant select (user_id, season_id, created_at) on table public.season_invite_notices to authenticated;

create policy season_invites_select
  on public.season_invites
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.seasons as open_season
      where open_season.id = season_invites.season_id
        and open_season.commissioner_id = (select auth.uid())
    )
  );

create policy season_invite_emails_select
  on public.season_invite_emails
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.seasons as open_season
      where open_season.id = season_invite_emails.season_id
        and open_season.commissioner_id = (select auth.uid())
    )
  );

create policy season_invite_notices_select
  on public.season_invite_notices
  for select
  to authenticated
  using (user_id = (select auth.uid()));

alter publication supabase_realtime add table public.season_invite_notices;
alter publication supabase_realtime add table public.season_invites;
alter publication supabase_realtime add table public.season_invite_emails;

create function private.caller_email()
returns text
language sql
stable
security definer
set search_path = ''
as $func$
  select lower(btrim(account.email))
  from auth.users as account
  where account.id = (select auth.uid());
$func$;

comment on function private.caller_email() is
  'The signed-in Google account, folded to lowercase. Coaches cannot read auth.users.';

revoke all on function private.caller_email() from public, anon, authenticated, service_role;

create function private.invite_still_open(target_season uuid, uid uuid, account_email text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $func$
  select coalesce(account_email, '') <> ''
    and exists (
      select 1
      from public.season_invite_emails as invited
      join public.seasons as open_season on open_season.id = invited.season_id
      where invited.season_id = target_season
        and invited.email = account_email
        and open_season.status = 'forming'
        and not exists (
          select 1
          from public.teams as club
          where club.season_id = target_season
            and club.coach_id = uid
        )
    );
$func$;

revoke all on function private.invite_still_open(uuid, uuid, text) from public, anon, authenticated, service_role;

create function private.fresh_invite_token()
returns text
language sql
volatile
security definer
set search_path = ''
as $func$
  select replace(pg_catalog.gen_random_uuid()::text, '-', '')
    || replace(pg_catalog.gen_random_uuid()::text, '-', '');
$func$;

revoke all on function private.fresh_invite_token() from public, anon, authenticated, service_role;

create function private.note_invite(target_season uuid, account_email text)
returns void
language sql
security definer
set search_path = ''
as $func$
  insert into public.season_invite_notices (user_id, season_id)
  select profile.id, target_season
  from auth.users as account
  join public.profiles as profile on profile.id = account.id
  where lower(btrim(account.email)) = account_email
    and private.invite_still_open(target_season, profile.id, account_email)
  on conflict do nothing;
$func$;

revoke all on function private.note_invite(uuid, text) from public, anon, authenticated, service_role;

create function private.ensure_invite(target_season uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $func$
declare
  uid uuid := (select auth.uid());
  open_season public.seasons;
  fresh text;
begin
  if uid is null or not exists (select 1 from public.profiles where id = uid) then
    raise exception 'SIGN IN FIRST';
  end if;

  select * into open_season
  from public.seasons
  where id = target_season
  for update;

  if open_season.id is null then
    raise exception 'THAT SEASON IS NOT HERE';
  end if;
  if open_season.commissioner_id is distinct from uid then
    raise exception 'ONLY THE COMMISSIONER CAN INVITE';
  end if;
  if open_season.status <> 'forming' then
    raise exception 'TEAMS JOIN WHILE THE SEASON IS FORMING';
  end if;

  select season_invites.token into fresh
  from public.season_invites
  where season_invites.season_id = target_season;

  if fresh is null then
    fresh := private.fresh_invite_token();
    insert into public.season_invites (season_id, token)
    values (target_season, fresh);
  end if;

  return fresh;
end;
$func$;

revoke all on function private.ensure_invite(uuid) from public, anon, authenticated, service_role;

create function private.add_season_invites(target_season uuid, emails text[])
returns text
language plpgsql
security definer
set search_path = ''
as $func$
declare
  fresh text;
  raw text;
  cleaned text;
  seen text[] := array[]::text[];
  already integer;
begin
  fresh := private.ensure_invite(target_season);

  if coalesce(array_length(emails, 1), 0) > 30 then
    raise exception 'TOO MANY GOOGLE ACCOUNTS';
  end if;

  select count(*) into already
  from public.season_invite_emails
  where season_id = target_season;

  foreach raw in array coalesce(emails, array[]::text[])
  loop
    cleaned := lower(btrim(coalesce(raw, '')));
    if cleaned = '' then
      continue;
    end if;
    if cleaned !~ '^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$' then
      raise exception 'USE A GOOGLE ACCOUNT EMAIL';
    end if;
    if cleaned = any (seen) then
      continue;
    end if;
    seen := seen || cleaned;
    if exists (
      select 1
      from public.season_invite_emails
      where season_id = target_season
        and email = cleaned
    ) then
      continue;
    end if;
    already := already + 1;
    if already > 30 then
      raise exception 'TOO MANY GOOGLE ACCOUNTS';
    end if;
    insert into public.season_invite_emails (season_id, email)
    values (target_season, cleaned);
    perform private.note_invite(target_season, cleaned);
  end loop;

  return fresh;
end;
$func$;

comment on function private.add_season_invites(uuid, text[]) is
  'Adds Google accounts to the commissioner''s invite and returns the share token.';

revoke all on function private.add_season_invites(uuid, text[]) from public, anon, authenticated, service_role;
grant execute on function private.add_season_invites(uuid, text[]) to authenticated;

create function public.add_season_invites(season_id uuid, emails text[])
returns text
language sql
security invoker
set search_path = ''
as $func$
  select private.add_season_invites(season_id, emails);
$func$;

revoke all on function public.add_season_invites(uuid, text[]) from public, anon, service_role;
grant execute on function public.add_season_invites(uuid, text[]) to authenticated;

create function private.remove_season_invite(target_season uuid, account_email text)
returns void
language plpgsql
security definer
set search_path = ''
as $func$
declare
  cleaned text := lower(btrim(coalesce(account_email, '')));
  found_user uuid;
begin
  perform private.ensure_invite(target_season);

  select account.id into found_user
  from auth.users as account
  where lower(btrim(account.email)) = cleaned;

  if found_user is not null and exists (
    select 1
    from public.teams as club
    where club.season_id = target_season
      and club.coach_id = found_user
  ) then
    raise exception 'THEY ALREADY HAVE A TEAM';
  end if;

  delete from public.season_invite_emails
  where season_id = target_season
    and email = cleaned;

  if found_user is not null then
    delete from public.season_invite_notices
    where season_id = target_season
      and user_id = found_user;
  end if;
end;
$func$;

revoke all on function private.remove_season_invite(uuid, text) from public, anon, authenticated, service_role;
grant execute on function private.remove_season_invite(uuid, text) to authenticated;

create function public.remove_season_invite(season_id uuid, email text)
returns void
language sql
security invoker
set search_path = ''
as $func$
  select private.remove_season_invite(season_id, email);
$func$;

revoke all on function public.remove_season_invite(uuid, text) from public, anon, service_role;
grant execute on function public.remove_season_invite(uuid, text) to authenticated;

create function private.revoke_season_invite(target_season uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $func$
declare
  fresh text;
begin
  perform private.ensure_invite(target_season);
  fresh := private.fresh_invite_token();
  update public.season_invites
  set token = fresh
  where season_id = target_season;
  return fresh;
end;
$func$;

comment on function private.revoke_season_invite(uuid) is
  'Replaces the share token. Accounts already named stay on the invite.';

revoke all on function private.revoke_season_invite(uuid) from public, anon, authenticated, service_role;
grant execute on function private.revoke_season_invite(uuid) to authenticated;

create function public.revoke_season_invite(season_id uuid)
returns text
language sql
security invoker
set search_path = ''
as $func$
  select private.revoke_season_invite(season_id);
$func$;

revoke all on function public.revoke_season_invite(uuid) from public, anon, service_role;
grant execute on function public.revoke_season_invite(uuid) to authenticated;

create function private.coach_names_for_emails(target_season uuid, emails text[])
returns table (email text, coach_name text)
language plpgsql
security definer
set search_path = ''
as $func$
declare
  uid uuid := (select auth.uid());
  raw text;
  cleaned text;
  found_name text;
begin
  if uid is null then
    raise exception 'SIGN IN FIRST';
  end if;
  if not exists (
    select 1
    from public.seasons as open_season
    where open_season.id = target_season
      and open_season.commissioner_id = uid
  ) then
    raise exception 'ONLY THE COMMISSIONER CAN INVITE';
  end if;
  if coalesce(array_length(emails, 1), 0) > 30 then
    raise exception 'TOO MANY GOOGLE ACCOUNTS';
  end if;

  foreach raw in array coalesce(emails, array[]::text[])
  loop
    cleaned := lower(btrim(coalesce(raw, '')));
    if cleaned = '' then
      continue;
    end if;
    found_name := (
      select profile.coach_name
      from auth.users as account
      join public.profiles as profile on profile.id = account.id
      where lower(btrim(account.email)) = cleaned
    );
    email := cleaned;
    coach_name := found_name;
    return next;
  end loop;
end;
$func$;

comment on function private.coach_names_for_emails(uuid, text[]) is
  'Coach names for Google accounts the commissioner is inviting. A missing coach comes back blank.';

revoke all on function private.coach_names_for_emails(uuid, text[]) from public, anon, authenticated, service_role;
grant execute on function private.coach_names_for_emails(uuid, text[]) to authenticated;

create function public.coach_names_for_emails(season_id uuid, emails text[])
returns table (email text, coach_name text)
language sql
security invoker
set search_path = ''
as $func$
  select named.email, named.coach_name
  from private.coach_names_for_emails(season_id, emails) as named;
$func$;

revoke all on function public.coach_names_for_emails(uuid, text[]) from public, anon, service_role;
grant execute on function public.coach_names_for_emails(uuid, text[]) to authenticated;

create function private.my_season_invites()
returns table (id uuid, name text, status text)
language plpgsql
security definer
set search_path = ''
as $func$
declare
  uid uuid := (select auth.uid());
  account_email text;
begin
  if uid is null then
    raise exception 'SIGN IN FIRST';
  end if;

  account_email := private.caller_email();

  if coalesce(account_email, '') = '' then
    delete from public.season_invite_notices as notice
    where notice.user_id = uid;
    return;
  end if;

  delete from public.season_invite_notices as notice
  where notice.user_id = uid
    and not private.invite_still_open(notice.season_id, uid, account_email);

  insert into public.season_invite_notices (user_id, season_id)
  select uid, invited.season_id
  from public.season_invite_emails as invited
  where invited.email = account_email
    and private.invite_still_open(invited.season_id, uid, account_email)
  on conflict do nothing;

  return query
  select open_season.id, open_season.name, open_season.status
  from public.season_invite_notices as notice
  join public.seasons as open_season on open_season.id = notice.season_id
  where notice.user_id = uid
    and private.invite_still_open(notice.season_id, uid, account_email)
  order by open_season.created_at desc;
end;
$func$;

comment on function private.my_season_invites() is
  'Forming seasons this coach was invited to and has not joined. It keeps the bell in step with those accounts.';

revoke all on function private.my_season_invites() from public, anon, authenticated, service_role;
grant execute on function private.my_season_invites() to authenticated;

create function public.my_season_invites()
returns table (id uuid, name text, status text)
language sql
security invoker
set search_path = ''
as $func$
  select open_invite.id, open_invite.name, open_invite.status
  from private.my_season_invites() as open_invite;
$func$;

revoke all on function public.my_season_invites() from public, anon, service_role;
grant execute on function public.my_season_invites() to authenticated;

create function private.redeem_season_invite(invite_token text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $func$
declare
  uid uuid := (select auth.uid());
  cleaned text := lower(btrim(coalesce(invite_token, '')));
  account_email text;
  target uuid;
  open_season public.seasons;
begin
  if uid is null or not exists (select 1 from public.profiles where id = uid) then
    raise exception 'SIGN IN FIRST';
  end if;

  select season_invites.season_id into target
  from public.season_invites
  where season_invites.token = cleaned;

  if target is null then
    raise exception 'THAT INVITE IS NOT HERE';
  end if;

  account_email := private.caller_email();
  if not exists (
    select 1
    from public.season_invite_emails as invited
    where invited.season_id = target
      and invited.email = account_email
  ) then
    raise exception 'THIS INVITE IS NOT FOR THIS GOOGLE ACCOUNT';
  end if;

  select * into open_season
  from public.seasons
  where id = target;

  if open_season.status <> 'forming' and not exists (
    select 1
    from public.teams as club
    where club.season_id = target
      and club.coach_id = uid
  ) then
    raise exception 'TEAMS JOIN WHILE THE SEASON IS FORMING';
  end if;

  perform private.note_invite(target, account_email);
  return target;
end;
$func$;

comment on function private.redeem_season_invite(text) is
  'Opens a shared invite when the signed-in Google account is on that list.';

revoke all on function private.redeem_season_invite(text) from public, anon, authenticated, service_role;
grant execute on function private.redeem_season_invite(text) to authenticated;

create function public.redeem_season_invite(token text)
returns uuid
language sql
security invoker
set search_path = ''
as $func$
  select private.redeem_season_invite(token);
$func$;

revoke all on function public.redeem_season_invite(text) from public, anon, service_role;
grant execute on function public.redeem_season_invite(text) to authenticated;

create or replace function private.create_team(target_season uuid, team_name text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $func$
declare
  uid uuid := (select auth.uid());
  found_season public.seasons;
  rules jsonb;
  cleaned text;
  caps integer;
  rep integer;
  new_id uuid;
  violated text;
  message text;
begin
  if uid is null or not exists (select 1 from public.profiles where id = uid) then
    raise exception 'SIGN IN FIRST';
  end if;

  cleaned := upper(regexp_replace(btrim(coalesce(team_name, '')), '\s+', ' ', 'g'));
  if cleaned !~ '^[A-Z0-9][A-Z0-9 .''-]{0,15}$' then
    raise exception 'USE 1 TO 16 LETTERS, NUMBERS, SPACES, OR . '' -';
  end if;

  select * into found_season
  from public.seasons
  where id = target_season
  for update;

  if not found then
    raise exception 'THAT SEASON IS NOT HERE';
  end if;
  if found_season.status <> 'forming' then
    raise exception 'TEAMS JOIN WHILE THE SEASON IS FORMING';
  end if;
  if found_season.commissioner_id is distinct from uid then
    if private.caller_email() is null or not exists (
      select 1
      from public.season_invite_emails as invited
      where invited.season_id = target_season
        and invited.email = private.caller_email()
    ) then
      raise exception 'YOU NEED AN INVITE';
    end if;
  end if;

  if exists (
    select 1 from public.teams
    where season_id = target_season and coach_id = uid
  ) then
    raise exception 'YOU ALREADY HAVE A TEAM IN THIS SEASON';
  end if;
  if exists (
    select 1 from public.teams
    where season_id = target_season and lower(name) = lower(cleaned)
  ) then
    raise exception 'THAT TEAM NAME IS TAKEN';
  end if;

  select settings into rules
  from public.game_settings
  where version = found_season.settings_version;

  if rules is null
    or rules ->> 'starting_bottlecaps' !~ '^[0-9]+$'
    or rules ->> 'starting_reputation' !~ '^[0-9]+$'
  then
    raise exception 'THE SEASON RULES ARE MISSING';
  end if;
  caps := (rules ->> 'starting_bottlecaps')::integer;
  rep := (rules ->> 'starting_reputation')::integer;

  insert into public.teams (
    season_id,
    coach_id,
    name,
    bottlecaps,
    reputation,
    settings_version
  )
  values (
    target_season,
    uid,
    cleaned,
    caps,
    rep,
    found_season.settings_version
  )
  returning id into new_id;

  delete from public.season_invite_notices
  where season_id = target_season
    and user_id = uid;

  return new_id;
exception
  when unique_violation then
    get stacked diagnostics violated = constraint_name, message = message_text;
    if violated = 'teams_one_coach' or message like '%teams_one_coach%' then
      raise exception 'YOU ALREADY HAVE A TEAM IN THIS SEASON';
    end if;
    raise exception 'THAT TEAM NAME IS TAKEN';
end;
$func$;

create function private.clear_invites_after_forming()
returns trigger
language plpgsql
security definer
set search_path = ''
as $func$
begin
  if new.status is distinct from 'forming' and old.status = 'forming' then
    delete from public.season_invite_notices
    where season_id = new.id;
  end if;
  return new;
end;
$func$;

revoke all on function private.clear_invites_after_forming() from public, anon, authenticated, service_role;

create trigger season_invites_after_forming
  after update of status on public.seasons
  for each row
  execute function private.clear_invites_after_forming();
