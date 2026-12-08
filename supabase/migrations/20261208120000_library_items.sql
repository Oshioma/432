-- 432 Studio: the user's own saved drum kits and drum patterns (“My kits”, “My patterns”), synced across devices.
-- One row per item; data = null means it was deleted (a tombstone, so the delete syncs to other devices too).
-- Conflicts merge per item: the newest updated_at wins. asset_ids lists the uploaded samples a kit uses
-- (audio_assets are never deleted by the app, so they stay available).
create table if not exists public.library_items (
  owner       uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id          uuid not null,
  kind        text not null check (kind in ('kit', 'pattern')),
  name        text not null check (char_length(name) between 1 and 40),
  data        jsonb check (data is null or pg_column_size(data) < 131072),
  asset_ids   text[] not null default '{}' check (cardinality(asset_ids) <= 64),
  updated_at  timestamptz not null default now(),
  primary key (owner, id)
);
alter table public.library_items enable row level security;
create policy "library_items: owner select" on public.library_items for select to authenticated using (owner = (select auth.uid()));
create policy "library_items: owner insert" on public.library_items for insert to authenticated with check (owner = (select auth.uid()));
create policy "library_items: owner update" on public.library_items for update to authenticated using (owner = (select auth.uid())) with check (owner = (select auth.uid()));
create policy "library_items: owner delete" on public.library_items for delete to authenticated using (owner = (select auth.uid()));

-- Nightly (Supabase cron): tombstones older than 90 days have reached every device; remove them.
select cron.schedule(
  'purge-library-tombstones',
  '17 3 * * *',
  $$delete from public.library_items where data is null and updated_at < now() - interval '90 days'$$
);
