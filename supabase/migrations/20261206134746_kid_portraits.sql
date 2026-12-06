-- Kid pictures live with the site. The database stores which picture a kid uses.

create table private.kid_portraits (
  id text primary key,
  sex text not null,
  constraint kid_portraits_id check (id ~ '^[a-z][0-9]{3}$'),
  constraint kid_portraits_sex check (sex in ('M', 'F'))
);

comment on table private.kid_portraits is
  'The 64 by 64 kid pictures shipped with the site. A new kid draws one that matches their sex. A coach can later pick any picture in the library.';

alter table private.kid_portraits enable row level security;

revoke all on table private.kid_portraits from public, anon, authenticated, service_role;

insert into private.kid_portraits (id, sex)
values
  ('a001', 'F'),
  ('a002', 'M'),
  ('a003', 'F'),
  ('a004', 'M'),
  ('a005', 'F'),
  ('a006', 'M'),
  ('a007', 'F'),
  ('a008', 'M'),
  ('a009', 'F'),
  ('a010', 'M'),
  ('a011', 'F'),
  ('a012', 'M'),
  ('a013', 'F'),
  ('a014', 'M'),
  ('a015', 'F'),
  ('a016', 'M'),
  ('a017', 'F'),
  ('a018', 'M'),
  ('a019', 'F'),
  ('a020', 'M'),
  ('a021', 'F'),
  ('a022', 'M'),
  ('a023', 'F'),
  ('a024', 'M'),
  ('a025', 'F'),
  ('a026', 'M'),
  ('a027', 'F'),
  ('a028', 'M'),
  ('a029', 'F'),
  ('a030', 'M'),
  ('a031', 'F'),
  ('a032', 'M'),
  ('a033', 'F'),
  ('a034', 'M'),
  ('a035', 'F'),
  ('a036', 'M'),
  ('a037', 'F'),
  ('a038', 'M'),
  ('a039', 'F'),
  ('a040', 'M'),
  ('a041', 'F'),
  ('a042', 'M'),
  ('a043', 'F'),
  ('a044', 'M'),
  ('a045', 'F'),
  ('a046', 'M'),
  ('a047', 'F'),
  ('a048', 'M'),
  ('a049', 'F'),
  ('a050', 'M'),
  ('a051', 'F'),
  ('a052', 'M'),
  ('a053', 'F'),
  ('a054', 'M'),
  ('a055', 'F'),
  ('a056', 'M'),
  ('a057', 'F'),
  ('a058', 'M'),
  ('a059', 'F'),
  ('a060', 'M'),
  ('a061', 'F'),
  ('a062', 'M'),
  ('a063', 'F'),
  ('a064', 'M'),
  ('a065', 'F'),
  ('a066', 'M'),
  ('a067', 'F'),
  ('a068', 'M'),
  ('a069', 'F'),
  ('a070', 'M'),
  ('a071', 'F'),
  ('a072', 'M'),
  ('a073', 'F'),
  ('a074', 'M'),
  ('a075', 'F'),
  ('a076', 'M'),
  ('a077', 'F'),
  ('a078', 'M'),
  ('a079', 'F'),
  ('a080', 'M'),
  ('a081', 'F'),
  ('a082', 'M'),
  ('a083', 'F'),
  ('a084', 'M'),
  ('a085', 'F'),
  ('a086', 'M'),
  ('a087', 'F'),
  ('a088', 'M'),
  ('a089', 'F'),
  ('a090', 'M'),
  ('a091', 'F'),
  ('a092', 'M'),
  ('a093', 'F'),
  ('a094', 'M'),
  ('a095', 'F'),
  ('a096', 'M'),
  ('a097', 'F'),
  ('a098', 'M'),
  ('a099', 'F'),
  ('a100', 'M'),
  ('b001', 'F'),
  ('b002', 'M'),
  ('b003', 'F'),
  ('b004', 'M'),
  ('b005', 'F'),
  ('b006', 'M'),
  ('b007', 'F'),
  ('b008', 'M'),
  ('b009', 'F'),
  ('b010', 'M'),
  ('b011', 'F'),
  ('b012', 'M'),
  ('b013', 'F'),
  ('b014', 'M'),
  ('b015', 'F'),
  ('b016', 'M'),
  ('b017', 'F'),
  ('b018', 'M'),
  ('b019', 'F'),
  ('b020', 'M'),
  ('b021', 'F'),
  ('b022', 'M'),
  ('b023', 'F'),
  ('b024', 'M'),
  ('b025', 'F'),
  ('b026', 'M'),
  ('b027', 'F'),
  ('b028', 'M'),
  ('b029', 'F'),
  ('b030', 'M'),
  ('b031', 'F'),
  ('b032', 'M'),
  ('b033', 'F'),
  ('b034', 'M'),
  ('b035', 'F'),
  ('b036', 'M'),
  ('b037', 'F'),
  ('b038', 'M'),
  ('b039', 'F'),
  ('b040', 'M'),
  ('b041', 'F'),
  ('b042', 'M'),
  ('b043', 'F'),
  ('b044', 'M'),
  ('b045', 'F'),
  ('b046', 'M'),
  ('b047', 'F'),
  ('b048', 'M'),
  ('b049', 'F'),
  ('b050', 'M'),
  ('b051', 'F'),
  ('b052', 'M'),
  ('b053', 'F'),
  ('b054', 'M'),
  ('b055', 'F'),
  ('b056', 'M'),
  ('b057', 'F'),
  ('b058', 'M'),
  ('b059', 'F'),
  ('b060', 'M'),
  ('b061', 'F'),
  ('b062', 'M'),
  ('b063', 'F'),
  ('b064', 'M'),
  ('b065', 'F'),
  ('b066', 'M'),
  ('b067', 'F'),
  ('b068', 'M'),
  ('b069', 'F'),
  ('b070', 'M'),
  ('b071', 'F'),
  ('b072', 'M'),
  ('b073', 'F'),
  ('b074', 'M'),
  ('b075', 'F'),
  ('b076', 'M'),
  ('b077', 'F'),
  ('b078', 'M'),
  ('b079', 'F'),
  ('b080', 'M'),
  ('b081', 'F'),
  ('b082', 'M'),
  ('b083', 'F'),
  ('b084', 'M'),
  ('b085', 'F'),
  ('b086', 'M'),
  ('b087', 'F'),
  ('b088', 'M'),
  ('b089', 'F'),
  ('b090', 'M'),
  ('b091', 'F'),
  ('b092', 'M'),
  ('b093', 'F'),
  ('b094', 'M'),
  ('b095', 'F'),
  ('b096', 'M'),
  ('b097', 'F'),
  ('b098', 'M'),
  ('b099', 'F'),
  ('b100', 'M');

alter table public.players
  add column portrait text;

alter table public.players
  add constraint players_portrait check (
    portrait is null or portrait ~ '^[a-z][0-9]{3}$'
  );

comment on column public.players.portrait is
  'The library picture on this kid. The coach who owns the kid can change it. New kids draw one that matches their sex.';

grant select (portrait) on table public.players to authenticated;

create function private.assign_kid_portrait()
returns trigger
language plpgsql
set search_path = ''
as $func$
declare
  drawn text;
begin
  if tg_op = 'UPDATE' and new.portrait is not distinct from old.portrait then
    return new;
  end if;
  if new.portrait is not null and exists (
    select 1 from private.kid_portraits where id = new.portrait
  ) then
    return new;
  end if;
  if tg_op = 'UPDATE' then
    raise exception 'THAT PICTURE IS NOT IN THE LIBRARY';
  end if;
  select id into drawn
  from private.kid_portraits
  where sex = new.sex
  order by random()
  limit 1;
  new.portrait := drawn;
  return new;
end;
$func$;

comment on function private.assign_kid_portrait() is
  'A new kid with no picture draws one that matches their sex. A change has to name a picture in the library.';

revoke all on function private.assign_kid_portrait() from public, anon, authenticated, service_role;

create trigger players_assign_portrait
  before insert or update of portrait on public.players
  for each row
  execute function private.assign_kid_portrait();

update public.players
set portrait = (
  select id
  from private.kid_portraits
  where sex = players.sex
  order by random()
  limit 1
)
where portrait is null
  and sex in ('M', 'F');

create function private.set_kid_portrait(target_player uuid, picture text)
returns void
language plpgsql
security definer
set search_path = ''
as $func$
declare
  uid uuid := (select auth.uid());
begin
  if uid is null then
    raise exception 'SIGN IN FIRST';
  end if;
  if picture is null or not exists (
    select 1 from private.kid_portraits where id = picture
  ) then
    raise exception 'THAT PICTURE IS NOT IN THE LIBRARY';
  end if;
  if not exists (
    select 1
    from public.players as kid
    join public.teams as club on club.id = kid.team_id
    where kid.id = target_player
      and club.coach_id = uid
  ) then
    raise exception 'THAT KID IS NOT ON YOUR TEAM';
  end if;
  update public.players
  set portrait = picture
  where id = target_player;
end;
$func$;

comment on function private.set_kid_portrait(uuid, text) is
  'The signed-in coach changes the picture on a kid they coach. Any picture in the library is allowed.';

revoke all on function private.set_kid_portrait(uuid, text) from public, anon, authenticated, service_role;

create function public.set_kid_portrait(player_id uuid, portrait_id text)
returns void
language sql
security definer
set search_path = ''
as $func$
  select private.set_kid_portrait(player_id, portrait_id);
$func$;

comment on function public.set_kid_portrait(uuid, text) is
  'The signed-in coach changes the picture on a kid they coach.';

revoke all on function public.set_kid_portrait(uuid, text) from public, anon;
grant execute on function public.set_kid_portrait(uuid, text) to authenticated;
