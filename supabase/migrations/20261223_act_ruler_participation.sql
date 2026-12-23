-- Act history "RL として参加".
--
-- Why: a showcase could only be published (or recorded) by someone whose own cast is in it, so an RL could not make one.
--
-- Change:
--  * acts gets ruler_participation / ruler_earned_experience. The RL's record is the act row itself (published_by), with no
--    cast, handout or style; act_participants and its policies are unchanged.
--  * record_act_history_for_current_user / publish_act_showcase_for_current_user get p_as_ruler (default false, so clients
--    that do not send it behave as before). As RL the caller's own cast rows of that act are removed.
--  * get_owned_act_showcase_editor also returns rulerParticipation.
--  * set_ruler_record_experience_for_current_user / delete_ruler_record_for_current_user edit the RL record from the history page.
--
-- Rollback: drop the two new functions, drop the 5/6-argument functions and re-create them as in supabase/15_owner_scoped_act_history.sql
-- and supabase/20_dynamic_act_showcase.sql, re-create get_owned_act_showcase_editor as in supabase/43_act_showcase_editor_restore.sql,
-- then drop the two columns (this discards the RL records).
--
-- Live application needs explicit owner approval.

begin;

alter table public.acts add column if not exists ruler_participation boolean not null default false;
alter table public.acts add column if not exists ruler_earned_experience integer not null default 0
  check (ruler_earned_experience between 0 and 9999);

drop function if exists public.record_act_history_for_current_user(text, text, text, uuid[]);
create or replace function public.record_act_history_for_current_user(
  p_slug text,
  p_act_name text,
  p_ruler_name text,
  p_participant_ids uuid[],
  p_as_ruler boolean default false
)
returns uuid
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
declare
  v_user_id uuid := auth.uid();
  v_act_id uuid;
  v_existing_publisher uuid;
  v_participant_ids uuid[];
begin
  if v_user_id is null then
    raise exception 'Authentication is required.' using errcode = '28000';
  end if;

  if p_slug is null
     or p_slug !~ '^[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?$' then
    raise exception 'Act slug format is invalid.';
  end if;

  if p_act_name is null or length(btrim(p_act_name)) < 1 or length(p_act_name) > 200 then
    raise exception 'Act name must be between 1 and 200 characters.';
  end if;

  if length(coalesce(p_ruler_name, '')) > 120 then
    raise exception 'Ruler name must be 120 characters or fewer.';
  end if;

  if coalesce(cardinality(p_participant_ids), 0) > 6 then
    raise exception 'Participant count must be 6 or fewer.';
  end if;

  select coalesce(array_agg(c.id order by requested.first_order), array[]::uuid[])
    into v_participant_ids
  from (
    select character_id, min(ordinality) as first_order
    from unnest(coalesce(p_participant_ids, array[]::uuid[]))
      with ordinality as p(character_id, ordinality)
    group by character_id
  ) requested
  join public.characters c on c.id = requested.character_id
  where c.owner_id = v_user_id
    and c.visibility in ('public', 'private');

  -- As RL the act is recorded once on the acts row itself, with no cast; the caller's cast rows of this act are removed below.
  if coalesce(p_as_ruler, false) then
    v_participant_ids := array[]::uuid[];
  elsif cardinality(v_participant_ids) < 1 then
    raise exception '履歴登録対象となる自分のキャストがありません。';
  end if;

  select id, published_by
    into v_act_id, v_existing_publisher
  from public.acts
  where slug = p_slug
  for update;

  if found then
    if v_existing_publisher is not null and v_existing_publisher <> v_user_id then
      raise exception 'This act slug is owned by another user.'
        using errcode = '42501';
    end if;

    update public.acts set
      act_name = btrim(p_act_name),
      ruler_name = coalesce(btrim(p_ruler_name), ''),
      published_by = v_user_id,
      published_at = now(),
      ruler_participation = coalesce(p_as_ruler, false)
    where id = v_act_id;
  else
    insert into public.acts (
      slug, act_name, ruler_name, public_url, published_by, published_at, ruler_participation
    ) values (
      p_slug, btrim(p_act_name), coalesce(btrim(p_ruler_name), ''), '',
      v_user_id, now(), coalesce(p_as_ruler, false)
    )
    returning id into v_act_id;
  end if;

  -- Never remove another user's participation row, even if legacy data exists
  -- under the same act.
  delete from public.act_participants ap
  where ap.act_id = v_act_id
    and exists (
      select 1
      from public.characters c
      where c.id = ap.character_id
        and c.owner_id = v_user_id
    )
    and not (ap.character_id = any(v_participant_ids));

  insert into public.act_participants (
    act_id,
    character_id,
    character_public_id,
    character_name,
    player_name,
    cast_order
  )
  select
    v_act_id,
    c.id,
    c.public_id,
    c.character_name,
    coalesce(c.player_name, ''),
    p.ordinality::smallint
  from unnest(v_participant_ids) with ordinality as p(character_id, ordinality)
  join public.characters c on c.id = p.character_id
  where c.owner_id = v_user_id
    and c.visibility in ('public', 'private')
  on conflict (act_id, character_id) do update set
    character_public_id = excluded.character_public_id,
    character_name = excluded.character_name,
    player_name = excluded.player_name,
    cast_order = excluded.cast_order;

  -- earned_experience is intentionally omitted from the conflict update.
  return v_act_id;
end;
$$;

drop function if exists public.publish_act_showcase_for_current_user(text, text, text, jsonb, uuid[]);
create or replace function public.publish_act_showcase_for_current_user(
  p_slug text,
  p_act_name text,
  p_ruler_name text,
  p_showcase_data jsonb,
  p_participant_ids uuid[],
  p_as_ruler boolean default false
)
returns uuid
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
declare
  v_user_id uuid := auth.uid();
  v_act_id uuid;
  v_payload_size integer;
begin
  if v_user_id is null then
    raise exception 'Authentication is required.' using errcode = '28000';
  end if;

  if p_showcase_data is null or jsonb_typeof(p_showcase_data) <> 'object' then
    raise exception 'Showcase data must be a JSON object.';
  end if;

  v_payload_size := octet_length(p_showcase_data::text);
  if v_payload_size > 524288 then
    raise exception 'Showcase data is too large.';
  end if;

  if coalesce(jsonb_array_length(coalesce(p_showcase_data->'casts', '[]'::jsonb)), 0) < 1
     or coalesce(jsonb_array_length(coalesce(p_showcase_data->'casts', '[]'::jsonb)), 0) > 6 then
    raise exception 'Showcase cast count must be between 1 and 6.';
  end if;

  select public.record_act_history_for_current_user(
    p_slug,
    p_act_name,
    p_ruler_name,
    p_participant_ids,
    p_as_ruler
  ) into v_act_id;

  update public.acts
  set showcase_data = p_showcase_data,
      showcase_public = true,
      showcase_updated_at = now(),
      public_url = './act-showcase.html?id=' || p_slug
  where id = v_act_id
    and published_by = v_user_id;

  if not found then
    raise exception 'Act showcase could not be updated.' using errcode = '42501';
  end if;

  return v_act_id;
end;
$$;

create or replace function public.get_owned_act_showcase_editor(p_slug text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, auth
as $$
declare
  v_user_id uuid := auth.uid();
  v_act public.acts%rowtype;
  v_participants jsonb;
begin
  if v_user_id is null then
    raise exception 'Authentication is required.' using errcode = '28000';
  end if;

  select a.*
  into v_act
  from public.acts a
  where a.slug = p_slug
    and a.published_by = v_user_id
  limit 1;

  if not found then
    raise exception 'Owned act showcase was not found.' using errcode = '42501';
  end if;

  if v_act.showcase_data is null then
    raise exception 'Act showcase data is not available.';
  end if;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'characterId', ap.character_id,
        'characterPublicId', ap.character_public_id,
        'castOrder', ap.cast_order,
        'participationRole', coalesce(ap.participation_role, ''),
        'characterName', ap.character_name,
        'playerName', ap.player_name
      ) order by ap.cast_order, ap.id
    ),
    '[]'::jsonb
  )
  into v_participants
  from public.act_participants ap
  where ap.act_id = v_act.id;

  return jsonb_build_object(
    'slug', v_act.slug,
    'actName', v_act.act_name,
    'rulerName', v_act.ruler_name,
    'showcasePublic', v_act.showcase_public,
    'showcaseUpdatedAt', v_act.showcase_updated_at,
    'showcaseData', v_act.showcase_data,
    'participants', v_participants,
    'rulerParticipation', v_act.ruler_participation
  );
end;
$$;

create or replace function public.set_ruler_record_experience_for_current_user(p_act_id uuid, p_experience integer)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_value integer;
begin
  if auth.uid() is null then
    raise exception 'Authentication is required.' using errcode = '28000';
  end if;
  if p_experience is null or p_experience < 0 or p_experience > 9999 then
    raise exception 'Experience must be between 0 and 9999.';
  end if;

  update public.acts set ruler_earned_experience = p_experience
  where id = p_act_id and published_by = auth.uid() and ruler_participation
  returning ruler_earned_experience into v_value;

  if not found then
    raise exception 'The RL record does not exist or is not owned by the current user.' using errcode = '42501';
  end if;
  return v_value;
end;
$$;

create or replace function public.delete_ruler_record_for_current_user(p_act_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is null then
    raise exception 'Authentication is required.' using errcode = '28000';
  end if;

  update public.acts set ruler_participation = false, ruler_earned_experience = 0
  where id = p_act_id and published_by = auth.uid() and ruler_participation;

  if not found then
    raise exception 'The RL record does not exist or is not owned by the current user.' using errcode = '42501';
  end if;

  -- As with the cast records: history-only metadata with nothing left is removed, a published showcase stays.
  delete from public.acts a
  where a.id = p_act_id
    and coalesce(a.public_url, '') = ''
    and a.showcase_data is null
    and not exists (select 1 from public.act_participants ap where ap.act_id = a.id);
  return true;
end;
$$;

revoke all on function public.record_act_history_for_current_user(text, text, text, uuid[], boolean) from public, anon;
grant execute on function public.record_act_history_for_current_user(text, text, text, uuid[], boolean) to authenticated;
revoke all on function public.publish_act_showcase_for_current_user(text, text, text, jsonb, uuid[], boolean) from public, anon;
grant execute on function public.publish_act_showcase_for_current_user(text, text, text, jsonb, uuid[], boolean) to authenticated;
revoke all on function public.get_owned_act_showcase_editor(text) from public, anon;
grant execute on function public.get_owned_act_showcase_editor(text) to authenticated;
revoke all on function public.set_ruler_record_experience_for_current_user(uuid, integer) from public, anon;
grant execute on function public.set_ruler_record_experience_for_current_user(uuid, integer) to authenticated;
revoke all on function public.delete_ruler_record_for_current_user(uuid) from public, anon;
grant execute on function public.delete_ruler_record_for_current_user(uuid) to authenticated;

notify pgrst, 'reload schema';
commit;
