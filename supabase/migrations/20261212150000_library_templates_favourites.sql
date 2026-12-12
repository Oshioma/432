-- "My templates" (a whole song kept as a starting point, with its audio) and favourite sounds join library_items.
alter table public.library_items drop constraint if exists library_items_kind_check;
alter table public.library_items add constraint library_items_kind_check
  check (kind in ('kit', 'pattern', 'folder', 'fxpreset', 'template', 'favourite'));
-- a template lists every audio file its song uses
alter table public.library_items drop constraint if exists library_items_asset_ids_check;
alter table public.library_items add constraint library_items_asset_ids_check check (cardinality(asset_ids) <= 1024);
-- a template holds a whole song (notes, automation); everything else stays small
alter table public.library_items drop constraint if exists library_items_data_check;
alter table public.library_items add constraint library_items_data_check
  check (data is null or pg_column_size(data) < case when kind = 'template' then 4194304 else 131072 end);
