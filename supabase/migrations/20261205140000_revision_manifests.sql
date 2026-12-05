-- Revision manifests: every accepted cloud save records which original audio files that revision needs.
-- A revision only exists once every listed asset is in private storage (save_project checks first),
-- so a manifest is proof that the revision can be fully restored on another device.

create table if not exists public.project_revisions (
  project_id uuid not null references public.projects (id) on delete cascade,
  revision integer not null,
  owner uuid not null default auth.uid() references auth.users (id) on delete cascade,
  asset_ids text[] not null default '{}',
  bpm numeric,
  track_count integer,
  clip_count integer,
  schema_version integer,
  device_id text,
  created_at timestamptz not null default now(),
  primary key (project_id, revision)
);
create index if not exists project_revisions_owner_idx on public.project_revisions (owner, created_at desc);

alter table public.project_revisions enable row level security;
create policy "revisions: owner read" on public.project_revisions for select to authenticated
  using (owner = (select auth.uid()));
create policy "revisions: owner insert" on public.project_revisions for insert to authenticated
  with check (owner = (select auth.uid()));
create policy "revisions: owner delete" on public.project_revisions for delete to authenticated
  using (owner = (select auth.uid()));
revoke all on public.project_revisions from anon;

create or replace function public.save_project(
  p_id uuid, p_name text, p_data jsonb, p_base_revision integer, p_asset_ids text[], p_device text
) returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_missing text[];
  v_cur public.projects%rowtype;
  v_rev integer;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;

  select coalesce(array_agg(a), '{}') into v_missing
  from unnest(coalesce(p_asset_ids, '{}')) as a
  where not exists (select 1 from storage.objects o where o.bucket_id = 'audio' and o.name = v_uid::text || '/' || a)
     or not exists (select 1 from public.audio_assets x where x.owner = v_uid and x.id = a);
  if coalesce(array_length(v_missing, 1), 0) > 0 then
    return jsonb_build_object('status', 'missing_assets', 'missing', to_jsonb(v_missing));
  end if;

  select * into v_cur from public.projects where id = p_id for update;
  if not found then
    insert into public.projects (id, owner, name, data, revision, bpm, device_id)
    values (p_id, v_uid, left(p_name, 200), p_data, 1, (p_data ->> 'bpm')::numeric, p_device);
    v_rev := 1;
  elsif v_cur.revision <> p_base_revision then
    return jsonb_build_object(
      'status', 'conflict', 'revision', v_cur.revision, 'data', v_cur.data,
      'updated_at', v_cur.updated_at, 'device_id', v_cur.device_id);
  else
    v_rev := v_cur.revision + 1;
    update public.projects
       set name = left(p_name, 200), data = p_data, revision = v_rev, bpm = (p_data ->> 'bpm')::numeric,
           device_id = p_device, updated_at = now(), deleted_at = null
     where id = p_id;
  end if;

  delete from public.project_assets where project_id = p_id;
  insert into public.project_assets (project_id, owner, asset_id)
  select p_id, v_uid, a from unnest(coalesce(p_asset_ids, '{}')) as a
  on conflict do nothing;

  insert into public.project_revisions (project_id, revision, owner, asset_ids, bpm, track_count, clip_count, schema_version, device_id)
  values (p_id, v_rev, v_uid, coalesce(p_asset_ids, '{}'), (p_data ->> 'bpm')::numeric,
          jsonb_array_length(coalesce(p_data -> 'tracks', '[]'::jsonb)), jsonb_array_length(coalesce(p_data -> 'clips', '[]'::jsonb)),
          coalesce((p_data ->> 'version')::integer, 1), p_device)
  on conflict (project_id, revision) do nothing;

  return jsonb_build_object('status', 'ok', 'revision', v_rev);
end;
$$;

revoke all on function public.save_project(uuid, text, jsonb, integer, text[], text) from public, anon;
grant execute on function public.save_project(uuid, text, jsonb, integer, text[], text) to authenticated;

-- Nightly: keep the newest 50 manifests per project and anything from the last 30 days (Supabase cron).
select cron.schedule(
  '432studio-prune-revision-manifests',
  '41 3 * * *',
  $$
  delete from public.project_revisions r
   where r.created_at < now() - interval '30 days'
     and r.revision <= (select max(x.revision) - 50 from public.project_revisions x where x.project_id = r.project_id);
  $$
);
