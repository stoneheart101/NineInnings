insert into private.kid_portraits (id, sex)
values
  ('c001', 'F'),
  ('c002', 'M'),
  ('c003', 'F'),
  ('c004', 'M'),
  ('c005', 'F'),
  ('c006', 'M'),
  ('c007', 'F'),
  ('c008', 'M'),
  ('c009', 'F'),
  ('c010', 'M'),
  ('c011', 'F'),
  ('c012', 'M'),
  ('c013', 'F'),
  ('c014', 'M'),
  ('c015', 'F'),
  ('c016', 'M'),
  ('c017', 'F'),
  ('c018', 'M'),
  ('c019', 'F'),
  ('c020', 'M'),
  ('c021', 'F'),
  ('c022', 'M'),
  ('c023', 'F'),
  ('c024', 'M'),
  ('c025', 'F'),
  ('c026', 'M'),
  ('c027', 'F'),
  ('c028', 'M'),
  ('c029', 'F'),
  ('c030', 'M'),
  ('c031', 'F'),
  ('c032', 'M'),
  ('c033', 'F'),
  ('c034', 'M'),
  ('c035', 'F'),
  ('c036', 'M'),
  ('c037', 'F'),
  ('c038', 'M'),
  ('c039', 'F'),
  ('c040', 'M'),
  ('c041', 'F'),
  ('c042', 'M'),
  ('c043', 'F'),
  ('c044', 'M'),
  ('c045', 'F'),
  ('c046', 'M'),
  ('c047', 'F'),
  ('c048', 'M'),
  ('c049', 'F'),
  ('c050', 'M'),
  ('c051', 'F'),
  ('c052', 'M'),
  ('c053', 'F'),
  ('c054', 'M'),
  ('c055', 'F'),
  ('c056', 'M'),
  ('c057', 'F'),
  ('c058', 'M'),
  ('c059', 'F'),
  ('c060', 'M'),
  ('c061', 'F'),
  ('c062', 'M'),
  ('c063', 'F'),
  ('c064', 'M'),
  ('c065', 'F'),
  ('c066', 'M'),
  ('c067', 'F'),
  ('c068', 'M'),
  ('c069', 'F'),
  ('c070', 'M'),
  ('c071', 'F'),
  ('c072', 'M'),
  ('c073', 'F'),
  ('c074', 'M'),
  ('c075', 'F'),
  ('c076', 'M'),
  ('c077', 'F'),
  ('c078', 'M'),
  ('c079', 'F'),
  ('c080', 'M'),
  ('c081', 'F'),
  ('c082', 'M'),
  ('c083', 'F'),
  ('c084', 'M'),
  ('c085', 'F'),
  ('c086', 'M'),
  ('c087', 'F'),
  ('c088', 'M'),
  ('c089', 'F'),
  ('c090', 'M'),
  ('c091', 'F'),
  ('c092', 'M'),
  ('c093', 'F'),
  ('c094', 'M'),
  ('c095', 'F'),
  ('c096', 'M'),
  ('c097', 'F'),
  ('c098', 'M'),
  ('c099', 'F'),
  ('c100', 'M'),
  ('c101', 'F'),
  ('c102', 'M'),
  ('c103', 'F'),
  ('c104', 'M'),
  ('c105', 'F'),
  ('c106', 'M'),
  ('c107', 'F'),
  ('c108', 'M'),
  ('c109', 'F'),
  ('c110', 'M'),
  ('c111', 'F'),
  ('c112', 'M'),
  ('c113', 'F'),
  ('c114', 'M'),
  ('c115', 'F'),
  ('c116', 'M'),
  ('c117', 'F'),
  ('c118', 'M'),
  ('c119', 'F'),
  ('c120', 'M'),
  ('c121', 'F'),
  ('c122', 'M'),
  ('c123', 'F'),
  ('c124', 'M'),
  ('c125', 'F'),
  ('c126', 'M'),
  ('c127', 'F'),
  ('c128', 'M'),
  ('c129', 'F'),
  ('c130', 'M'),
  ('c131', 'F'),
  ('c132', 'M'),
  ('c133', 'F'),
  ('c134', 'M'),
  ('c135', 'F'),
  ('c136', 'M'),
  ('c137', 'F'),
  ('c138', 'M'),
  ('c139', 'F'),
  ('c140', 'M'),
  ('c141', 'F'),
  ('c142', 'M'),
  ('c143', 'F'),
  ('c144', 'M'),
  ('c145', 'F'),
  ('c146', 'M'),
  ('c147', 'F'),
  ('c148', 'M'),
  ('c149', 'F'),
  ('c150', 'M'),
  ('c151', 'F'),
  ('c152', 'M'),
  ('c153', 'F'),
  ('c154', 'M'),
  ('c155', 'F'),
  ('c156', 'M'),
  ('c157', 'F'),
  ('c158', 'M'),
  ('c159', 'F'),
  ('c160', 'M'),
  ('c161', 'F'),
  ('c162', 'M'),
  ('c163', 'F'),
  ('c164', 'M'),
  ('c165', 'F'),
  ('c166', 'M'),
  ('c167', 'F'),
  ('c168', 'M'),
  ('c169', 'F'),
  ('c170', 'M'),
  ('c171', 'F'),
  ('c172', 'M'),
  ('c173', 'F'),
  ('c174', 'M'),
  ('c175', 'F'),
  ('c176', 'M'),
  ('c177', 'F'),
  ('c178', 'M'),
  ('c179', 'F'),
  ('c180', 'M'),
  ('c181', 'F'),
  ('c182', 'M'),
  ('c183', 'F'),
  ('c184', 'M'),
  ('c185', 'F'),
  ('c186', 'M'),
  ('c187', 'F'),
  ('c188', 'M'),
  ('c189', 'F'),
  ('c190', 'M'),
  ('c191', 'F'),
  ('c192', 'M'),
  ('c193', 'F'),
  ('c194', 'M'),
  ('c195', 'F'),
  ('c196', 'M'),
  ('c197', 'F'),
  ('c198', 'M'),
  ('c199', 'F'),
  ('c200', 'M');

create function private.portrait_taken(target_season uuid, picture text, except_player uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select target_season is not null
    and picture is not null
    and exists (
      select 1
      from public.players
      where players.season_id = target_season
        and players.portrait = picture
        and players.id is distinct from except_player
    );
$$;

comment on function private.portrait_taken(uuid, text, uuid) is
  'True when another kid in this season already has this picture. Neighborhood kids are not player rows, so they do not count.';

revoke all on function private.portrait_taken(uuid, text, uuid) from public, anon, authenticated, service_role;

create function private.portrait_open(target_season uuid, except_player uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (
    select 1
    from private.kid_portraits as picture
    where not private.portrait_taken(target_season, picture.id, except_player)
  );
$$;

comment on function private.portrait_open(uuid, uuid) is
  'True when this season still has a library picture no other kid is using.';

revoke all on function private.portrait_open(uuid, uuid) from public, anon, authenticated, service_role;

create or replace function private.assign_kid_portrait()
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
  if new.season_id is not null then
    perform 1 from public.seasons where seasons.id = new.season_id for update;
  end if;
  if new.portrait is not null then
    if not exists (
      select 1 from private.kid_portraits where kid_portraits.id = new.portrait
    ) then
      if tg_op = 'UPDATE' then
        raise exception 'THAT PICTURE IS NOT IN THE LIBRARY';
      end if;
      new.portrait := null;
    elsif private.portrait_taken(new.season_id, new.portrait, new.id)
      and private.portrait_open(new.season_id, new.id) then
      if tg_op = 'UPDATE' then
        raise exception 'THAT PICTURE IS ALREADY A KID IN THIS SEASON';
      end if;
      new.portrait := null;
    else
      return new;
    end if;
  end if;
  if new.sex not in ('M', 'F') then
    return new;
  end if;
  select kid_portraits.id into drawn
  from private.kid_portraits
  where kid_portraits.sex = new.sex
    and not private.portrait_taken(new.season_id, kid_portraits.id, new.id)
  order by random()
  limit 1;
  if drawn is null then
    select kid_portraits.id into drawn
    from private.kid_portraits
    where not private.portrait_taken(new.season_id, kid_portraits.id, new.id)
    order by random()
    limit 1;
  end if;
  if drawn is null then
    select kid_portraits.id into drawn
    from private.kid_portraits
    where kid_portraits.sex = new.sex
    order by random()
    limit 1;
  end if;
  new.portrait := drawn;
  return new;
end;
$func$;

comment on function private.assign_kid_portrait() is
  'A new kid draws an unused picture that matches their sex, then any unused picture, then a matching duplicate once the library is full. A coach change keeps a picture already on another kid in the season only when every picture is taken.';

revoke all on function private.assign_kid_portrait() from public, anon, authenticated, service_role;

comment on function private.set_kid_portrait(uuid, text) is
  'The signed-in coach changes the picture on a kid they coach. A picture another kid in the season already has is refused while any picture is still free.';

alter table public.teams
  add column icon text;

comment on column public.teams.icon is
  'A 64 by 64 PNG this coach uploaded, stored as base64 without a data-url prefix. The neighborhood club does not use this column.';

grant select (icon) on table public.teams to authenticated;

create function private.icon_png(picture text)
returns bytea
language plpgsql
set search_path = ''
as $func$
declare
  raw text := btrim(picture);
  decoded bytea;
  width bigint;
  height bigint;
begin
  if raw is null or raw = '' then
    return null;
  end if;
  if left(raw, 22) = 'data:image/png;base64,' then
    raw := substr(raw, 23);
  end if;
  if char_length(raw) > 90000 then
    raise exception 'USE A 64 BY 64 PNG';
  end if;
  begin
    decoded := decode(raw, 'base64');
  exception
    when others then
      raise exception 'USE A 64 BY 64 PNG';
  end;
  if octet_length(decoded) < 24 or octet_length(decoded) > 65536 then
    raise exception 'USE A 64 BY 64 PNG';
  end if;
  if substring(decoded from 1 for 8) <> '\x89504e470d0a1a0a'::bytea then
    raise exception 'USE A 64 BY 64 PNG';
  end if;
  if get_byte(decoded, 12) <> 73 or get_byte(decoded, 13) <> 72
    or get_byte(decoded, 14) <> 68 or get_byte(decoded, 15) <> 82 then
    raise exception 'USE A 64 BY 64 PNG';
  end if;
  width := (get_byte(decoded, 16)::bigint << 24)
    + (get_byte(decoded, 17)::bigint << 16)
    + (get_byte(decoded, 18)::bigint << 8)
    + get_byte(decoded, 19)::bigint;
  height := (get_byte(decoded, 20)::bigint << 24)
    + (get_byte(decoded, 21)::bigint << 16)
    + (get_byte(decoded, 22)::bigint << 8)
    + get_byte(decoded, 23)::bigint;
  if width <> 64 or height <> 64 then
    raise exception 'USE A 64 BY 64 PNG';
  end if;
  return decoded;
end;
$func$;

comment on function private.icon_png(text) is
  'Decodes a 64 by 64 PNG or raises USE A 64 BY 64 PNG. A blank value returns null.';

revoke all on function private.icon_png(text) from public, anon, authenticated, service_role;

create function private.set_team_icon(target_team uuid, picture text)
returns void
language plpgsql
security definer
set search_path = ''
as $func$
declare
  uid uuid := (select auth.uid());
  cleaned text := nullif(btrim(picture), '');
begin
  if uid is null then
    raise exception 'SIGN IN FIRST';
  end if;
  if cleaned is not null then
    perform private.icon_png(cleaned);
    if left(cleaned, 22) = 'data:image/png;base64,' then
      cleaned := substr(cleaned, 23);
    end if;
  end if;
  update public.teams
  set icon = cleaned
  where teams.id = target_team
    and teams.coach_id = uid
    and teams.practice = false;
  if not found then
    raise exception 'THAT CLUB IS NOT YOURS';
  end if;
end;
$func$;

comment on function private.set_team_icon(uuid, text) is
  'The signed-in coach stores or clears the 64 by 64 mark on a club they coach.';

revoke all on function private.set_team_icon(uuid, text) from public, anon, authenticated, service_role;

create function public.set_team_icon(team_id uuid, icon text)
returns void
language sql
security definer
set search_path = ''
as $func$
  select private.set_team_icon(team_id, icon);
$func$;

comment on function public.set_team_icon(uuid, text) is
  'The signed-in coach stores or clears the 64 by 64 mark on a club they coach.';

revoke all on function public.set_team_icon(uuid, text) from public, anon;
grant execute on function public.set_team_icon(uuid, text) to authenticated;
