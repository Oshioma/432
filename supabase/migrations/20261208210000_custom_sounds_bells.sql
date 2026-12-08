-- 432 Studio: your own Bells sounds (the Custom chip of the new Bells instrument) back up like every other family.
alter table public.custom_sounds drop constraint if exists custom_sounds_family_check;
alter table public.custom_sounds add constraint custom_sounds_family_check check (family in ('kick', 'snare', 'clap', 'hat', 'openhat', 'shaker', 'tom', 'bass808', 'synthbass', 'keys', 'synthpad', 'bells'));
