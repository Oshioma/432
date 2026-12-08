-- 432 Studio: song folders (“My songs” tree) are library items too: kind 'folder', data = { songs: [project ids] }.
-- They sync like kits and patterns (newest change wins per folder; a delete is a tombstone, purged by the nightly cron).
alter table public.library_items drop constraint if exists library_items_kind_check;
alter table public.library_items add constraint library_items_kind_check check (kind in ('kit', 'pattern', 'folder'));
