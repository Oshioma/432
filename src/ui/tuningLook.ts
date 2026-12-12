import type { SimpleTuning } from '../core/tuningStatus';
export { clipTuning } from '../core/tuningStatus';

/** How each tuning status looks everywhere: an icon and words, never colour alone. */
export const TUNING_LOOK: Record<SimpleTuning, { icon: string; short: string; long: string; cls: string }> = {
  aligned: { icon: '✓', short: '432', long: 'Aligned to 432 Hz — labelled as tuned to 432', cls: 'tt-ok' },
  converted: { icon: '⇄', short: '440→432', long: 'Converted to 432 Hz — pitch-shifted from 440, duration kept, original preserved', cls: 'tt-conv' },
  convert: { icon: '!', short: '440 · convert', long: 'Labelled 440 Hz and playing unconverted — click to convert to 432 (duration kept, original preserved)', cls: 'tt-warn' },
  unverified: { icon: '?', short: 'unverified', long: 'Tuning unverified — its source tuning is not known. Select the clip and use Analyse pitch, or set its source tuning.', cls: 'tt-unk' },
  unpitched: { icon: '◌', short: 'unpitched', long: 'Unpitched audio — no musical note, so it needs no tuning', cls: 'tt-none' },
};
