-- Effects-tab presets saved by the user join kits, patterns and song folders in library_items.
alter table public.library_items drop constraint if exists library_items_kind_check;
alter table public.library_items add constraint library_items_kind_check check (kind in ('kit', 'pattern', 'folder', 'fxpreset'));
