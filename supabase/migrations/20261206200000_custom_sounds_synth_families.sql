-- Custom sounds: the Bass, Keys and Pad synth libraries get Custom slots too (data holds the synth settings).
alter table public.custom_sounds drop constraint if exists custom_sounds_family_check;
alter table public.custom_sounds add constraint custom_sounds_family_check check (family in ('kick', 'snare', 'clap', 'hat', 'openhat', 'shaker', 'tom', 'bass808', 'synthbass', 'keys', 'synthpad'));
