-- Custom sounds: shakers, toms and 808 basses join the drum families.
alter table public.custom_sounds drop constraint if exists custom_sounds_family_check;
alter table public.custom_sounds add constraint custom_sounds_family_check check (family in ('kick', 'snare', 'clap', 'hat', 'openhat', 'shaker', 'tom', 'bass808'));
