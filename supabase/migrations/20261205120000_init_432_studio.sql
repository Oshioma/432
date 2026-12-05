-- 432 Studio: cloud backup schema, row-level security, private audio storage.
-- Every row is owned by one auth user; RLS restricts all access to the owner.

-- ---------------------------------------------------------------- projects
create table if not exists public.projects (
  id          uuid primary key,
  owner       uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name        text not null default 'Untitled song' check (char_length(name) <= 200),
  -- full arrangement: tracks, clips, MIDI notes, mixer, tuning and non-destructive audio edits
  data        jsonb not null check ((data -> 'tuning' ->> 'a4')::numeric = 432),
  revision    integer not null default 1,
  bpm         numeric,
  tuning_a4   numeric not null default 432 check (tuning_a4 = 432),
  device_id   text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz
);
create index if not exists projects_owner_idx on public.projects (owner, updated_at desc);

alter table public.projects enable row level security;
create policy "projects: owner select" on public.projects for select to authenticated using (owner = (select auth.uid()));
create policy "projects: owner insert" on public.projects for insert to authenticated with check (owner = (select auth.uid()));
create policy "projects: owner update" on public.projects for update to authenticated using (owner = (select auth.uid())) with check (owner = (select auth.uid()));
create policy "projects: owner delete" on public.projects for delete to authenticated using (owner = (select auth.uid()));

-- ---------------------------------------------------------------- audio assets (originals)
-- id = SHA-256 of the original file bytes, so each original is uploaded once per account.
create table if not exists public.audio_assets (
  owner        uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id           text not null check (id ~ '^[0-9a-f]{64}$'),
  name         text check (char_length(name) <= 300),
  mime         text,
  size         bigint,
  duration     double precision,
  sample_rate  integer,
  channels     integer,
  created_at   timestamptz not null default now(),
  primary key (owner, id)
);
alter table public.audio_assets enable row level security;
create policy "assets: owner select" on public.audio_assets for select to authenticated using (owner = (select auth.uid()));
create policy "assets: owner insert" on public.audio_assets for insert to authenticated with check (owner = (select auth.uid()));
create policy "assets: owner update" on public.audio_assets for update to authenticated using (owner = (select auth.uid())) with check (owner = (select auth.uid()));
create policy "assets: owner delete" on public.audio_assets for delete to authenticated using (owner = (select auth.uid()));

-- which originals a project revision references
create table if not exists public.project_assets (
  project_id  uuid not null references public.projects (id) on delete cascade,
  owner       uuid not null default auth.uid(),
  asset_id    text not null,
  primary key (project_id, asset_id),
  foreign key (owner, asset_id) references public.audio_assets (owner, id) on delete restrict
);
create index if not exists project_assets_owner_idx on public.project_assets (owner, asset_id);
alter table public.project_assets enable row level security;
create policy "project_assets: owner select" on public.project_assets for select to authenticated using (owner = (select auth.uid()));
create policy "project_assets: owner insert" on public.project_assets for insert to authenticated with check (owner = (select auth.uid()));
create policy "project_assets: owner delete" on public.project_assets for delete to authenticated using (owner = (select auth.uid()));

-- ---------------------------------------------------------------- private storage bucket
insert into storage.buckets (id, name, public, file_size_limit)
values ('audio', 'audio', false, 52428800)
on conflict (id) do update set public = false;

-- objects live at audio/<user id>/<sha256>
create policy "audio: owner read" on storage.objects for select to authenticated
  using (bucket_id = 'audio' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "audio: owner upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'audio' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "audio: owner update" on storage.objects for update to authenticated
  using (bucket_id = 'audio' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'audio' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "audio: owner delete" on storage.objects for delete to authenticated
  using (bucket_id = 'audio' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- ---------------------------------------------------------------- save with optimistic concurrency
-- A revision is only accepted when every referenced original exists in storage for this user,
-- so "Backed up" always means the audio is there too. Runs as the caller (RLS applies).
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

  return jsonb_build_object('status', 'ok', 'revision', v_rev);
end;
$$;

revoke all on function public.save_project(uuid, text, jsonb, integer, text[], text) from public, anon;
grant execute on function public.save_project(uuid, text, jsonb, integer, text[], text) to authenticated;
