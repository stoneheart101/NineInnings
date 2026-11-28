-- The public lock card names the batting order beside the field spots.
-- The order already lives on the private secret. Copy it onto the card the
-- coach reads, including cards locked before this change.

create function private.card_with_batting_order(card jsonb, kids jsonb)
returns jsonb
language sql
stable
set search_path = ''
as $func$
  select case
    when jsonb_typeof(card -> 'slots') is distinct from 'array' then card
    else jsonb_set(
      card,
      '{slots}',
      (
        select coalesce(jsonb_agg(patched.slot order by patched.n), '[]'::jsonb)
        from (
          select
            coalesce((listed.slot ->> 'slot')::integer, 0) as n,
            case
              when (packed.kid ->> 'batting_order') ~ '^[1-9]$'
                then listed.slot || jsonb_build_object(
                  'batting_order',
                  (packed.kid ->> 'batting_order')::integer
                )
              else listed.slot
            end as slot
          from jsonb_array_elements(card -> 'slots') as listed(slot)
          left join lateral (
            select packed.kid
            from jsonb_array_elements(coalesce(kids, '[]'::jsonb)) as packed(kid)
            where packed.kid ->> 'player_id' = listed.slot ->> 'player_id'
              and nullif(listed.slot ->> 'player_id', '') is not null
            limit 1
          ) as packed on true
        ) as patched
      )
    )
  end;
$func$;

comment on function private.card_with_batting_order(jsonb, jsonb) is
  'Puts each secret batting spot onto the matching public slot. A slot with no spot is left as it was.';

revoke all on function private.card_with_batting_order(jsonb, jsonb) from public, anon, authenticated, service_role;

create function private.copy_order_onto_card()
returns trigger
language plpgsql
security definer
set search_path = ''
as $func$
begin
  update public.lineup_locks as locks
  set card = private.card_with_batting_order(locks.card, new.kids)
  where locks.game_id = new.game_id
    and locks.team_id = new.team_id;
  return new;
end;
$func$;

comment on function private.copy_order_onto_card() is
  'After a lock secret is saved, the public card the coach reads carries that batting order.';

revoke all on function private.copy_order_onto_card() from public, anon, authenticated, service_role;

create trigger lineup_lock_secrets_copy_order
  after insert on private.lineup_lock_secrets
  for each row
  execute function private.copy_order_onto_card();

update public.lineup_locks as locks
set card = private.card_with_batting_order(locks.card, secret.kids)
from private.lineup_lock_secrets as secret
where secret.game_id = locks.game_id
  and secret.team_id = locks.team_id
  and exists (
    select 1
    from jsonb_array_elements(secret.kids) as packed(kid)
    where (packed.kid ->> 'batting_order') ~ '^[1-9]$'
  );
