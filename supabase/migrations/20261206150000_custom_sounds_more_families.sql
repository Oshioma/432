-- Custom sounds: claps, closed hats and open hats join kicks and snares.
alter table public.custom_sounds drop constraint if exists custom_sounds_family_check;
alter table public.custom_sounds add constraint custom_sounds_family_check check (family in ('kick', 'snare', 'clap', 'hat', 'openhat'));
