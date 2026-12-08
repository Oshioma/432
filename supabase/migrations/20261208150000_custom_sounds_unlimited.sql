-- Custom sounds: no more 9-per-family limit (slots are numbered from 0; a removed slot is reused by the next save).
alter table public.custom_sounds drop constraint if exists custom_sounds_slot_check;
alter table public.custom_sounds add constraint custom_sounds_slot_check check (slot between 0 and 9999);
