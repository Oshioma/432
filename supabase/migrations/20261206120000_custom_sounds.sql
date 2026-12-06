-- 432 Studio: the user's own pad sounds (the “Custom” chip for kicks and snares), synced across their devices.
-- One row per (owner, family, slot); data = null means the slot was cleared (kept as a tombstone so the clear syncs too).
-- Conflicts merge per slot: the newest updated_at wins.
create table if not exists public.custom_sounds (
  owner       uuid not null default auth.uid() references auth.users (id) on delete cascade,
  family      text not null check (family in ('kick', 'snare')),
  slot        smallint not null check (slot between 0 and 8),
  data        jsonb check (data is null or pg_column_size(data) < 16384),
  -- a sample-based sound references one of the user's uploaded originals (kept even if projects are deleted)
  asset_id    text,
  updated_at  timestamptz not null default now(),
  primary key (owner, family, slot),
  foreign key (owner, asset_id) references public.audio_assets (owner, id) on delete restrict
);
alter table public.custom_sounds enable row level security;
create policy "custom_sounds: owner select" on public.custom_sounds for select to authenticated using (owner = (select auth.uid()));
create policy "custom_sounds: owner insert" on public.custom_sounds for insert to authenticated with check (owner = (select auth.uid()));
create policy "custom_sounds: owner update" on public.custom_sounds for update to authenticated using (owner = (select auth.uid())) with check (owner = (select auth.uid()));
create policy "custom_sounds: owner delete" on public.custom_sounds for delete to authenticated using (owner = (select auth.uid()));
