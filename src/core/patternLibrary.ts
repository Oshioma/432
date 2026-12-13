import type { SavedPattern, PatternRow } from '../store/library';
import type { SoundFamily } from './padSounds';

/**
 * Built-in drum patterns (the Patterns menu on the Drums page), one bar of 16 steps each, grouped by genre.
 * They load into any kit the same way your own patterns do: each row goes to the drum of that type (kick, snare…),
 * then by name, then by position. Written grooves, not copies of any record. Each has a suggested tempo; loading a
 * pattern never changes the song's tempo.
 *
 * Step notation: X = full hit, x = half, g = ghost (a quarter), . = rest.
 */
export interface BuiltinPattern { id: string; genre: string; name: string; desc: string; bpm: number; pattern: SavedPattern }

const ROWS: Record<string, [SoundFamily, string, number]> = {
  kick: ['kick', 'Kick', 0], snare: ['snare', 'Snare', 1], clap: ['clap', 'Clap', 2], hat: ['hat', 'Closed Hat', 3],
  open: ['openhat', 'Open Hat', 4], shaker: ['shaker', 'Shaker', 5], tom: ['tom', 'Tom', 6], sub: ['bass808', '808', 7],
};
const LEVEL: Record<string, number> = { X: 1, x: 0.5, g: 0.25, '.': 0 };
type Drums = Partial<Record<keyof typeof ROWS, string>>;

function pat(genre: string, name: string, desc: string, bpm: number, swing: number, drums: Drums): BuiltinPattern {
  const rows: PatternRow[] = Object.entries(drums).map(([k, s]) => {
    if (s!.length !== 16 || /[^Xxg.]/.test(s!)) throw new Error(`pattern “${name}” ${k}: 16 steps of X x g .`);
    const [role, rowName, index] = ROWS[k];
    return { role, name: rowName, index, steps: [...s!].map((c) => LEVEL[c]) };
  });
  return { id: `builtin:${genre}/${name}`, genre, name, desc, bpm, pattern: { rows, ...(swing ? { swing } : {}) } };
}

export const BUILTIN_PATTERNS: BuiltinPattern[] = [
  // ---- Reggae: the snare row is the rim / cross-stick on the Reggae kits
  pat('Reggae', 'One Drop', 'kick and rim together on beat 3 only, beat 1 left empty', 74, 0.35, {
    kick: '........X.......', snare: '........X.......', hat: 'x.X.x.X.x.X.x.X.' }),
  pat('Reggae', 'Steppers', 'kick on every beat, rim on 3: militant, driving dub', 76, 0.2, {
    kick: 'X...X...X...X...', snare: '........X.......', hat: 'g.X.g.X.g.X.g.X.', open: '..............X.' }),
  pat('Reggae', 'Rockers', 'kick on 1 and 3, rim on 3, the hat “chick-a” pushing every off-beat', 78, 0.3, {
    kick: 'X.......X.......', snare: '........X.......', hat: '..Xg..Xg..Xg..Xg', shaker: 'g.x.g.x.g.x.g.x.' }),
  pat('Reggae', 'Rub-a-Dub', 'early-80s dancehall bounce with a tom roll into the next bar', 72, 0.4, {
    kick: 'X.....X.X.......', snare: '....X.......X...', hat: 'X.x.X.x.X.x.X.x.', tom: '.............XX.' }),
  pat('Reggae', 'Lion Heartbeat', 'made here: a Nyabinghi heartbeat on the tom under a one drop, with a dub sub', 70, 0.4, {
    kick: '........X.......', snare: '........X......g', tom: 'X.....X.X.....X.', shaker: 'g.x.g.x.g.x.g.x.', open: '......x.......x.', sub: 'X.........X.....' }),
  pat('Reggae', 'Dancehall', '90s dancehall: a steady kick under the 3+3+2 snare (the dembow feel)', 96, 0.1, {
    kick: 'X...X...X...X...', snare: '...X..X....X..X.', hat: 'x.x.x.x.x.x.x.x.' }),
  pat('Reggae', 'Ska', 'Jamaican ska: off-beat hats skanking over a walking kick, snare on 2 and 4', 150, 0, {
    kick: 'X.......X.......', snare: '....X.......X...', hat: '..X...X...X...X.', shaker: 'g.g.g.g.g.g.g.g.' }),
  pat('Reggae', 'Lovers Rock', 'sweet London reggae: a soft one drop with gentle 16th hats', 68, 0.4, {
    kick: '........X.......', snare: '........x.....g.', hat: 'x.xgx.xgx.xgx.xg', shaker: 'g.g.g.g.g.g.g.g.' }),
  pat('Reggae', 'Digital Riddim', 'mid-80s computer riddim: drum-machine kick and snare with a bouncing sub', 92, 0, {
    kick: 'X.....X...X.....', snare: '....X.......X...', hat: 'XxXxXxXxXxXxXxXx', sub: 'X.....X...X..X..' }),
  pat('Reggae', 'Rocksteady', 'late-60s rocksteady: slower than ska, kick and rim on 3, off-beat hat skank', 80, 0.25, {
    kick: '........X.......', snare: '....x...X.......', hat: '..X...X...X...X.' }),
  pat('Reggae', 'Flying Cymbal', '70s flyers: the open hat lifts on every off-beat over a one drop', 76, 0.3, {
    kick: '........X.......', snare: '........X.......', open: '..X...X...X...X.', hat: 'x...x...x...x...' }),
  pat('Reggae', 'Early Reggae', 'skinhead reggae: brisk, bouncy kick on every beat and a rim on 2 and 4', 96, 0.2, {
    kick: 'X...X...X...X...', snare: '....X.......X...', hat: 'x.X.x.X.x.X.x.X.' }),
  pat('Reggae', 'Militant Steppers', 'hard steppers with rolling rim and a tom drop at the end of the bar', 78, 0.15, {
    kick: 'X...X...X...X...', snare: '..g.....X.g.....', hat: 'g.X.g.X.g.X.g.X.', tom: '............x.XX' }),
  pat('Reggae', 'Ragga', 'early-90s ragga: drum-machine kick, snappy snare, bouncing sub', 98, 0.05, {
    kick: 'X..X..X.X..X..X.', snare: '....X.......X...', hat: 'x.x.x.x.x.x.x.x.', sub: 'X..X..X.X..X..X.' }),
  // ---- Dub: space for the echo — the rim, the open hat and the tom drops are what the delay throws back
  pat('Dub', 'Classic Dub', 'stripped-back dub: a one drop with space, open-hat splashes and a tom drop for the echo to catch', 70, 0.35, {
    kick: '........X.......', snare: '........X.......', open: '......X.......x.', tom: '............g.xX', sub: 'X.......X.......' }),
  pat('Dub', 'Roots Dub', 'deep and slow: a one drop, a soft shaker and a walking sub', 66, 0.4, {
    kick: '........X.......', snare: '........X.......', shaker: 'g.g.g.g.g.g.g.g.', open: '..x.......x.....', sub: 'X.....X...X.....' }),
  pat('Dub', 'Rockers Dub', 'rockers kick on 1 and 3 with off-beat hats and a tom fill to send into the echo', 76, 0.3, {
    kick: 'X.......X.......', snare: '........X......g', hat: '..x...x...x...x.', tom: '..........g.x.X.' }),
  pat('Dub', 'Dubwise Rim', 'rim shots placed for the delay: a pickup, the drop, an answer at the end', 72, 0.35, {
    kick: '........X.......', snare: '...g....X..g...x', hat: 'x...x...x...x...', tom: '..............XX' }),
  pat('Dub', 'Echo Chamber', 'almost empty on purpose: one tom, one splash, the drop — let the echo fill it', 68, 0.4, {
    kick: '........X.......', snare: '........X.....xg', open: '......x.........', tom: 'X...............', shaker: '..g...g...g...g.' }),
  pat('Dub', 'Digital Dub', '80s drum-machine dub: machine kick, rim on 3 and a bouncing sub', 88, 0, {
    kick: 'X.....X...X.....', snare: '........X.......', hat: 'x.x.x.x.x.x.x.x.', sub: 'X..X..X...X..X..', open: '.......x........' }),
  pat('Dub', 'UK Steppers Dub', 'UK sound-system steppers: kick on every beat, rim on 3, heavy sub', 140, 0, {
    kick: 'X...X...X...X...', snare: '........X.......', hat: '..X...X...X...X.', open: '..............x.', sub: 'X.......X.......' }),
  pat('Dub', 'Dubstep', 'early half-time dubstep: snare on 3, sparse kick and a wobbling sub', 140, 0, {
    kick: 'X.........X.....', snare: '........X.......', hat: '..x...x...x...x.', sub: 'X.....x.....X...' }),
  // ---- Hip hop
  pat('Hip Hop', 'Boom Bap', 'dusty kick and a hard snare on 2 and 4, swung hats', 90, 0.45, {
    kick: 'X.....X..XX.....', snare: '....X.......X...', hat: 'X.X.X.X.X.X.X.X.', open: '..............x.' }),
  pat('Hip Hop', 'Lo-fi Lazy', 'late, soft and swung: study-beat feel', 82, 0.6, {
    kick: 'X.......X.x.....', snare: '....X..g....X...', hat: 'x.xgx.x.x.xgx.x.', shaker: 'g.g.g.g.g.g.g.g.' }),
  pat('Hip Hop', 'Trap', 'half-time clap on 3, rolling hats, 808 doubling the kick', 140, 0, {
    kick: 'X......X..X.....', clap: '........X.......', hat: 'XxXxXxXxXXXXXxXx', sub: 'X......X..X.....' }),
  pat('Hip Hop', 'Drill', 'skippy triplet-feel hats, sliding 808, late snares', 142, 0, {
    kick: 'X..........X..X.', snare: '........X......X', hat: 'X..X..X.X..X..X.', sub: 'X.....X....X....' }),
  pat('Hip Hop', 'West Coast', 'laid-back funk bounce, clap on 2 and 4, busy hats', 92, 0.2, {
    kick: 'X..X......X.....', clap: '....X.......X...', hat: 'XxXxXxXxXxXxXxXx' }),
  pat('Hip Hop', 'Old School Break', '80s drum-machine break: big kick and snare, straight hats', 100, 0.1, {
    kick: 'X.........X.X...', snare: '....X.......X...', hat: 'X.X.X.X.X.X.X.X.', open: '.......x........' }),
  pat('Hip Hop', 'G-Funk', '90s West Coast glide: smooth swung hats, clap, deep sub', 94, 0.3, {
    kick: 'X......X..X.....', clap: '....X.......X...', hat: 'xgxgxgxgxgxgxgxg', shaker: 'g.x.g.x.g.x.g.x.', sub: 'X......X..X.....' }),
  pat('Hip Hop', 'Jazzy Hop', 'boom bap with a jazz ride and a ghosted snare', 88, 0.5, {
    kick: 'X.......X.X.....', snare: '....X......gX...', open: 'X...x...X...x...', hat: '....g.......g...' }),
  pat('Hip Hop', 'Phonk', 'Memphis-style half-time: hard clap on 3, chattering hats, sliding 808', 140, 0, {
    kick: 'X.........X.....', clap: '........X.......', hat: 'X.XXX.XXX.XXX.XX', sub: 'X.....X...X.....' }),
  pat('Hip Hop', 'Golden Era', 'early-90s New York: chunky kick, cracking snare, swung sixteenth hats', 93, 0.5, {
    kick: 'X..X....X.X.....', snare: '....X.......X..g', hat: 'XxXxXxXxXxXxXxXx' }),
  pat('Hip Hop', 'Dirty South', 'Southern bounce: booming 808 kick and claps on 2 and 4', 76, 0.1, {
    kick: 'X.....X...X..X..', clap: '....X.......X...', hat: 'x.x.x.x.x.x.x.x.', sub: 'X.....X...X..X..' }),
  pat('Hip Hop', 'Crunk', 'loud and stomping: double claps and a bass-heavy kick', 78, 0, {
    kick: 'X.X.....X.X.....', clap: '....X.......X.X.', hat: 'X...X...X...X...', sub: 'X.X.....X.X.....' }),
  pat('Hip Hop', 'Chopped & Screwed', 'slowed right down: heavy, syrupy, half-time', 66, 0.2, {
    kick: 'X.......X..X....', snare: '........X.......', hat: 'x.x.x.x.x.x.x.x.', sub: 'X.......X..X....' }),
  pat('Hip Hop', 'Underground', 'gritty boom bap with an off-kilter kick and rim ticks', 88, 0.55, {
    kick: 'X......X.XX...X.', snare: '....X.......X...', hat: 'X.X.X.X.X.X.X.X.', shaker: '.x.x.x.x.x.x.x.x' }),
  pat('Hip Hop', 'Boom Bap Head Nod', 'boom bap with a lazy double kick and an open hat closing the bar', 89, 0.5, {
    kick: 'X......XX.X.....', snare: '....X.......X...', hat: 'X.XgX.X.X.XgX.X.', open: '..............X.' }),
  pat('Hip Hop', 'Boom Bap Dusty', 'sparse and crunchy: kick on 1, a late ghost before the 4', 87, 0.55, {
    kick: 'X.........X.....', snare: '....X......gX...', hat: 'x.x.x.x.x.x.x.x.', shaker: '.g.g.g.g.g.g.g.g' }),
  pat('Hip Hop', 'Lo-fi Rainy Day', 'soft kick, rim-like ghost notes and a slow shaker', 78, 0.6, {
    kick: 'X......x..X.....', snare: '....x.......x..g', hat: 'g.x.g.x.g.x.g.x.', shaker: 'x.g.x.g.x.g.x.g.' }),
  pat('Hip Hop', 'Lo-fi Tape Loop', 'late kick pushes, wobbly swung hats, snare a hair behind', 84, 0.62, {
    kick: 'X.......X..x....', snare: '....X.......X...', hat: 'xgx.xgx.xgx.xgx.' }),
  pat('Hip Hop', 'Trap Rollout', 'half-time clap with hat rolls into the snare and a gliding 808', 145, 0, {
    kick: 'X.....X...X.....', clap: '........X.......', hat: 'X.X.X.XXX.X.XXXX', sub: 'X.....X...X.....' }),
  pat('Hip Hop', 'Trap Bounce', 'skipping kick, clap on 3, triplet-ish hats and a long 808', 138, 0, {
    kick: 'X..X......X..X..', clap: '........X.......', hat: 'X..X..X.X..X..XX', sub: 'X..X......X.....' }),
  pat('Hip Hop', 'Drill Slide', 'choppy kick, snare on 3 and the last 16th, sliding sub', 144, 0, {
    kick: 'X......X...X....', snare: '........X.....X.', hat: 'X..XX..X..X.X..X', sub: 'X......X...X....' }),
  pat('Hip Hop', 'Drill Night', 'dark and sparse: kicks off the grid, late snares, rim ticks', 140, 0, {
    kick: 'X.........X..X..', snare: '........X......X', hat: 'X...X..XX...X..X', shaker: '..g...g...g...g.', sub: 'X.........X.....' }),
  pat('Hip Hop', 'West Coast Cruise', 'rolling kick, clap on 2 and 4, smooth 16th hats', 90, 0.25, {
    kick: 'X..X..X...X.....', clap: '....X.......X...', hat: 'XgXgXgXgXgXgXgXg', open: '.......x........' }),
  pat('Hip Hop', 'Old School Electro', '80s machine break: kick doubles, snare on 2 and 4, straight hats', 104, 0, {
    kick: 'X.....X.X.......', snare: '....X.......X...', hat: 'X.X.X.X.X.X.X.X.', tom: '..............XX' }),
  pat('Hip Hop', 'G-Funk Lowrider', 'slow glide: clap, swung hats, a sub that walks with the kick', 92, 0.35, {
    kick: 'X.......X.X..X..', clap: '....X.......X...', hat: 'xgxgxgxgxgxgxgxg', sub: 'X.......X.X..X..' }),
  pat('Hip Hop', 'Jazzy Hop Brushes', 'soft ghosted snare all through, ride on the beat, round kick', 86, 0.55, {
    kick: 'X.......X.....X.', snare: 'g.g.X.g.g.g.X.gg', open: 'X...X...X...X...' }),
  pat('Hip Hop', 'Phonk Drift', 'fast cowbell-style hats on the tom, hard clap on 3, 808 slides', 145, 0, {
    kick: 'X.........X.X...', clap: '........X.......', hat: 'X.XXX.XXX.XXX.XX', tom: '..x...x...x...x.', sub: 'X.........X.X...' }),
  pat('Hip Hop', 'Golden Era Jazz Loop', 'chunky kick, cracking snare, open hat lifts on the and', 94, 0.5, {
    kick: 'X..X......X.....', snare: '....X.......X...', hat: 'XxXxXxX.XxXxXxXx', open: '.......X........' }),
  pat('Hip Hop', 'Dirty South Stomp', 'heavy 808 kick pattern with claps and triplet hat skips', 74, 0.1, {
    kick: 'X.X...X...X.X...', clap: '....X.......X...', hat: 'x.x.x.xxx.x.x.xx', sub: 'X.X...X...X.X...' }),
  pat('Hip Hop', 'Crunk Chant', 'stomping kicks, clap stacks on 2, 4 and the and of 4', 80, 0, {
    kick: 'X.X.....X.X..X..', clap: '....X.......X.X.', open: '..X...X...X...X.', sub: 'X.X.....X.X.....' }),
  pat('Hip Hop', 'Screwed Slow Motion', 'half-time and heavy: snare on 3, wide-open hats', 64, 0.25, {
    kick: 'X.........X.....', snare: '........X.......', open: 'X...X...X...X...', sub: 'X.........X.....' }),
  pat('Hip Hop', 'Underground Grit', 'off-kilter kick, rim on the off-beats, dusty shaker', 90, 0.55, {
    kick: 'X.....X..X...X..', snare: '....X.......X..g', hat: 'X.X.X.X.X.X.X.X.', shaker: '.g.g.g.g.g.g.g.g' }),
  pat('Hip Hop', 'Boom Bap Breakbeat', 'break-style kick and snare with a ghosted fill', 95, 0.4, {
    kick: 'X.X.......X.....', snare: '....X..g.g..X...', hat: 'X.X.X.X.X.X.X.X.', open: '......x.........' }),
  pat('Hip Hop', 'Trap Soul', 'slow trap: soft clap on 3, sparse hats, warm 808', 70, 0.15, {
    kick: 'X......X...X....', clap: '........x.......', hat: 'x...x.x.x...x.xx', sub: 'X......X...X....' }),
  // ---- House
  pat('House', 'Classic House', 'four on the floor, clap on 2 and 4, open hat on the off-beats', 124, 0, {
    kick: 'X...X...X...X...', clap: '....X.......X...', hat: 'Xg.gXg.gXg.gXg.g', open: '..X...X...X...X.' }),
  pat('House', 'Deep House', 'soft clap, rim ghosts and a swung shaker', 120, 0.25, {
    kick: 'X...X...X...X...', clap: '....x.......x...', snare: '..........g....g', shaker: 'gxgxgxgxgxgxgxgx', open: '..x...x...x...x.' }),
  pat('House', 'UK Garage', 'two-step: the kick skips beats 2 and 4, heavy swing', 132, 0.6, {
    kick: 'X......X..X.....', snare: '....X.......X...', hat: '..X...X...X...X.', shaker: 'gxgxgxgxgxgxgxgx' }),
  pat('House', 'Disco House', 'four on the floor, snare on 2 and 4, sizzling open hats', 122, 0, {
    kick: 'X...X...X...X...', snare: '....X.......X...', hat: 'Xx.xXx.xXx.xXx.x', open: '..X...X...X...X.' }),
  pat('House', 'Tech House', 'punchy four with shuffled hats, rim ticks and an off-beat bass', 126, 0.1, {
    kick: 'X...X...X...X...', clap: '....X.......X...', hat: 'ggXgggXgggXgggXg', snare: '.......g......g.', sub: '...x...x...x...x' }),
  pat('House', 'Chicago Jack', 'raw drum-machine jack: every 16th on the hat', 124, 0.15, {
    kick: 'X...X...X...X...', clap: '....X.......X...', hat: 'XxXxXxXxXxXxXxXx', open: '..x...x...x...x.', tom: '.......x.......x' }),
  pat('House', 'Afro House', 'four on the floor under polyrhythmic toms and rim', 122, 0.2, {
    kick: 'X...X...X...X...', shaker: 'gxgxgxgxgxgxgxgx', tom: '...x..x....x..x.', snare: '..g...g.g...g...', open: '..x...x...x...x.' }),
  pat('House', 'Acid House', 'late-80s acid: machine four, clap, 16th hats and a squelchy sub line', 124, 0, {
    kick: 'X...X...X...X...', clap: '....X.......X...', hat: 'xxxxxxxxxxxxxxxx', sub: '..X..X.X..X..XX.' }),
  pat('House', 'Soulful House', 'warm and live: shaker, open hats and a clap on 2 and 4', 122, 0.2, {
    kick: 'X...X...X...X...', clap: '....X.......X...', open: '..X...X...X...X.', shaker: 'xxxxxxxxxxxxxxxx' }),
  pat('House', 'Funky House', 'bouncy four with congas on the tom and off-beat hats', 126, 0.15, {
    kick: 'X...X...X...X...', snare: '....X.......X...', open: '..X...X...X...X.', tom: '...x..x....x.x..' }),
  pat('House', 'Progressive House', 'long rolling build: steady four, rim ticks and a driving off-beat bass', 126, 0, {
    kick: 'X...X...X...X...', clap: '....X.......X...', hat: '.g.g.g.g.g.g.g.g', sub: '..X...X...X...X.' }),
  pat('House', 'Ghetto House', 'raw and fast: 16th kicks at the end of the bar and chattering hats', 130, 0, {
    kick: 'X...X...X...X.XX', clap: '....X.......X...', hat: 'XxXxXxXxXxXxXxXx' }),
  pat('House', 'Classic House Jack', 'four on the floor, clap on 2 and 4, a hat on every 16th', 124, 0.05, {
    kick: 'X...X...X...X...', clap: '....X.......X...', hat: 'XxXxXxXxXxXxXxXx', open: '..X...X...X...X.' }),
  pat('House', 'Classic House Piano Era', 'early-90s bounce: clap, off-beat open hat, shaker on the 16ths', 122, 0.1, {
    kick: 'X...X...X...X...', clap: '....X.......X...', open: '..X...X...X...X.', shaker: 'gxgxgxgxgxgxgxgx' }),
  pat('House', 'Deep House Late Night', 'soft clap, rim ghosts before the beat, a slow shaker', 118, 0.3, {
    kick: 'X...X...X...X...', clap: '....x.......x...', snare: '...g.......g...g', shaker: 'g.x.g.x.g.x.g.x.', open: '..x...x...x...x.' }),
  pat('House', 'Deep House Groove', 'muted four with a skipping rim and swung hats', 121, 0.25, {
    kick: 'X...X...X...X...', snare: '......g...g...g.', hat: 'gxgxgxgxgxgxgxgx', clap: '....x.......x...' }),
  pat('House', 'UK Garage Shuffle', 'two-step kick, snare on 2 and 4, shuffled hats and rim', 132, 0.65, {
    kick: 'X.....X...X.....', snare: '....X.......X...', hat: '.xX..xX..xX..xX.', shaker: 'g.g.g.g.g.g.g.g.' }),
  pat('House', 'UK Garage Skippy', 'skipping kick with a pushed snare and swung shaker', 130, 0.6, {
    kick: 'X......X.X......', snare: '....X......XX...', hat: '..X...X...X...X.', shaker: 'gxgxgxgxgxgxgxgx' }),
  pat('House', 'Disco House Strut', 'four on the floor, snare on 2 and 4, open hat on every off-beat', 120, 0, {
    kick: 'X...X...X...X...', snare: '....X.......X...', open: '..X...X...X...X.', hat: 'X.x.X.x.X.x.X.x.' }),
  pat('House', 'Disco House Filtered', 'pumping four with claps, a 16th shaker and a tom lift', 124, 0.05, {
    kick: 'X...X...X...X...', clap: '....X.......X...', shaker: 'xxxxxxxxxxxxxxxx', open: '..X...X...X...X.', tom: '............x.x.' }),
  pat('House', 'Tech House Rolling', 'punchy four, shuffled hats, rim ticks and a rolling bass', 125, 0.12, {
    kick: 'X...X...X...X...', clap: '....X.......X...', hat: 'ggXgggXgggXgggXg', snare: '...g...g...g..g.', sub: '..xx..xx..xx..xx' }),
  pat('House', 'Tech House Minimal', 'stripped down: four, rim on the off-beats, a sparse clap', 127, 0.1, {
    kick: 'X...X...X...X...', clap: '............X...', snare: '..g...g...g...g.', hat: '.g.g.g.g.g.g.g.g' }),
  pat('House', 'Chicago Jack Raw', 'machine jack: kick, clap, 16th hats and tom stabs', 126, 0.15, {
    kick: 'X...X...X...X...', clap: '....X.......X...', hat: 'XxXxXxXxXxXxXxXx', tom: '...x.......x..x.' }),
  pat('House', 'Afro House Ritual', 'four on the floor under rolling toms and a call-and-response rim', 122, 0.2, {
    kick: 'X...X...X...X...', tom: '..x..x..x...x.x.', snare: '.g...g...g..g...', shaker: 'gxgxgxgxgxgxgxgx' }),
  pat('House', 'Afro House Sunset', 'warm four with a polyrhythmic shaker and off-beat open hat', 120, 0.25, {
    kick: 'X...X...X...X...', shaker: 'x.gx.gx.gx.gx.g.', open: '..x...x...x...x.', tom: '......x.......x.' }),
  pat('House', 'Acid House Squelch', 'machine four, clap, 16th hats and a busier sub line', 126, 0, {
    kick: 'X...X...X...X...', clap: '....X.......X...', hat: 'xxxxxxxxxxxxxxxx', sub: 'X.XX..X.X.XX..X.' }),
  pat('House', 'Soulful House Gospel', 'live feel: claps on 2 and 4 with a pickup, open hats, shaker', 124, 0.2, {
    kick: 'X...X...X...X...', clap: '....X.......X..x', open: '..X...X...X...X.', shaker: 'xgxgxgxgxgxgxgxg' }),
  pat('House', 'Funky House Conga', 'bouncy four, congas on the tom, snare and off-beat hats', 126, 0.15, {
    kick: 'X...X...X...X...', snare: '....X.......X...', open: '..X...X...X...X.', tom: '..xx..x...xx.x..' }),
  pat('House', 'Progressive House Drive', 'steady four, off-beat sub, open hat and a clap on 2 and 4', 128, 0, {
    kick: 'X...X...X...X...', clap: '....X.......X...', open: '..x...x...x...x.', sub: '..X...X...X...X.' }),
  pat('House', 'Ghetto House Footwork', 'fast and raw: extra kicks, chattering hats, clap on 2 and 4', 132, 0, {
    kick: 'X..XX...X..XX.X.', clap: '....X.......X...', hat: 'XxXxXxXxXxXxXxXx' }),
  pat('House', 'Garage House', 'swung four with a rim shuffle and a clap on 2 and 4', 124, 0.4, {
    kick: 'X...X...X...X...', clap: '....X.......X...', snare: '.......g.......g', hat: '.xX..xX..xX..xX.' }),
  pat('House', 'Jackin House Swing', 'swung four, clap, 16th hats and an off-beat sub bump', 125, 0.3, {
    kick: 'X...X...X...X...', clap: '....X.......X...', hat: 'xgxgxgxgxgxgxgxg', sub: '...x...x...x..xx' }),
  // ---- Techno
  pat('Techno', 'Driving Techno', 'straight four, off-beat open hat, ticking 16ths', 130, 0, {
    kick: 'X...X...X...X...', clap: '....X.......X...', hat: '.g.g.g.g.g.g.g.g', open: '..X...X...X...X.' }),
  pat('Techno', 'Minimal', 'sparse clicks and toms around the kick', 126, 0, {
    kick: 'X...X...X...X...', hat: '.x.g.x.g.x.g.x.g', clap: '............x...', tom: '......x.......x.', snare: '...g......g.....' }),
  pat('Techno', 'Industrial', 'pounding kick with a double at the end, relentless hats', 135, 0, {
    kick: 'X...X...X...X.X.', clap: '....X.......X...', hat: 'xgxgxgxgxgxgxgxg', tom: '..g...g...g...g.' }),
  pat('Techno', 'Rolling', 'four on the floor with a rolling off-beat sub', 128, 0, {
    kick: 'X...X...X...X...', sub: '..xx..xx..xx..xx', open: '..X...X...X...X.', shaker: 'gggggggggggggggg' }),
  pat('Techno', 'Detroit', 'soulful machine groove: four, clap and ticking 16ths', 128, 0.1, {
    kick: 'X...X...X...X...', clap: '....X.......X...', hat: 'xgxgxgxgxgxgxgxg', open: '..x...x...x...x.', snare: '.............g.g' }),
  pat('Techno', 'Acid', 'four on the floor with a busy, squelchy 808 line underneath', 132, 0, {
    kick: 'X...X...X...X...', hat: '.x.x.x.x.x.x.x.x', clap: '....X.......X...', sub: 'x.x.xx.xx.x.xx.x' }),
  pat('Techno', 'Hard Techno', 'fast and hard: pounding four, every 16th, rumbling toms', 150, 0, {
    kick: 'X...X...X...X...', clap: '....X.......X...', hat: 'XxXxXxXxXxXxXxXx', open: '..X...X...X...X.', tom: 'x..x..x..x..x...' }),
  pat('Techno', 'Dub Techno', 'deep and hazy: soft four, off-beat chords left to the echo, rim on the off-beat', 120, 0, {
    kick: 'X...X...X...X...', snare: '......x.......x.', hat: '..x...x...x...x.' }),
  pat('Techno', 'Peak Time', 'big-room techno: pounding four, clap, rumbling sub and 16th hats', 132, 0, {
    kick: 'X...X...X...X...', clap: '....X.......X...', hat: 'xxxxxxxxxxxxxxxx', open: '..X...X...X...X.', sub: '.XX..XX..XX..XX.' }),
  pat('Techno', 'Hypnotic', 'trance-inducing loop of toms and ticks around a steady kick', 128, 0, {
    kick: 'X...X...X...X...', tom: '..x..x....x..x..', hat: '.g.g.g.g.g.g.g.g', shaker: 'x.x.x.x.x.x.x.x.' }),
  pat('Techno', 'Broken Techno', 'the kick breaks the four: syncopated and rolling', 130, 0, {
    kick: 'X..X..X...X..X..', clap: '....X.......X...', hat: '.g.g.g.g.g.g.g.g', open: '..X.......X.....' }),
  pat('Techno', 'Melodic Techno', 'emotional and wide: soft four, shaker and an open hat on the off-beats', 122, 0, {
    kick: 'X...X...X...X...', snare: '....x.......x...', shaker: 'x.xxx.xxx.xxx.xx', open: '..X...X...X...X.' }),
  pat('Techno', 'Driving Techno Tunnel', 'straight four, off-beat open hat, a 16th hat and a rim ghost before each bar', 132, 0, {
    kick: 'X...X...X...X...', clap: '....X.......X...', hat: 'xgxgxgxgxgxgxgxg', open: '..X...X...X...X.', snare: '...............g' }),
  pat('Techno', 'Driving Techno Pulse', 'pounding four with an off-beat sub pulse and ticking hats', 130, 0, {
    kick: 'X...X...X...X...', hat: '.x.x.x.x.x.x.x.x', open: '..X...X...X...X.', sub: '..x...x...x...x.' }),
  pat('Techno', 'Minimal Click', 'tiny rim clicks and a single clap around a dry kick', 125, 0, {
    kick: 'X...X...X...X...', snare: '.g...g.g..g...g.', hat: '..g...g...g...g.', clap: '............x...' }),
  pat('Techno', 'Minimal Groove', 'swung minimal: shaker, tom blips and a sparse clap', 124, 0.15, {
    kick: 'X...X...X...X...', shaker: 'gxgxgxgxgxgxgxgx', tom: '.......x......x.', clap: '....x.......x...' }),
  pat('Techno', 'Industrial Grind', 'heavy four with a doubled kick, metallic toms and every 16th', 138, 0, {
    kick: 'X...X..XX...X.X.', clap: '....X.......X...', hat: 'XxXxXxXxXxXxXxXx', tom: '.x...x...x...x..' }),
  pat('Techno', 'Industrial Factory', 'clanking machine loop: kick, rim hits and a rumbling sub', 134, 0, {
    kick: 'X...X...X...X...', snare: '..x..x....x..x..', hat: 'xgxgxgxgxgxgxgxg', sub: '.xx..xx..xx..xx.' }),
  pat('Techno', 'Rolling Warehouse', 'four on the floor with a busy rolling sub and shaker', 129, 0, {
    kick: 'X...X...X...X...', sub: '.xxx.xxx.xxx.xxx', open: '..X...X...X...X.', shaker: 'xgxgxgxgxgxgxgxg' }),
  pat('Techno', 'Detroit Strings Era', 'soulful machine groove: clap, 16th hats and tom answers', 127, 0.1, {
    kick: 'X...X...X...X...', clap: '....X.......X...', hat: 'xgxgxgxgxgxgxgxg', tom: '..........x..x..', open: '..x...x...x...x.' }),
  pat('Techno', 'Detroit Electro Tech', 'four on the floor with an electro snare skip and swung hats', 128, 0.15, {
    kick: 'X...X...X...X...', snare: '....X......xX...', hat: 'x.xgx.xgx.xgx.xg', open: '..x...x...x...x.' }),
  pat('Techno', 'Acid Techno Rave', 'fast four with a restless sub line and clap on 2 and 4', 138, 0, {
    kick: 'X...X...X...X...', clap: '....X.......X...', hat: '.x.x.x.x.x.x.x.x', sub: 'xx.x.xx.x.xx.xx.' }),
  pat('Techno', 'Hard Techno Stomp', 'fast and hard: pounding kick, every 16th, open hats, rolling toms', 152, 0, {
    kick: 'X...X...X...X..X', clap: '....X.......X...', hat: 'XxXxXxXxXxXxXxXx', open: '..X...X...X...X.', tom: '..xx..xx..xx..xx' }),
  pat('Techno', 'Hard Techno Rumble', 'pounding four over a rumbling off-beat sub and rim', 148, 0, {
    kick: 'X...X...X...X...', sub: '.xxx.xxx.xxx.xxx', snare: '..x...x...x...x.', hat: 'xxxxxxxxxxxxxxxx' }),
  pat('Techno', 'Dub Techno Fog', 'deep and hazy: soft four, rim on the off-beat, a ghostly shaker', 118, 0, {
    kick: 'X...X...X...X...', snare: '......x.......x.', shaker: 'g.g.g.g.g.g.g.g.', hat: '..x...x...x...x.' }),
  pat('Techno', 'Dub Techno Chord Space', 'soft four with wide space left for echoing chords', 122, 0, {
    kick: 'X...X...X...X...', snare: '..........x.....', open: '..x...x...x...x.' }),
  pat('Techno', 'Peak Time Anthem', 'big-room four, clap, 16th hats, open hat and a driving sub', 133, 0, {
    kick: 'X...X...X...X...', clap: '....X.......X...', hat: 'xxxxxxxxxxxxxxxx', open: '..X...X...X...X.', sub: '..XX..XX..XX..XX' }),
  pat('Techno', 'Hypnotic Loop', 'steady four under a cycling tom and rim figure', 128, 0, {
    kick: 'X...X...X...X...', tom: '..x...x..x...x..', snare: '.....g.....g....', hat: '.g.g.g.g.g.g.g.g' }),
  pat('Techno', 'Broken Techno Skip', 'the kick skips beats under a steady clap and hats', 131, 0, {
    kick: 'X.X...X..X..X...', clap: '....X.......X...', hat: 'xgxgxgxgxgxgxgxg', open: '......X.......X.' }),
  pat('Techno', 'Melodic Techno Drift', 'soft four, shaker figure and open hats for wide melodies', 123, 0, {
    kick: 'X...X...X...X...', snare: '....x.......x...', shaker: 'x.x.xxx.x.x.xxx.', open: '..X...X...X...X.', tom: '..............x.' }),
  pat('Techno', 'Raw Techno', 'gritty and dry: four, clap, rim ticks on the off-beats', 134, 0, {
    kick: 'X...X...X...X...', clap: '....X.......X...', snare: '..g...g...g...g.', hat: 'X.x.X.x.X.x.X.x.' }),
  pat('Techno', 'Tribal Techno', 'four on the floor under rolling toms and a busy shaker', 130, 0.1, {
    kick: 'X...X...X...X...', tom: 'x..x.x..x..x.x..', shaker: 'xxxxxxxxxxxxxxxx', open: '..x...x...x...x.' }),
  // ---- R&B
  pat('R&B', 'New Jack Swing', 'swung, punchy and busy: late-80s R&B', 108, 0.65, {
    kick: 'X..X..X...X..X..', snare: '....X.......X...', clap: '....X.......X...', hat: 'XxXxXxXxXxXxXxXx' }),
  pat('R&B', 'Neo-Soul', 'lazy, behind-the-beat, ghost snares everywhere', 84, 0.7, {
    kick: 'X......X..X.....', snare: '....X..g.g..X..g', hat: 'x.xgx.xgx.xgx.xg' }),
  pat('R&B', 'Slow Jam', 'slow and roomy, one open hat to breathe', 66, 0.4, {
    kick: 'X.......X.x.....', snare: '....X.......X...', open: '.............x..', shaker: 'g.g.g.g.g.g.g.g.' }),
  pat('R&B', 'Modern R&B', 'half-time clap with trap hats and an 808', 70, 0.3, {
    kick: 'X......X..X.....', clap: '....X.......X...', hat: 'X.X.XxXxX.X.XXXX', sub: 'X......X..X.....' }),
  pat('R&B', '90s R&B', 'smooth swung 90s groove, the kick pushing ahead of beat 3', 92, 0.4, {
    kick: 'X..X......X.....', snare: '....X.......X...', hat: 'x.xxx.xxx.xxx.xx', shaker: 'g.g.g.g.g.g.g.g.' }),
  pat('R&B', 'Quiet Storm', 'late-night soft groove: gentle snare, brushed shaker', 72, 0.35, {
    kick: 'X.......x.......', snare: '....x.......x...', shaker: 'gxgxgxgxgxgxgxgx', open: '..............g.' }),
  pat('R&B', 'Alt R&B', 'moody half-time with gaps in the hats and a broken kick', 76, 0.25, {
    kick: 'X..X.....X..X...', clap: '........X.......', snare: '...g.......g...g', hat: 'X.Xx..X.X.Xx..X.', sub: 'X..X.....X......' }),
  pat('R&B', 'New Jack Swing Party', 'swung and punchy: double kicks, snare on 2 and 4, busy 16th hats', 106, 0.65, {
    kick: 'X..X..X...X..X..', snare: '....X.......X...', hat: 'XxXxXxXxXxXxXxXx', clap: '....X.......X...' }),
  pat('R&B', 'New Jack Swing Bounce', 'late-80s bounce with a clap pickup and an open hat', 110, 0.6, {
    kick: 'X.X...X...X.....', snare: '....X.......X..x', hat: 'X.xxX.xxX.xxX.xx', open: '......x.........' }),
  pat('R&B', 'Neo-Soul Pocket', 'behind the beat: ghost snares all round, soft kick pushes', 82, 0.7, {
    kick: 'X......X..X.....', snare: '..g.X.g...g.X.gg', hat: 'x.xgx.xgx.xgx.xg' }),
  pat('R&B', 'Neo-Soul Sunday', 'lazy groove with a rim-like ghost and a swung shaker', 86, 0.7, {
    kick: 'X.........X..x..', snare: '....X..g....X...', shaker: 'gxgxgxgxgxgxgxgx', open: '..............x.' }),
  pat('R&B', 'Slow Jam Candlelight', 'slow and roomy: one kick push, soft snare, open hat to breathe', 64, 0.4, {
    kick: 'X.......X.x.....', snare: '....x.......x...', hat: 'x.x.x.x.x.x.x.x.', open: '.......x........' }),
  pat('R&B', 'Slow Jam Ballad', 'ballad feel: sparse kick, gentle snare and a shaker', 68, 0.35, {
    kick: 'X.........X.....', snare: '....x.......x...', shaker: 'g.x.g.x.g.x.g.x.' }),
  pat('R&B', 'Modern R&B Glide', 'half-time clap, trap hats with rolls and a gliding 808', 72, 0.3, {
    kick: 'X......X..X.....', clap: '........X.......', hat: 'x.x.x.xxx.x.x.xx', sub: 'X......X..X.....' }),
  pat('R&B', 'Modern R&B Late Night', 'spacious half-time: clap on 3, sparse hats, deep 808', 68, 0.25, {
    kick: 'X.........X..X..', clap: '........x.......', hat: 'x...x.x.x...x...', sub: 'X.........X..X..' }),
  pat('R&B', '90s R&B Smooth', 'smooth swung groove with a pushing kick and open-hat lift', 90, 0.45, {
    kick: 'X......X.X......', snare: '....X.......X...', hat: 'XxXxXxXxXxXxXxXx', open: '..............x.' }),
  pat('R&B', '90s R&B Bump', 'head-nod groove: kick doubles, clap and snare together', 94, 0.4, {
    kick: 'X.X.......X.X...', snare: '....X.......X...', clap: '....X.......X...', hat: 'x.x.x.x.x.x.x.x.' }),
  pat('R&B', 'Quiet Storm Velvet', 'late-night soft groove: gentle snare, brushed shaker, light kick', 70, 0.35, {
    kick: 'X.......X.......', snare: '....x.......x..g', shaker: 'gxgxgxgxgxgxgxgx' }),
  pat('R&B', 'Alt R&B Haze', 'moody half-time with a broken kick and hat gaps', 74, 0.25, {
    kick: 'X..X......X.....', snare: '........X.......', hat: 'x.x...x.x.x...x.', sub: 'X..X......X.....' }),
  pat('R&B', 'Alt R&B Glitch', 'off-grid feel: skipping kick, late clap, chopped hats', 78, 0.2, {
    kick: 'X.....X..X......', clap: '........X.....x.', hat: 'xx..x.xx..x.x...' }),
  pat('R&B', 'Contemporary R&B', 'punchy pop-R&B: snare and clap together, 16th hats', 96, 0.2, {
    kick: 'X......X..X.....', snare: '....X.......X...', clap: '....X.......X...', hat: 'xgxgxgxgxgxgxgxg' }),
  pat('R&B', 'R&B Two-Step', 'swung UK-style two-step under an R&B groove', 130, 0.55, {
    kick: 'X.....X...X.....', snare: '....X.......X...', hat: '..X...X...X...X.', shaker: 'gxgxgxgxgxgxgxgx' }),
  pat('R&B', 'Gospel R&B', 'church-rooted groove: claps on 2 and 4, busy kick, open hats', 92, 0.45, {
    kick: 'X..X..X...X..X..', clap: '....X.......X...', open: '..x...x...x...x.', hat: 'x.x.x.x.x.x.x.x.' }),
  pat('R&B', 'Funky R&B', 'funk-leaning: syncopated kick, ghost snares, 16th hats', 100, 0.3, {
    kick: 'X..X...X..X.....', snare: '....X..g.g..X...', hat: 'XxXxXxXxXxXxXxXx' }),
  pat('R&B', 'Trap Soul R&B', 'slow trap-soul: soft clap on 3, triplet-ish hats, warm 808', 66, 0.2, {
    kick: 'X......X...X....', clap: '........x.......', hat: 'x..x..x.x..x..xx', sub: 'X......X...X....' }),
  pat('R&B', 'Bedroom R&B', 'intimate and lo-fi: soft kick, rim ghosts, gentle shaker', 80, 0.55, {
    kick: 'X.......X..x....', snare: '....x..g....x...', shaker: 'g.g.g.g.g.g.g.g.' }),
  pat('R&B', 'R&B Ballad Build', 'slow build: kick and snare with a tom fill at the end of the bar', 70, 0.3, {
    kick: 'X.........X.....', snare: '....X.......X...', hat: 'x.x.x.x.x.x.x.x.', tom: '............xxx.' }),
  // ---- Jazz: the open hat stands in for the ride
  pat('Jazz', 'Swing Ride', '“ding, ding-a ding”: ride, hat foot on 2 and 4, feathered kick', 130, 0, {
    open: 'X...X..xX...X..x', hat: '....X.......X...', kick: 'g...g...g...g...', snare: '......g.......g.' }),
  pat('Jazz', 'Bossa Nova', 'Brazilian kick, rim on the bossa clave, straight 8ths', 140, 0, {
    kick: 'X..XX..XX..XX..X', snare: 'X..X..X...X..X..', hat: 'x.x.x.x.x.x.x.x.' }),
  pat('Jazz', 'Brushes Ballad', 'brush swirl on the shaker, soft snare, barely-there kick', 60, 0.3, {
    shaker: 'xgxgxgxgxgxgxgxg', snare: '....x.......x...', kick: 'g.......g.......', hat: '....x.......x...' }),
  pat('Jazz', 'Up-tempo Swing', 'fast ride with snare “bombs” and kick drops', 180, 0, {
    open: 'X..xX..xX..xX..x', hat: '....X.......X...', snare: '..g.....g..X....', kick: '...........g..X.' }),
  pat('Jazz', 'Shuffle', 'blues shuffle: a dotted hat with the backbeat on the snare', 120, 0.66, {
    hat: 'X..xX..xX..xX..x', kick: 'X.......X.......', snare: '....X.......X...' }),
  pat('Jazz', 'Songo', 'Afro-Cuban songo: bell pattern on the ride, snare and tom in conversation', 110, 0, {
    kick: '...X......X.....', snare: '..g.X..g.gX...g.', open: 'X.xxX.xxX.xxX.xx', tom: '......X.......XX' }),
  pat('Jazz', 'Fusion', '70s jazz-funk fusion: busy 16ths and a syncopated kick', 116, 0.1, {
    kick: 'X..X..X...X.X...', snare: '....X..g.g..X.gg', hat: 'XxXxXxXxXxXxXxXx', open: '..............X.' }),
  // ---- Afrobeats
  pat('Afrobeats', 'Afrobeats', 'Lagos bounce: syncopated rim over a steady shaker', 104, 0.2, {
    kick: 'X.....X...X.....', snare: '...X..X....X..X.', shaker: 'XgXgXgXgXgXgXgXg', tom: '......x.......x.' }),
  pat('Afrobeats', 'Afrobeat', '70s Afrobeat: busy kick, ghosted snare, open-hat lift', 116, 0.1, {
    kick: 'X..X....X.X..X..', snare: '....X..g.g..X.g.', hat: 'x.xxx.xxx.xxx.xx', open: '..x...x...x...x.' }),
  pat('Afrobeats', 'Amapiano', 'South African: soft four, log-drum sub, shaker and rim', 113, 0.3, {
    kick: 'X...X...X...X...', sub: '..X..X....X..X..', shaker: 'gxgxgxgxgxgxgxgx', clap: '....X.......X...', snare: '...g..g...g..g..' }),
  pat('Afrobeats', 'Afroswing', 'UK afroswing: afrobeats bounce with a clap on the 3+3+2', 102, 0.35, {
    kick: 'X.....X...X.....', snare: '....X.......X...', clap: '...X..X....X..X.', shaker: 'gxgxgxgxgxgxgxgx' }),
  pat('Afrobeats', 'Highlife', 'Ghanaian highlife: bright shaker, rim pattern, talking-drum tom', 120, 0.1, {
    kick: 'X.......X.......', snare: '..x..x....x..x..', hat: 'x.x.x.x.x.x.x.x.', tom: '......x.......xx', shaker: 'XgXgXgXgXgXgXgXg' }),
  pat('Afrobeats', 'Gqom', 'Durban gqom: a broken, tribal kick (no four on the floor) and dark toms', 126, 0, {
    kick: 'X..X..X.X..X..X.', snare: '...x......x.....', tom: '..X....X..X....X', shaker: 'g.g.g.g.g.g.g.g.' }),
  pat('Afrobeats', 'Afrobeats Lagos Night', 'Lagos bounce: syncopated rim over a steady shaker and kick', 104, 0.2, {
    kick: 'X..X...X..X.....', snare: '...x..x....x..x.', shaker: 'xgxgxgxgxgxgxgxg', clap: '....X.......X...' }),
  pat('Afrobeats', 'Afrobeats Bounce', 'bouncy afrobeats: kick on the 3+3+2, rim answers, shaker', 102, 0.25, {
    kick: 'X..X..X.X..X..X.', snare: '......x.......x.', shaker: 'xxxxxxxxxxxxxxxx' }),
  pat('Afrobeats', 'Afrobeats Pop', 'radio afrobeats: clap on 2 and 4, rim syncopation, open hat', 106, 0.2, {
    kick: 'X......X..X.....', clap: '....X.......X...', snare: '..x..x....x..x..', open: '..............x.' }),
  pat('Afrobeats', 'Afrobeat Fela Era', '70s Afrobeat: busy kick, ghosted snare, open-hat lift, shaker', 114, 0.1, {
    kick: 'X.X...X.X.X...X.', snare: '..g.X.g...g.X.g.', open: '......x.......x.', shaker: 'xgxgxgxgxgxgxgxg' }),
  pat('Afrobeats', 'Afrobeat Groove', 'long driving Afrobeat: steady hats, tom answers, snare on 2 and 4', 118, 0.1, {
    kick: 'X.....X...X.....', snare: '....X.......X...', hat: 'XxXxXxXxXxXxXxXx', tom: '.......x......x.' }),
  pat('Afrobeats', 'Amapiano Log Drum', 'soft four with a log-drum sub figure, shaker and rim', 112, 0.3, {
    kick: 'X...X...X...X...', sub: '..X..X....X..X..', shaker: 'gxgxgxgxgxgxgxgx', snare: '......x.......x.' }),
  pat('Afrobeats', 'Amapiano Private School', 'smooth amapiano: sparse kick, rim shuffle, soft open hats', 110, 0.35, {
    kick: 'X.......X.......', snare: '..x..x.x..x..x..', open: '..x...x...x...x.', shaker: 'g.g.g.g.g.g.g.g.' }),
  pat('Afrobeats', 'Amapiano Deep', 'deep log-drum line under a soft four and a clap on 3', 113, 0.3, {
    kick: 'X...X...X...X...', clap: '........x.......', sub: 'X..X..X...X..X..', shaker: 'xgxgxgxgxgxgxgxg' }),
  pat('Afrobeats', 'Afroswing Wave', 'UK afroswing: clap on the 3+3+2, swung hats and a sub', 100, 0.35, {
    kick: 'X......X..X.....', clap: '...X..X...X.....', hat: 'x.xgx.xgx.xgx.xg', sub: 'X......X..X.....' }),
  pat('Afrobeats', 'Afroswing Roadman', 'sparse afroswing bounce with rim ticks', 98, 0.35, {
    kick: 'X.....X...X.....', clap: '....X.......X...', snare: '..x....x..x....x', shaker: 'gxgxgxgxgxgxgxgx' }),
  pat('Afrobeats', 'Highlife Palmwine', 'bright shaker, rim pattern and a talking-drum tom', 118, 0.1, {
    kick: 'X.......X.......', snare: '..x..x....x..x..', shaker: 'xgxgxgxgxgxgxgxg', tom: '.x...x.x.x...x..' }),
  pat('Afrobeats', 'Highlife Dance', 'danceable highlife: four on the floor, rim clave and open hat', 122, 0.1, {
    kick: 'X...X...X...X...', snare: 'X..X..X...X.X...', open: '..x...x...x...x.' }),
  pat('Afrobeats', 'Gqom Dark', 'Durban gqom: broken tribal kick and dark toms', 126, 0, {
    kick: 'X..X..X...X..X..', tom: '..x....x..x....x', hat: '..g...g...g...g.', clap: '........X.......' }),
  pat('Afrobeats', 'Gqom Tribal', 'heavy gqom: kick and tom call and response, a sparse clap', 124, 0, {
    kick: 'X.....X...X.X...', tom: '...x.x...x....x.', shaker: 'g.g.g.g.g.g.g.g.' }),
  pat('Afrobeats', 'Afro Fusion', 'afrobeats meets R&B: soft clap, rim and swung shaker', 98, 0.3, {
    kick: 'X......X..X.....', clap: '....x.......x...', snare: '...x..x.......x.', shaker: 'gxgxgxgxgxgxgxgx' }),
  pat('Afrobeats', 'Azonto', 'Ghanaian dance groove: punchy kick, rim on the off-beats, shaker', 120, 0.15, {
    kick: 'X..X..X...X.....', snare: '..x...x...x...x.', shaker: 'xxxxxxxxxxxxxxxx', clap: '....X.......X...' }),
  pat('Afrobeats', 'Afro Drill', 'drill hats and slides over an afrobeats rim pattern', 142, 0, {
    kick: 'X.........X..X..', snare: '........X......X', hat: 'X..X..X.X..X..X.', sub: 'X.....X....X....' }),
  pat('Afrobeats', 'Afro Piano Groove', 'rim-led groove over a gentle four and log-drum hints', 112, 0.3, {
    kick: 'X...X...X...X...', snare: '.x..x..x..x..x..', sub: '.....X........X.', open: '..x...x...x...x.' }),
  pat('Afrobeats', 'Afrobeats Street', 'street-pop afrobeats: kick pushes, clap, tom flick', 103, 0.25, {
    kick: 'X..X......X..X..', clap: '....X.......X...', shaker: 'xgxgxgxgxgxgxgxg', tom: '.............xx.' }),
  pat('Afrobeats', 'Afro House Crossover', 'four on the floor with afrobeats rim and shaker', 120, 0.2, {
    kick: 'X...X...X...X...', snare: '...x..x....x..x.', shaker: 'gxgxgxgxgxgxgxgx', open: '..x...x...x...x.' }),
  // ---- Funk
  pat('Funk', 'Ghost Note Funk', 'tight 16th hats and ghost notes around 2 and 4', 100, 0.15, {
    kick: 'X.X....X..X.....', snare: '....X..g.g..X..g', hat: 'XxXxXxXxXxXxXxXx' }),
  pat('Funk', 'Second Line', 'New Orleans street parade: rolling snare and tom', 96, 0.5, {
    kick: 'X..X....X.X.....', snare: '..g.X.g...g.X.gg', tom: '......X.......X.' }),
  pat('Funk', 'Go-Go', 'Washington DC swing with conga-style tom', 96, 0.45, {
    kick: 'X.....X...X.....', snare: '....X.......X...', tom: '..X..X.X..X..X.X', hat: 'x.x.x.x.x.x.x.x.' }),
  pat('Funk', 'Disco', '70s disco: four on the floor, open hat on every off-beat', 118, 0, {
    kick: 'X...X...X...X...', snare: '....X.......X...', hat: 'x.Xxx.Xxx.Xxx.Xx', open: '..X...X...X...X.' }),
  pat('Funk', 'Breakbeat', 'classic funk break: two-kick start, ghosted snare', 104, 0.15, {
    kick: 'X.X.......X.....', snare: '....X..g.X..X..g', hat: 'X.X.X.X.X.X.XxX.' }),
  pat('Funk', 'Syncopated Funk', 'busy displaced kick, snare ghosts dancing around 2 and 4', 98, 0.1, {
    kick: 'X..X..X...X.X...', snare: '....X.g..g..X.g.', hat: 'XxXxXxXxXxXxXxXx', open: '.......x........' }),
  // ---- Drum & bass
  pat('Drum & Bass', 'Two-Step D&B', 'the classic kick-snare two-step', 174, 0, {
    kick: 'X.........X.....', snare: '....X.......X...', hat: 'x.x.x.x.x.x.x.x.', shaker: 'gggggggggggggggg' }),
  pat('Drum & Bass', 'Jungle', 'chopped-break feel: ghosts, an extra kick, a tom flick', 165, 0, {
    kick: 'X.........X..X..', snare: '....X..g.g..X..X', hat: 'XgxgXgxgXgxgXgxg', tom: '..............xx' }),
  pat('Drum & Bass', 'Liquid', 'smooth two-step with open hats and a soft shaker', 172, 0, {
    kick: 'X.........X.....', snare: '....X.......X...', open: '..x...x...x...x.', shaker: 'gxgxgxgxgxgxgxgx' }),
  pat('Drum & Bass', 'Halftime', 'half-time D&B: snare on 3 only, heavy and spacious', 170, 0, {
    kick: 'X.........X.....', snare: '........X.......', hat: 'x..x..x.x..x..x.', sub: 'X.....X...X.....' }),
  pat('Drum & Bass', 'Neurofunk', 'tight, technical two-step with ghost hits', 174, 0, {
    kick: 'X.........X..X..', snare: '....X.......X..g', hat: 'xgxgxgxgxgxgxgxg', tom: '.......g......g.' }),
  pat('Drum & Bass', 'Jump Up', 'bouncy rave two-step with a bass stab', 175, 0, {
    kick: 'X.X.......X.....', snare: '....X.......X...', hat: 'X.x.X.x.X.x.X.x.', open: '......x.......x.', sub: 'X..X......X..X..' }),
  pat('Drum & Bass', 'Two-Step Roller', 'classic two-step with a rolling shaker and an off-beat hat', 174, 0, {
    kick: 'X.........X.....', snare: '....X.......X...', hat: '..x...x...x...x.', shaker: 'gxgxgxgxgxgxgxgx' }),
  pat('Drum & Bass', 'Two-Step Steppa', 'two-step with an extra kick pushing into the second snare', 172, 0, {
    kick: 'X.........X..X..', snare: '....X.......X...', hat: 'x.x.x.x.x.x.x.x.', open: '......x.........' }),
  pat('Drum & Bass', 'Jungle Amen Chop', 'chopped-break feel: ghost snares everywhere, kick skips, tom flick', 166, 0, {
    kick: 'X.........X.X...', snare: '....X..g.gX.gX.g', hat: 'XgxgXgxgXgxgXgxg', tom: '..............xx' }),
  pat('Drum & Bass', 'Jungle Ragga', 'ragga jungle: busy break, rim-like ghosts and a dub sub', 164, 0, {
    kick: 'X.....X...X.....', snare: '....X..g..g.X..g', hat: 'xgxgxgxgxgxgxgxg', sub: 'X.........X.....' }),
  pat('Drum & Bass', 'Jungle Rolling Break', 'rolling break with double snares and a running hat', 168, 0, {
    kick: 'X.........X..X..', snare: '....X...g...X.X.', hat: 'XxXxXxXxXxXxXxXx', open: '..............x.' }),
  pat('Drum & Bass', 'Liquid Soul', 'smooth two-step, open hats on the off-beats, soft shaker and ghosts', 172, 0, {
    kick: 'X.........X.....', snare: '....X..g....X...', open: '..x...x...x...x.', shaker: 'gxgxgxgxgxgxgxgx' }),
  pat('Drum & Bass', 'Liquid Rain', 'gentle and airy: two-step with a ride-like open hat', 170, 0, {
    kick: 'X.......X.X.....', snare: '....X.......X...', open: 'X...X...X...X...', hat: '..g...g...g...g.' }),
  pat('Drum & Bass', 'Halftime Heavy', 'half-time: snare on 3, sparse hats, a deep sub on the kick', 170, 0, {
    kick: 'X......X..X.....', snare: '........X.......', hat: 'x...x..xx...x...', sub: 'X......X..X.....' }),
  pat('Drum & Bass', 'Halftime Swagger', 'half-time bounce with a ghosted snare lead-in and skippy hats', 168, 0, {
    kick: 'X.........X..X..', snare: '.......gX.......', hat: 'x..x..x.x..x..x.', sub: 'X.........X.....' }),
  pat('Drum & Bass', 'Neurofunk Machine', 'tight technical two-step: ghost snares, metallic tom ticks', 174, 0, {
    kick: 'X.........X..X..', snare: '....X..g....X..g', hat: 'xgxgxgxgxgxgxgxg', tom: '...g...g...g...g' }),
  pat('Drum & Bass', 'Neurofunk Twitch', 'twitchy kick pattern with snares on 2 and 4 and a 16th hat', 176, 0, {
    kick: 'X..X......X...X.', snare: '....X.......X...', hat: 'XgXgXgXgXgXgXgXg', sub: 'X..X......X.....' }),
  pat('Drum & Bass', 'Jump Up Wobble', 'bouncy rave two-step with a stabbing sub', 175, 0, {
    kick: 'X.X.......X.....', snare: '....X.......X...', hat: 'X.x.X.x.X.x.X.x.', sub: 'X.XX......X.XX..' }),
  pat('Drum & Bass', 'Jump Up Bounce', 'kick doubles and an open hat lift every half bar', 176, 0, {
    kick: 'X.X.......X.X...', snare: '....X.......X...', open: '......x.......x.', hat: 'x.x.x.x.x.x.x.x.' }),
  pat('Drum & Bass', 'Dancefloor D&B', 'big two-step with a clap layered on the snare and 16th hats', 174, 0, {
    kick: 'X.........X.....', snare: '....X.......X...', clap: '....X.......X...', hat: 'xxxxxxxxxxxxxxxx', open: '..x...x...x...x.' }),
  pat('Drum & Bass', 'Minimal D&B', 'stripped two-step: kick, snare and a few rim ticks', 172, 0, {
    kick: 'X.........X.....', snare: '....X.......X...', hat: '..g.....g.....g.' }),
  pat('Drum & Bass', 'Techstep', 'dark, mechanical two-step with a driving hat and tom hits', 172, 0, {
    kick: 'X.........X.X...', snare: '....X.......X...', hat: 'XxXxXxXxXxXxXxXx', tom: '.......x.......x' }),
  pat('Drum & Bass', 'Drumfunk', 'live-feel break: ghost snares, shuffled hats, tom fills', 170, 0.1, {
    kick: 'X.....X...X.....', snare: '..g.X.g..g..X.gg', hat: 'x.xgx.xgx.xgx.xg', tom: '.............x.x' }),
  pat('Drum & Bass', 'Footwork D&B', '160-style crossover: triplet-ish kicks under a two-step snare', 170, 0, {
    kick: 'X..X..X...X..X..', snare: '....X.......X...', hat: 'x.x.x.x.x.x.x.x.' }),
  pat('Drum & Bass', 'Atmospheric D&B', 'spacious two-step: open hats, shaker and a soft snare', 170, 0, {
    kick: 'X.........X.....', snare: '....x.......x...', open: '..x...x...x...x.', shaker: 'g.g.g.g.g.g.g.g.' }),
  pat('Drum & Bass', 'Rollers', 'long rolling two-step: steady shaker and a sub following the kick', 174, 0, {
    kick: 'X.........X..X..', snare: '....X.......X...', shaker: 'xgxgxgxgxgxgxgxg', sub: 'X.........X..X..' }),
  // ---- Latin: the tom row plays the hand drums (conga / timbale part), the snare row the rim or clave-like accents
  pat('Latin', 'Dembow', 'the reggaeton engine: kick on every beat, snare on the “boom-ch-boom-chick”', 95, 0, {
    kick: 'X...X...X...X...', snare: '...X..X....X..X.', hat: 'x.x.x.x.x.x.x.x.' }),
  pat('Latin', 'Son Clave Groove', '3-2 son clave on the rim over a soft tumbao kick', 100, 0, {
    kick: '...X.....X.X....', snare: 'X..X..X...X.X...', tom: '......XX......XX', shaker: 'xgxgxgxgxgxgxgxg' }),
  pat('Latin', 'Bossa Nova', 'brushed Brazilian groove: rim on the bossa clave, kick in the samba long-short', 140, 0, {
    kick: 'X..XX..XX..XX..X', snare: 'X..X..X...X..X..', hat: 'xxxxxxxxxxxxxxxx' }),
  pat('Latin', 'Samba', 'Carnival drive: surdo on 2 and 4, tamborim-style rim and a busy shaker', 100, 0, {
    kick: 'x...X...x...X...', snare: 'X.XX.X.XX.X.X.X.', shaker: 'XxxxXxxxXxxxXxxx', tom: '.......X.......X' }),
  pat('Latin', 'Cumbia', 'Colombian shuffle: güiro-style shaker “chk-chikka”, kick on 1 and 3', 92, 0, {
    kick: 'X.......X.......', snare: '....X.......X...', shaker: 'X.xxX.xxX.xxX.xx', tom: '......X.......X.' }),
  pat('Latin', 'Baile Funk', 'Rio favela funk: the stuttering tamborzão kick with claps on top', 130, 0, {
    kick: 'X..X..X...X..X..', clap: '...X....X..X..X.', hat: 'x.x.x.x.x.x.x.x.', sub: 'X......X..X.....' }),
  pat('Latin', 'Salsa Cascara', 'cáscara pattern on the timbale shell with conga open tones', 180, 0, {
    kick: '...X.......X....', snare: 'X.X.XX.X.X.XX.X.', tom: '......XX......XX', shaker: 'x.x.x.x.x.x.x.x.' }),
  // ---- Breaks & Electro
  pat('Breaks & Electro', 'Electro Funk', 'early-80s drum-machine electro: syncopated kick, claps on 2 and 4', 120, 0, {
    kick: 'X......X..X.....', snare: '....X.......X...', clap: '....X.......X...', hat: 'x.x.x.x.x.x.x.x.', tom: '..............Xx' }),
  pat('Breaks & Electro', 'Big Beat', 'late-90s block-rocking break: fat kick, cracking snare, open hat lift', 128, 0.1, {
    kick: 'X.X.......X..X..', snare: '....X.......X...', hat: 'X.XxX.X.X.XxX.X.', open: '...............X' }),
  pat('Breaks & Electro', 'Nu Skool Breaks', 'tight 2000s breakbeat with a rolling sub', 132, 0, {
    kick: 'X.........X.X...', snare: '....X..g....X...', hat: 'xxXxxxXxxxXxxxXx', sub: 'X.....X...X.....' }),
  pat('Breaks & Electro', 'Miami Bass', 'booming 808 bass music: long kicks, rapid hats, claps on the backbeat', 130, 0, {
    kick: 'X......X..X.....', clap: '....X.......X...', hat: 'XxXxXxXxXxXxXxXx', sub: 'X......X..X..X..' }),
  pat('Breaks & Electro', 'UK Garage', '2-step garage: skippy kick that misses beat 3, shuffled hats', 132, 0.35, {
    kick: 'X.........X..X..', snare: '....X.......X...', hat: '..x...x...x...xx', shaker: 'gxgxgxgxgxgxgxgx' }),
  pat('Breaks & Electro', 'Footwork', 'Chicago juke at 160: triplet-feel kicks, sparse claps', 160, 0, {
    kick: 'X..X..X...X..X..', clap: '....X.......X...', hat: 'x.x.x.x.x.x.x.x.', tom: '.X......X.....X.' }),
  pat('Breaks & Electro', 'Amen-Style Break', 'a chopped classic-break feel: ghosted snare runs and a late kick', 136, 0, {
    kick: 'X.X.......XX....', snare: '....X..g.g..X..g', hat: 'XxXxXxXxXxXxXxXx' }),
  // ---- Trip Hop & Lo-fi
  pat('Trip Hop & Lo-fi', 'Trip Hop', 'slow, heavy Bristol break with a lazy snare', 84, 0.2, {
    kick: 'X.....X...X.....', snare: '....X.......X...', hat: 'x.x.x.x.x.xxx.x.', shaker: '..g...g...g...g.' }),
  pat('Trip Hop & Lo-fi', 'Lo-fi Study', 'dusty laid-back beat for studying: soft kick, rim, swung hats', 80, 0.55, {
    kick: 'X......X..X.....', snare: '....x.......x...', hat: 'x.xgx.xgx.xgx.xg' }),
  pat('Trip Hop & Lo-fi', 'Chillhop', 'jazzy head-nod with a shaker and a pickup kick', 88, 0.4, {
    kick: 'X.....X.X.......', snare: '....X.......X..g', hat: 'x.x.x.x.x.x.x.x.', shaker: 'gggggggggggggggg' }),
  pat('Trip Hop & Lo-fi', 'Downtempo', 'spacious and slow: kick, clap and an open hat breathing', 90, 0.15, {
    kick: 'X.......X.X.....', clap: '....X.......X...', open: '..x.......x.....', hat: 'x...x...x...x...' }),
  pat('Trip Hop & Lo-fi', 'Boom Bap Dust', 'crunchy sampler boom bap with ghosted snares and a late kick', 86, 0.5, {
    kick: 'X.......XX......', snare: '....X..g....X.g.', hat: 'x.x.x.x.x.x.x.x.' }),
  pat('Trip Hop & Lo-fi', 'Rainy Window', 'barely-there groove: brushed rim, tom heartbeat, almost no hats', 72, 0.3, {
    kick: 'X.........X.....', snare: '....g.......x...', tom: '.......g.......g', shaker: 'g.g.g.g.g.g.g.g.' }),
  // ---- Rock & Pop
  pat('Rock & Pop', 'Rock Beat', 'the basic rock beat: kick on 1 and 3, snare on 2 and 4, straight eighths', 110, 0, {
    kick: 'X.......X.X.....', snare: '....X.......X...', hat: 'X.x.X.x.X.x.X.x.' }),
  pat('Rock & Pop', 'Pop Four', 'modern pop: four on the floor with a clap on the backbeat', 120, 0, {
    kick: 'X...X...X...X...', snare: '....X.......X...', clap: '....X.......X...', hat: '..x...x...x...x.' }),
  pat('Rock & Pop', 'Half-time Rock', 'big, slow half-time feel: snare on 3 only', 75, 0, {
    kick: 'X.....X.........', snare: '........X.......', hat: 'X.x.X.x.X.x.X.x.', open: '..............x.' }),
  pat('Rock & Pop', 'Motorik', 'steady krautrock pulse that never stops', 130, 0, {
    kick: 'X...X...X.X.X...', snare: '....X.......X...', hat: 'xxxxxxxxxxxxxxxx' }),
  pat('Rock & Pop', 'Punk', 'fast, flat-out: kick and snare trading every eighth', 170, 0, {
    kick: 'X...X...X...X...', snare: '..X...X...X...X.', hat: 'X.X.X.X.X.X.X.X.' }),
  pat('Rock & Pop', 'Shuffle Rock', 'blues-rock shuffle with a swung ride hat', 100, 0.6, {
    kick: 'X.....X.X.......', snare: '....X.......X...', hat: 'X.xxX.xxX.xxX.xx' }),
  pat('Rock & Pop', 'Ballad', 'slow pop ballad: soft kick, cross-stick backbeat, a tom fill', 68, 0.1, {
    kick: 'X.......X..X....', snare: '....x.......x...', hat: 'x.x.x.x.x.x.x.x.', tom: '............xxXX' }),
  // ---- Trap & Drill
  pat('Trap & Drill', 'Trap', '808 trap: half-time snare, rolling hat triplets, booming sub', 140, 0, {
    kick: 'X......X..X.....', snare: '........X.......', hat: 'x.x.x.xxx.x.xxxx', sub: 'X......X..X.....' }),
  pat('Trap & Drill', 'Trap Rolls', 'hats that stutter into fast rolls', 145, 0, {
    kick: 'X.....X...X.....', snare: '........X.......', hat: 'x.x.xxxxx.x.XxXx', open: '...........x....', sub: 'X.....X...X...X.' }),
  pat('Trap & Drill', 'UK Drill', 'sliding 808s, a snare on 3 and the late off-beat snare', 142, 0, {
    kick: 'X.........X.....', snare: '........X...X..g', hat: 'x..x..x.x..x..x.', sub: 'X..X......X..X..' }),
  pat('Trap & Drill', 'NY Drill', 'bouncier drill with a clap and a busier kick', 144, 0, {
    kick: 'X..X......XX....', clap: '........X......x', hat: 'x.xxx.x.x.xxx.x.', sub: 'X..X......XX....' }),
  pat('Trap & Drill', 'Rage', 'distorted modern trap: kick and sub hammering', 150, 0, {
    kick: 'X.X...X.X.X...X.', clap: '........X.......', hat: 'xxxxxxxxxxxxxxxx', sub: 'X.X...X.X.X...X.' }),
  pat('Trap & Drill', 'Plugg', 'soft, airy trap with sparse hats and a gentle sub', 150, 0, {
    kick: 'X.......X.......', snare: '........X.......', hat: 'x...x...x.x.x...', sub: 'X.......X..X....' }),
  pat('Trap & Drill', 'Phonk', 'Memphis-style cowbell-era trap: open hat swing', 135, 0.2, {
    kick: 'X..X......X.....', snare: '....X.......X...', open: '..x...x...x...x.', hat: 'x.x.x.x.x.x.x.x.', sub: 'X..X......X.....' }),
  // ---- World Grooves
  pat('World Grooves', 'Amapiano', 'South African log-drum house: shaker drive, laid-back kick', 112, 0.15, {
    kick: 'X...X...X...X...', clap: '....X.......X...', shaker: 'xgxgxgxgxgxgxgxg', sub: '...X..X....X.X..' }),
  pat('World Grooves', 'Gqom', 'dark Durban broken house: kicks that skip the four', 124, 0, {
    kick: 'X..X..X...X..X..', clap: '....X.......X...', tom: '..x.....x.....x.', hat: 'x.x.x.x.x.x.x.x.' }),
  pat('World Grooves', 'Soca', 'Trinidad carnival drive: pushing kick and a fast shaker', 158, 0, {
    kick: 'X...X...X...X...', snare: '...X..X....X..X.', shaker: 'XxxxXxxxXxxxXxxx', open: '..x...x...x...x.' }),
  pat('World Grooves', 'Kuduro', 'Angolan high-energy party beat', 132, 0, {
    kick: 'X..X..X.X..X..X.', snare: '....X.......X...', hat: 'xxXxxxXxxxXxxxXx', tom: '......x.......x.' }),
  pat('World Grooves', 'Bhangra', 'Punjabi dhol groove: the chaal bounce on the tom', 96, 0.4, {
    kick: 'X.....X.X.....X.', snare: '....X.......X...', tom: 'X..X..X.X..X..X.', shaker: 'x.x.x.x.x.x.x.x.' }),
  pat('World Grooves', 'Zouk', 'French Caribbean love groove: soft kick, rim on the off-beats', 92, 0.1, {
    kick: 'X...X...X...X...', snare: '..x...xx..x...xx', shaker: 'gxgxgxgxgxgxgxgx' }),
  // ---- UK Bass & Club
  pat('UK Bass & Club', 'Grime', '140 BPM London grime: sparse, square and cold', 140, 0, {
    kick: 'X.........X.....', snare: '........X.......', hat: 'x...x...x.x.x...', sub: 'X.....X...X.....' }),
  pat('UK Bass & Club', 'Bassline', 'Sheffield bassline house: four to the floor, shuffled hats', 136, 0.3, {
    kick: 'X...X...X...X...', clap: '....X.......X...', hat: '..x...x...xx..x.', sub: 'X..X..X.X..X..X.' }),
  pat('UK Bass & Club', 'UK Funky', 'percussive London house with a tom-led rhythm', 130, 0.1, {
    kick: 'X.....X...X.....', clap: '....X.......X...', tom: '..x..x....x..x.x', shaker: 'xgxgxgxgxgxgxgxg' }),
  pat('UK Bass & Club', 'Jersey Club', 'bouncing triplet kicks and chopped claps', 140, 0, {
    kick: 'X...X...X.X.X.X.', clap: '....X.......X.X.', hat: 'x.x.x.x.x.x.x.x.' }),
  pat('UK Bass & Club', 'Baltimore Club', 'break-driven club beat: kicks in fives, hard claps', 130, 0, {
    kick: 'X..X..X...X..X..', clap: '....X..X....X...', hat: 'X.X.X.X.X.X.X.X.' }),
  pat('UK Bass & Club', 'Speed Garage', 'late-90s garage: swung hats, a big off-beat open hat', 132, 0.25, {
    kick: 'X...X...X...X...', snare: '....X.......X...', open: '..X...X...X...X.', hat: 'x.x.x.x.x.x.x.x.' }),
  pat('UK Bass & Club', 'Breakstep', 'half-time bass beat with ghosted snares', 140, 0, {
    kick: 'X......X..X.....', snare: '........X..g....', hat: 'xxXxxxXxxxXxxxXx', sub: 'X......X..X.....' }),
  // ---- Soul & Disco
  pat('Soul & Disco', 'Motown', '60s soul: snare on every beat, tambourine on top', 120, 0, {
    kick: 'X..X..X.X..X..X.', snare: 'X...X...X...X...', shaker: '....X.......X...', hat: 'x.x.x.x.x.x.x.x.' }),
  pat('Soul & Disco', 'Philly Soul', 'lush 70s soul: open hat lifting every off-beat', 110, 0.05, {
    kick: 'X...X...X...X...', snare: '....X.......X...', open: '..x...x...x...x.', hat: 'xx.xxx.xxx.xxx.x' }),
  pat('Soul & Disco', 'Nu-Disco', 'modern disco: four on the floor, shaker and clap', 118, 0.05, {
    kick: 'X...X...X...X...', clap: '....X.......X...', hat: 'xxXxxxXxxxXxxxXx', shaker: 'gxgxgxgxgxgxgxgx' }),
  pat('Soul & Disco', 'Italo', '80s Italian disco drum machine: tom fills and claps', 122, 0, {
    kick: 'X...X...X...X...', clap: '....X.......X...', hat: '..X...X...X...X.', tom: '.............XXx' }),
  pat('Soul & Disco', 'Boogie', 'early-80s boogie funk: syncopated kick, clap on 2 and 4', 112, 0.15, {
    kick: 'X......X..X.....', clap: '....X.......X...', hat: 'x.xxx.xxx.xxx.xx', sub: 'X......X..X..X..' }),
  pat('Soul & Disco', 'Northern Soul', 'fast stomping soul: backbeat on every beat', 128, 0, {
    kick: 'X.X.X.X.X.X.X.X.', snare: 'X...X...X...X...', shaker: 'x.x.x.x.x.x.x.x.' }),
  pat('Soul & Disco', 'Gospel Shuffle', 'church shuffle: triplet swing and a big backbeat', 90, 0.65, {
    kick: 'X..X..X.X..X....', snare: '....X..g....X..g', hat: 'X.xXX.xXX.xXX.xX' }),
  // ---- Metal & Hard
  pat('Metal & Hard', 'Metal Gallop', 'galloping double kick under a straight snare', 150, 0, {
    kick: 'X.XXX.XXX.XXX.XX', snare: '....X.......X...', open: 'X...X...X...X...' }),
  pat('Metal & Hard', 'Double Kick', 'continuous sixteenth double kick', 170, 0, {
    kick: 'XXXXXXXXXXXXXXXX', snare: '....X.......X...', hat: 'X.X.X.X.X.X.X.X.' }),
  pat('Metal & Hard', 'Blast Beat', 'extreme metal: kick and snare alternating flat out', 180, 0, {
    kick: 'X.X.X.X.X.X.X.X.', snare: '.X.X.X.X.X.X.X.X', open: 'X.X.X.X.X.X.X.X.' }),
  pat('Metal & Hard', 'Industrial', 'mechanical and heavy: clangs on the off-beats', 125, 0, {
    kick: 'X...X...X...X...', snare: '....X.......X...', clap: '..x...x...x...x.', tom: 'X.......X.....x.' }),
  pat('Metal & Hard', 'Hardstyle', 'distorted kick on every beat, reverse bass in between', 150, 0, {
    kick: 'X...X...X...X...', clap: '....X.......X...', sub: '..X...X...X...X.', hat: '..x...x...x...x.' }),
  pat('Metal & Hard', 'Breakdown', 'heavy half-time breakdown with crash-like open hats', 90, 0, {
    kick: 'X..X..X...X.....', snare: '........X.......', open: 'X.......X.......', tom: '..............XX' }),
  // ---- Blues & Gospel
  pat('Blues & Gospel', 'Slow Blues', '12/8 slow blues: deep triplet feel', 60, 0.66, {
    kick: 'X.....X.X.....X.', snare: '....X.......X...', hat: 'x.x.x.x.x.x.x.x.' }),
  pat('Blues & Gospel', 'Chicago Shuffle', 'swinging bar-band shuffle, kick pushing every beat', 120, 0.66, {
    kick: 'X.x.X.x.X.x.X.x.', snare: '....X.......X...', hat: 'XxXxXxXxXxXxXxXx' }),
  pat('Blues & Gospel', 'Texas Shuffle', 'driving shuffle with ghosted snare between the backbeats', 135, 0.66, {
    kick: 'X...X...X...X...', snare: '..g.X.g...g.X.g.', hat: 'X.x.X.x.X.x.X.x.' }),
  pat('Blues & Gospel', 'Boogie Woogie', 'piano-bar boogie: swung off-beat snare', 150, 0.62, {
    kick: 'X...X...X...X...', snare: '..x...x...x...x.', hat: 'X.x.X.x.X.x.X.x.' }),
  pat('Blues & Gospel', 'Gospel Chops', 'busy church chops: ghost notes everywhere', 100, 0, {
    kick: 'X..X..X...X..X..', snare: '..g.X.gg.g..X.gX', hat: 'xxxxxxxxxxxxxxxx' }),
  pat('Blues & Gospel', 'Praise Break', 'fast, ecstatic church groove for the shout', 150, 0, {
    kick: 'X.XX..X.X.XX..X.', snare: '....X..X....X.XX', open: 'X...............', hat: 'x.x.x.x.x.x.x.x.' }),
];

export const BUILTIN_GENRES = [...new Set(BUILTIN_PATTERNS.map((p) => p.genre))];
export const builtinPattern = (id: string) => BUILTIN_PATTERNS.find((p) => p.id === id);
