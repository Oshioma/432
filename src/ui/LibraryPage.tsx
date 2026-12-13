import React, { useEffect, useMemo, useState } from 'react';
import { useStore } from '../lib/createStore';
import { ui } from '../store/ui';
import { library, loadLibrary, type LibItem, type SavedKit, type SavedPattern } from '../store/library';
import { customSounds, loadCustomSounds, clearCustomSound, renameCustomSound, type CustomFamily } from '../store/customSounds';
import { syncStore } from '../cloud/sync';
import { LIBRARIES, SOUND_FAMILIES } from '../core/padSounds';
import { SYNTH_FAMILIES, SYNTH_LIBRARIES } from '../core/synthSounds';
import { noteName } from '../core/tuning';
import * as C from '../app/controller';
import * as L from '../app/libraryActions';
import { ProjectsPanel } from './Dialogs';
import { idb } from '../store/db';

/**
 * The Library page: your projects, and everything you've saved for any project — My kits, My patterns and your sounds (the Custom
 * sounds of every drum and of Bass / Keys / Pad). Opened from the top bar; Esc or “Back to project” closes it.
 */
type Section = 'all' | 'projects' | 'kits' | 'patterns' | 'sounds';
type Sort = 'recent' | 'name';
const FAMILIES: CustomFamily[] = [...SYNTH_FAMILIES, ...SOUND_FAMILIES];
const familyLabel = (f: CustomFamily) => ((SYNTH_FAMILIES as string[]).includes(f) ? SYNTH_LIBRARIES[f as (typeof SYNTH_FAMILIES)[number]].label : LIBRARIES[f as keyof typeof LIBRARIES].label);

// the search box and view survive a refresh (nothing private in them)
const DRAFT = '432studio:draft:library-view'; // a draft: cleared on sign-out like every form's
function readDraft(): { q: string; section: Section; sort: Sort } {
  try { return { q: '', section: 'all', sort: 'recent', ...JSON.parse(localStorage.getItem(DRAFT) ?? '{}') }; }
  catch { return { q: '', section: 'all', sort: 'recent' }; }
}

interface SoundRow { family: CustomFamily; slot: number; id: string; name: string; stamp: number; synth: boolean; detail: string }

const ago = (t: number) => {
  if (!t) return '';
  const m = Math.round((Date.now() - t) / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  return d < 30 ? `${d} day${d > 1 ? 's' : ''} ago` : new Date(t).toLocaleDateString();
};

export function LibraryPage() {
  const lib = useStore(library, (s) => s);
  const cs = useStore(customSounds, (s) => s);
  const user = useStore(syncStore, (s) => s.user);
  const [view, setView] = useState(readDraft);
  const [playingKey, setPlayingKey] = useState<string | null>(null);
  useEffect(() => { void loadLibrary(); void loadCustomSounds(); }, []);
  useEffect(() => { localStorage.setItem(DRAFT, JSON.stringify(view)); }, [view]);
  // another part of the app can ask for a section (e.g. “Manage songs & backups…” opens Projects)
  const want = useStore(ui, (s) => s.librarySection);
  useEffect(() => { if (want) { setView((v) => ({ ...v, section: want })); ui.set({ librarySection: null }); } }, [want]);
  const [projectCount, setProjectCount] = useState(0);
  useEffect(() => { void idb.listProjects().then((ps) => setProjectCount(ps.length)); }, [view.section]);
  useEffect(() => () => L.stopPreview(), []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== 'Escape') return;
      const el = e.target as HTMLElement;
      if (el.tagName === 'INPUT' && (el as HTMLInputElement).value) return; // Esc in the search box clears it first (browser)
      ui.set({ libraryOpen: false });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const q = view.q.trim().toLowerCase();
  const match = (name: string) => !q || name.toLowerCase().includes(q);
  const order = <T extends { name: string; stamp: number }>(a: T[]) => [...a].sort(view.sort === 'name' ? (x, y) => x.name.localeCompare(y.name) : (x, y) => y.stamp - x.stamp);

  const allKits = lib.items.filter((x): x is LibItem<SavedKit> & { data: SavedKit } => x.kind === 'kit' && !!x.data);
  const allPatterns = lib.items.filter((x): x is LibItem<SavedPattern> & { data: SavedPattern } => x.kind === 'pattern' && !!x.data);
  const allSounds: SoundRow[] = useMemo(() => FAMILIES.flatMap((f) => cs[f].map((s, slot) => s.sound ? {
    family: f, slot, id: s.sound.id, name: s.sound.name, stamp: s.stamp, synth: !!s.sound.synth,
    detail: s.sound.synth ? 'synth' : s.sound.pad.voice === 'sample' ? 'sample' : s.sound.pad.pitched && s.sound.pad.rootNote != null ? noteName(s.sound.pad.rootNote) : '',
  } : null).filter((x): x is SoundRow => !!x)), [cs]);
  const kitList = order(allKits.filter((k) => match(k.name)));
  const patList = order(allPatterns.filter((k) => match(k.name)));
  const soundList = order(allSounds.filter((k) => match(k.name) || match(familyLabel(k.family))));

  const set = (patch: Partial<typeof view>) => setView((v) => ({ ...v, ...patch }));
  const show = (s: Section) => view.section === 'all' || view.section === s;
  const playToggle = (key: string, start: (done: () => void) => Promise<void>) => {
    if (playingKey === key) { L.stopPreview(); setPlayingKey(null); return; }
    setPlayingKey(key);
    const done = () => setPlayingKey((k) => (k === key ? null : k));
    start(done).catch(() => done());
  };
  const rename = (it: LibItem) => { const n = window.prompt('Rename', it.name); if (n?.trim()) void C.renameLibraryItem(it.id, n); };
  const remove = (it: LibItem, what: string) => { if (window.confirm(`Delete the ${what} “${it.name}”? Projects using it keep their copy.`)) void C.deleteLibraryItem(it.id); };
  const syncText = !user ? 'On this device · sign in to sync' : lib.syncing || cs.syncing ? 'Syncing…' : lib.error || cs.error ? 'Will sync later' : 'Synced to your account';
  const nav: [Section, string, number][] = [['projects', 'Projects', projectCount], ['all', 'Everything', allKits.length + allPatterns.length + allSounds.length], ['kits', 'Kits', allKits.length], ['patterns', 'Drum patterns', allPatterns.length], ['sounds', 'Sounds', allSounds.length]];
  const empty = !kitList.length && !patList.length && !soundList.length;

  return (
    <div className="library" data-testid="library-page">
      <aside className="lib-side">
        <button className="ghost lib-back" onClick={() => ui.set({ libraryOpen: false })} data-testid="library-close">← Back to project</button>
        <h2>Library</h2>
        <nav>
          {nav.map(([k, label, n]) => (
            <button key={k} className={view.section === k ? 'on' : 'ghost'} onClick={() => set({ section: k })} data-testid={`library-nav-${k}`}>
              <span>{label}</span><span className="faint">{n}</span>
            </button>
          ))}
        </nav>
        <div className={`pill lib-sync ${user && !lib.error && !cs.error ? 'backed-up' : ''}`} data-testid="library-sync"><span className="d" />{syncText}</div>
        <p className="faint lib-hint">Projects are your songs (open, new, backups). Save kits and patterns from the Drums page, sounds from any sound list (Save sound as… / Custom). They're here for every project.</p>
      </aside>
      <main className="lib-main">
        {view.section === 'projects' ? (
          <section data-testid="library-projects">
            <h3>Projects</h3>
            <ProjectsPanel onDone={() => ui.set({ libraryOpen: false })} />
          </section>
        ) : <>
        <div className="lib-tools">
          <input type="search" placeholder="Search your library" value={view.q} onChange={(e) => set({ q: e.target.value })} data-testid="library-search" aria-label="Search your library" />
          <select value={view.sort} onChange={(e) => set({ sort: e.target.value as Sort })} data-testid="library-sort" aria-label="Sort">
            <option value="recent">Recently changed</option>
            <option value="name">Name</option>
          </select>
        </div>

        {empty && <div className="lib-empty dim" data-testid="library-empty">{q ? `Nothing called “${view.q}”.` : 'Nothing saved yet. On the Drums page use Save kit as… or Save pattern as…; on a Bass, Keys or Pad track use Save sound as….'}</div>}

        {show('kits') && kitList.length > 0 && (
          <section>
            <h3>My kits <span className="faint">→ {L.targetName('kit')}</span></h3>
            <div className="lib-grid">
              {kitList.map((k) => (
                <div className="lib-card" key={k.id} data-testid={`lib-kit-${k.name}`}>
                  <div className="lib-card-head">
                    <div><b>{k.name}</b><div className="faint">{k.data.pads.length} drums · {ago(k.stamp)}</div></div>
                    <ItemMenu testid={`lib-kit-menu-${k.name}`} items={[
                      ['Rename', () => rename(k)],
                      ['Duplicate', () => void L.duplicateKit(k.id)],
                      ['Delete', () => remove(k, 'kit'), true],
                    ]} />
                  </div>
                  <div className="lib-pads">
                    {k.data.pads.slice(0, 12).map((p) => (
                      <span key={p.id} className="lib-pad" title={p.name}>
                        {p.name}{p.pitched && p.voice !== 'sample' ? <i> {noteName(p.rootNote + (p.tuneCents ?? 0) / 100)}</i> : null}{p.fx?.some((f) => f.on) ? <em>FX</em> : null}
                      </span>
                    ))}
                    {k.data.pads.length > 12 && <span className="lib-pad faint">+{k.data.pads.length - 12}</span>}
                  </div>
                  <div className="lib-actions">
                    <button className="primary" onClick={() => void L.useKit(k.id)} data-testid={`lib-kit-use-${k.name}`}>Use on drum track</button>
                    <button className={playingKey === k.id ? 'on' : ''} onClick={() => playToggle(k.id, (d) => L.previewKit(k.id, d))} data-testid={`lib-kit-play-${k.name}`}>{playingKey === k.id ? '■ Stop' : '▶ Play all'}</button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {show('patterns') && patList.length > 0 && (
          <section>
            <h3>My patterns <span className="faint">→ {L.targetName('pattern')}</span></h3>
            <div className="lib-grid">
              {patList.map((p) => (
                <div className="lib-card" key={p.id} data-testid={`lib-pattern-${p.name}`}>
                  <div className="lib-card-head">
                    <div><b>{p.name}</b><div className="faint">{p.data.rows.length} drum{p.data.rows.length === 1 ? '' : 's'}{p.data.swing ? ` · swing ${Math.round(p.data.swing * 100)}%` : ''} · {ago(p.stamp)}</div></div>
                    <ItemMenu testid={`lib-pattern-menu-${p.name}`} items={[
                      ['Rename', () => rename(p)],
                      ['Delete', () => remove(p, 'pattern'), true],
                    ]} />
                  </div>
                  <div className="lib-steps">
                    {p.data.rows.slice(0, 8).map((r, i) => (
                      <div className="lib-step-row" key={i}>
                        <span className="faint">{r.name}</span>
                        {r.steps.slice(0, 16).map((v, s) => <i key={s} className={v >= 0.75 ? 'hit' : v > 0 ? 'soft' : s % 4 === 0 ? 'beat' : ''} />)}
                      </div>
                    ))}
                  </div>
                  <div className="lib-actions">
                    <button className="primary" onClick={() => L.usePattern(p.id)} data-testid={`lib-pattern-use-${p.name}`}>Load into clip</button>
                    <button className={playingKey === p.id ? 'on' : ''} onClick={() => playToggle(p.id, (d) => L.previewPattern(p.id, d))} data-testid={`lib-pattern-play-${p.name}`}>{playingKey === p.id ? '■ Stop' : '▶ Preview'}</button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {show('sounds') && soundList.length > 0 && (
          <section>
            <h3>My sounds</h3>
            <div className="lib-list">
              {soundList.map((s) => {
                const key = `${s.family}:${s.id}`;
                return (
                  <div className="lib-row" key={key} data-testid={`lib-sound-${s.name}`}>
                    <span className="lib-chip">{familyLabel(s.family)}</span>
                    <b>{s.name}</b>
                    <span className="faint">{s.detail}{s.detail ? ' · ' : ''}{ago(s.stamp)}</span>
                    <span className="grow" />
                    <button className={playingKey === key ? 'on' : ''} onClick={() => playToggle(key, (d) => L.previewSound(s.family, s.slot, d))} data-testid={`lib-sound-play-${s.name}`} title="Preview">{playingKey === key ? '■' : '▶'}</button>
                    <button onClick={() => void L.useSound(s.family, s.slot)} data-testid={`lib-sound-use-${s.name}`} title={`Put it on ${L.targetName(s.family)}`}>Use on {L.targetName(s.family)}</button>
                    <ItemMenu testid={`lib-sound-menu-${s.name}`} items={[
                      ['Rename', () => { const n = window.prompt('Rename', s.name); if (n?.trim()) void renameCustomSound(s.family, s.slot, n); }],
                      ['Delete', () => { if (window.confirm(`Delete the sound “${s.name}”? Tracks using it keep their copy.`)) void clearCustomSound(s.family, s.slot); }, true],
                    ]} />
                  </div>
                );
              })}
            </div>
          </section>
        )}
        </>}
      </main>
    </div>
  );
}

/** ⋯ menu on a card. */
function ItemMenu({ items, testid }: { items: [string, () => void, boolean?][]; testid: string }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(false);
    window.addEventListener('click', close);
    return () => window.removeEventListener('click', close);
  }, [open]);
  return (
    <span className="lib-menu">
      <button className="ghost" onClick={(e) => { e.stopPropagation(); setOpen(!open); }} data-testid={testid} aria-label="More">⋯</button>
      {open && (
        <span className="lib-menu-list">
          {items.map(([label, fn, danger]) => (
            <button key={label} className={danger ? 'ghost danger' : 'ghost'} onClick={() => { setOpen(false); fn(); }} data-testid={`${testid}-${label.toLowerCase()}`}>{label}</button>
          ))}
        </span>
      )}
    </span>
  );
}
