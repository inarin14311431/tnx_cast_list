-- Player names on the RL record.
--
-- Why: the experience ticket of an RL record lists the players of the act. Other players' casts have no
-- act_participants row under the RL, so the names are kept with the act.
--
-- Change:
--  * acts gets ruler_players: [{ "no": 1..6, "name": "..." }], at most 6 entries. Who can read an acts row is unchanged.
--  * set_ruler_players_for_current_user writes it, only on the caller's own act that is recorded as RL.
--
-- Rollback: drop function public.set_ruler_players_for_current_user(text, jsonb); alter table public.acts drop column ruler_players;
--
-- Live application needs explicit owner approval.

begin;

alter table public.acts add column if not exists ruler_players jsonb not null default '[]'::jsonb;

create or replace function public.set_ruler_players_for_current_user(p_slug text, p_players jsonb)
returns void
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
declare
  v_user_id uuid := auth.uid();
  v_players jsonb;
begin
  if v_user_id is null then
    raise exception 'Authentication is required.' using errcode = '28000';
  end if;

  if p_players is null or jsonb_typeof(p_players) <> 'array' or jsonb_array_length(p_players) > 6 then
    raise exception 'Players must be a list of at most 6 entries.';
  end if;

  if exists (
    select 1 from jsonb_array_elements(p_players) as item
    where jsonb_typeof(item) <> 'object'
       or coalesce(item->>'no', '') !~ '^[1-6]$'
       or length(coalesce(item->>'name', '')) > 80
  ) then
    raise exception 'A player entry is invalid.';
  end if;

  -- only the two known keys are stored
  select coalesce(jsonb_agg(jsonb_build_object('no', (item->>'no')::int, 'name', coalesce(item->>'name', '')) order by (item->>'no')::int), '[]'::jsonb)
    into v_players
    from jsonb_array_elements(p_players) as item;

  update public.acts
     set ruler_players = v_players
   where slug = p_slug and published_by = v_user_id and ruler_participation;

  if not found then
    raise exception 'The RL record was not found.' using errcode = '42501';
  end if;
end;
$$;

revoke all on function public.set_ruler_players_for_current_user(text, jsonb) from public, anon;
grant execute on function public.set_ruler_players_for_current_user(text, jsonb) to authenticated;

notify pgrst, 'reload schema';

commit;
