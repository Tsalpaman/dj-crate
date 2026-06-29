import { useMemo, useRef, useState } from "react";

/*
 * Crate Builder — a harmonic-mixing setlist tool.
 *
 * The whole point of the app is the relationship *between* tracks, not the
 * tracks themselves, so most of the interesting code lives in the small
 * key/tempo helpers below rather than in the components. Everything else is
 * plumbing around them.
 */

/* ---- domain helpers -------------------------------------------------- */

// Camelot codes are 1A..12A (minor keys) and 1B..12B (major keys). Splitting
// the code once here keeps the rest of the logic working on numbers, not
// string parsing.
const camelotOf = (code) => ({
  number: parseInt(code, 10),
  letter: code.slice(-1),
});

// The wheel wraps, so 12 and 1 are neighbours. Take the shorter way round.
const wheelStep = (a, b) => {
  const raw = Math.abs(a - b);
  return Math.min(raw, 12 - raw);
};

// Grade the key relationship between two tracks. Order doesn't matter — a
// transition is just as compatible played either direction.
const keyMatch = (from, to) => {
  const a = camelotOf(from);
  const b = camelotOf(to);

  if (a.number === b.number && a.letter === b.letter) return "perfect";
  if (a.number === b.number) return "relative"; // same key, swap major/minor
  if (a.letter === b.letter) {
    const step = wheelStep(a.number, b.number);
    if (step === 1) return "smooth"; // one notch on the wheel
    if (step === 2) return "energy"; // a deliberate two-notch lift
  }
  return "clash";
};

// A few percent of pitch is inaudible on a beatmatched blend; past that the
// vocals start to sound wrong and you're really doing a tempo jump.
const bpmMatch = (from, to) => {
  const drift = Math.abs(to - from) / from;
  if (drift <= 0.03) return "tight";
  if (drift <= 0.06) return "workable";
  return "jump";
};

const KEY_RATING = {
  perfect: { label: "Same key", tone: "perfect" },
  relative: { label: "Relative", tone: "good" },
  smooth: { label: "Adjacent", tone: "good" },
  energy: { label: "Energy lift", tone: "energy" },
  clash: { label: "Key clash", tone: "clash" },
};

const mmss = (secs) =>
  `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}`;

/* ---- seed library ---------------------------------------------------- */

// Fictional tracks, picked so the keys actually demonstrate the wheel:
// 8A/8B is a relative pair, 8A→9A is smooth, 8A→10A is a clash, etc.
const LIBRARY = [
  { id: "t1", artist: "Mara Vell", title: "Glasshouse", bpm: 124, key: "8A", energy: 6, len: 342 },
  { id: "t2", artist: "Tom Reyes", title: "Northbound", bpm: 122, key: "9A", energy: 5, len: 370 },
  { id: "t3", artist: "Iko", title: "Paper Tigers", bpm: 123, key: "9B", energy: 6, len: 320 },
  { id: "t4", artist: "Selva", title: "Marble Skies", bpm: 124, key: "4A", energy: 7, len: 390 },
  { id: "t5", artist: "The Lateness", title: "Slow Tide", bpm: 120, key: "4B", energy: 4, len: 355 },
  { id: "t6", artist: "Auden", title: "Even Keel", bpm: 122, key: "5A", energy: 5, len: 340 },
  { id: "t7", artist: "Nyx & Ardo", title: "Velour", bpm: 125, key: "11A", energy: 7, len: 310 },
  { id: "t8", artist: "Marin", title: "Coastline", bpm: 124, key: "11B", energy: 6, len: 360 },
  { id: "t9", artist: "Höfn", title: "Driftwood", bpm: 123, key: "10A", energy: 6, len: 335 },
  { id: "t10", artist: "Cassette Beach", title: "Sunroom", bpm: 126, key: "12A", energy: 8, len: 290 },
  { id: "t11", artist: "Junip Hale", title: "Afterglow", bpm: 125, key: "12B", energy: 8, len: 325 },
  { id: "t12", artist: "Ode", title: "Static Bloom", bpm: 127, key: "1A", energy: 9, len: 280 },
  { id: "t13", artist: "Bela Moon", title: "Hold the Line", bpm: 126, key: "8B", energy: 7, len: 305 },
  { id: "t14", artist: "Frey", title: "Low Country", bpm: 121, key: "7A", energy: 4, len: 380 },
  { id: "t15", artist: "Solva", title: "Nightporch", bpm: 128, key: "2A", energy: 9, len: 270 },
  { id: "t16", artist: "Wend", title: "Lantern", bpm: 124, key: "3B", energy: 6, len: 350 },
];

const BY_ID = Object.fromEntries(LIBRARY.map((t) => [t.id, t]));

/* ---- Camelot wheel --------------------------------------------------- */

// Node positions are computed once — twelve numbers around a clock, with the
// minor ring (A) inside the major ring (B). Number 1 sits at the top.
const WHEEL = [];
for (let n = 1; n <= 12; n++) {
  const angle = ((n - 1) / 12) * Math.PI * 2 - Math.PI / 2;
  const hue = (n - 1) * 30; // spreads the spectrum the way the real wheel does
  for (const [letter, radius] of [["A", 44], ["B", 70]]) {
    WHEEL.push({
      code: `${n}${letter}`,
      letter,
      hue,
      x: 96 + radius * Math.cos(angle),
      y: 96 + radius * Math.sin(angle),
    });
  }
}

function CamelotWheel({ focusKey }) {
  return (
    <svg className="cb-wheel" viewBox="0 0 192 192" role="img" aria-label="Camelot wheel">
      {WHEEL.map((node) => {
        const rating = focusKey ? keyMatch(focusKey, node.code) : null;
        const isFocus = node.code === focusKey;
        // No focus track yet -> show the wheel at rest. With one, fade out
        // anything that would clash so the playable options pop.
        const lit = !rating || (rating !== "clash");
        const sat = lit ? 70 : 12;
        const light = node.letter === "A" ? 42 : 56; // minor a touch darker
        return (
          <g key={node.code} opacity={lit ? 1 : 0.35}>
            <circle
              cx={node.x}
              cy={node.y}
              r={11}
              fill={`hsl(${node.hue} ${sat}% ${light}%)`}
              stroke={isFocus ? "var(--text)" : "transparent"}
              strokeWidth={isFocus ? 2 : 0}
            />
            <text x={node.x} y={node.y + 3} className="cb-wheel-label">
              {node.code}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

/* ---- main component -------------------------------------------------- */

export default function CrateBuilder() {
  const [setIds, setSetIds] = useState(["t1", "t2"]); // start with a tiny seed set
  const [focusId, setFocusId] = useState(null); // which set track drives the highlights
  const [search, setSearch] = useState("");
  const [sortBy, setSortBy] = useState("bpm");
  const [compatibleOnly, setCompatibleOnly] = useState(false);

  // What's being dragged. A ref rather than state because we don't want a
  // re-render on every dragover event.
  const dragging = useRef(null);

  const setTracks = setIds.map((id) => BY_ID[id]);

  // The "current" track is whichever you clicked, otherwise the last one in
  // the set — i.e. the track you'd actually be mixing out of next.
  const focusTrack =
    setTracks.find((t) => t.id === focusId) ?? setTracks[setTracks.length - 1] ?? null;

  const crate = useMemo(() => {
    const q = search.trim().toLowerCase();
    return LIBRARY
      .filter((t) => !setIds.includes(t.id)) // a track lives in one place at a time
      .filter((t) => !q || `${t.artist} ${t.title}`.toLowerCase().includes(q))
      .filter((t) => {
        if (!compatibleOnly || !focusTrack) return true;
        return keyMatch(focusTrack.key, t.key) !== "clash";
      })
      .sort((a, b) => {
        if (sortBy === "key") return a.key.localeCompare(b.key, undefined, { numeric: true });
        if (sortBy === "energy") return b.energy - a.energy;
        if (sortBy === "title") return a.title.localeCompare(b.title);
        return a.bpm - b.bpm;
      });
  }, [search, sortBy, compatibleOnly, focusTrack, setIds]);

  const stats = useMemo(() => {
    if (setTracks.length === 0) return null;
    const len = setTracks.reduce((s, t) => s + t.len, 0);
    const bpm = setTracks.reduce((s, t) => s + t.bpm, 0) / setTracks.length;
    return { count: setTracks.length, len, bpm: Math.round(bpm) };
  }, [setTracks]);

  /* --- mutations: keep the set as an ordered list of ids --- */

  const addToSet = (id, beforeId) => {
    setSetIds((prev) => {
      const next = prev.filter((x) => x !== id);
      const at = beforeId ? next.indexOf(beforeId) : next.length;
      next.splice(at === -1 ? next.length : at, 0, id);
      return next;
    });
  };

  const moveInSet = (id, beforeId) => {
    if (id === beforeId) return;
    setSetIds((prev) => {
      const next = prev.filter((x) => x !== id);
      const at = beforeId ? next.indexOf(beforeId) : next.length;
      next.splice(at === -1 ? next.length : at, 0, id);
      return next;
    });
  };

  const removeFromSet = (id) =>
    setSetIds((prev) => prev.filter((x) => x !== id));

  /* --- drag handlers, shared by crate and set --- */

  const onDrop = (beforeId) => (e) => {
    e.preventDefault();
    const drag = dragging.current;
    if (!drag) return;
    if (drag.from === "set") moveInSet(drag.id, beforeId);
    else addToSet(drag.id, beforeId);
    dragging.current = null;
  };

  const allowDrop = (e) => e.preventDefault();

  return (
    <div className="cb">
      <style>{CSS}</style>

      <header className="cb-head">
        <div>
          <p className="cb-eyebrow">Harmonic mixing</p>
          <h1 className="cb-title">Crate Builder</h1>
        </div>
        {stats && (
          <dl className="cb-stats">
            <div><dt>Tracks</dt><dd>{stats.count}</dd></div>
            <div><dt>Avg BPM</dt><dd>{stats.bpm}</dd></div>
            <div><dt>Runtime</dt><dd>{mmss(stats.len)}</dd></div>
          </dl>
        )}
      </header>

      <div className="cb-grid">
        {/* ---- crate ---- */}
        <section className="cb-panel">
          <div className="cb-panel-head">
            <h2>Crate</h2>
            <span className="cb-count">{crate.length}</span>
          </div>

          <div className="cb-controls">
            <input
              className="cb-search"
              placeholder="Search artist or title"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <select
              className="cb-select"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              aria-label="Sort crate by"
            >
              <option value="bpm">Sort: BPM</option>
              <option value="key">Sort: Key</option>
              <option value="energy">Sort: Energy</option>
              <option value="title">Sort: Title</option>
            </select>
          </div>

          <button
            className={`cb-toggle ${compatibleOnly ? "is-on" : ""}`}
            onClick={() => setCompatibleOnly((v) => !v)}
            disabled={!focusTrack}
          >
            <span className="cb-dot" />
            Compatible with current only
          </button>

          <ul className="cb-list">
            {crate.map((t) => {
              const rating = focusTrack ? keyMatch(focusTrack.key, t.key) : null;
              const meta = rating ? KEY_RATING[rating] : null;
              return (
                <li
                  key={t.id}
                  className="cb-row"
                  draggable
                  onDragStart={() => (dragging.current = { id: t.id, from: "crate" })}
                >
                  <div className="cb-row-main">
                    <span className="cb-track">{t.title}</span>
                    <span className="cb-artist">{t.artist}</span>
                  </div>
                  <div className="cb-row-meta">
                    <span className="cb-mono">{t.bpm}</span>
                    <span className={`cb-key cb-${t.key.slice(-1)}`}>{t.key}</span>
                    {meta && <span className={`cb-chip tone-${meta.tone}`}>{meta.label}</span>}
                  </div>
                  <button className="cb-add" onClick={() => addToSet(t.id)} aria-label={`Add ${t.title}`}>+</button>
                </li>
              );
            })}
            {crate.length === 0 && (
              <li className="cb-empty">No tracks match. Clear the filter to see the rest of the crate.</li>
            )}
          </ul>
        </section>

        {/* ---- setlist ---- */}
        <section className="cb-panel" onDragOver={allowDrop} onDrop={onDrop(null)}>
          <div className="cb-panel-head">
            <h2>Set</h2>
            <span className="cb-count">{setTracks.length}</span>
          </div>

          {setTracks.length === 0 ? (
            <p className="cb-empty cb-empty-set">Drag tracks here to start building your set.</p>
          ) : (
            <ol className="cb-list cb-setlist">
              {setTracks.map((t, i) => {
                const prev = setTracks[i - 1];
                const kr = prev ? keyMatch(prev.key, t.key) : null;
                const br = prev ? bpmMatch(prev.bpm, t.bpm) : null;
                return (
                  <li key={t.id}>
                    {prev && (
                      // The connector grades the blend you're walking into.
                      <div className={`cb-transition tone-${KEY_RATING[kr].tone}`}>
                        <span>{KEY_RATING[kr].label}</span>
                        <span className="cb-mono">
                          {t.bpm - prev.bpm >= 0 ? "+" : ""}{t.bpm - prev.bpm} BPM · {br}
                        </span>
                      </div>
                    )}
                    <div
                      className={`cb-row cb-set-row ${focusTrack?.id === t.id ? "is-focus" : ""}`}
                      draggable
                      onDragStart={() => (dragging.current = { id: t.id, from: "set" })}
                      onDragOver={allowDrop}
                      onDrop={onDrop(t.id)}
                      onClick={() => setFocusId(t.id)}
                    >
                      <span className="cb-index cb-mono">{String(i + 1).padStart(2, "0")}</span>
                      <div className="cb-row-main">
                        <span className="cb-track">{t.title}</span>
                        <span className="cb-artist">{t.artist}</span>
                      </div>
                      <div className="cb-row-meta">
                        <span className="cb-mono">{t.bpm}</span>
                        <span className={`cb-key cb-${t.key.slice(-1)}`}>{t.key}</span>
                      </div>
                      <button className="cb-remove" onClick={(e) => { e.stopPropagation(); removeFromSet(t.id); }} aria-label={`Remove ${t.title}`}>×</button>
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
        </section>

        {/* ---- mixing aid ---- */}
        <aside className="cb-panel cb-aid">
          <div className="cb-panel-head"><h2>Next mix</h2></div>
          {focusTrack ? (
            <>
              <p className="cb-aid-now">
                Mixing out of <strong>{focusTrack.title}</strong>
                <span className={`cb-key cb-${focusTrack.key.slice(-1)}`}>{focusTrack.key}</span>
              </p>
              <CamelotWheel focusKey={focusTrack.key} />
              <p className="cb-aid-hint">
                Lit keys blend cleanly. Click any set track to re-anchor the wheel.
              </p>
              <EnergyArc tracks={setTracks} />
            </>
          ) : (
            <p className="cb-empty">Add a track to see compatible keys.</p>
          )}
        </aside>
      </div>
    </div>
  );
}

/* ---- energy arc ------------------------------------------------------ */

// A throwaway sparkline of where the set sits energy-wise. It's the quickest
// read on whether a set actually builds or just sits flat the whole way.
function EnergyArc({ tracks }) {
  if (tracks.length < 2) return null;
  const w = 192, h = 48, pad = 6;
  const step = (w - pad * 2) / (tracks.length - 1);
  const points = tracks.map((t, i) => {
    const x = pad + i * step;
    const y = h - pad - ((t.energy - 1) / 9) * (h - pad * 2); // energy 1..10
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  return (
    <div className="cb-arc">
      <p className="cb-eyebrow">Energy arc</p>
      <svg viewBox={`0 0 ${w} ${h}`} className="cb-arc-svg">
        <polyline points={points.join(" ")} fill="none" stroke="var(--energy)" strokeWidth="2" />
        {tracks.map((t, i) => (
          <circle key={t.id} cx={pad + i * step} cy={h - pad - ((t.energy - 1) / 9) * (h - pad * 2)} r="2.5" fill="var(--energy)" />
        ))}
      </svg>
    </div>
  );
}

/* ---- styles ---------------------------------------------------------- */
/* Scoped under .cb so nothing leaks into the host page. Data (BPM, keys,
   indices) is set in mono on purpose — it reads like the LCD on a CDJ. */
const CSS = `
.cb {
  --bg: #0d0c1c;
  --panel: #16142b;
  --panel-2: #1d1b38;
  --line: rgba(255,255,255,0.07);
  --text: #ece9fb;
  --muted: #8d89ad;
  --perfect: #5ff0d6;
  --good: #46c9b4;
  --energy: #f4a94e;
  --clash: #ff5c7a;
  --font-ui: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
  --font-mono: ui-monospace, "SF Mono", "Cascadia Code", Menlo, Consolas, monospace;
  font-family: var(--font-ui);
  background: var(--bg);
  color: var(--text);
  padding: 22px;
  border-radius: 14px;
  line-height: 1.4;
}
.cb * { box-sizing: border-box; }

.cb-head { display: flex; justify-content: space-between; align-items: flex-end; gap: 16px; flex-wrap: wrap; margin-bottom: 20px; }
.cb-eyebrow { font-size: 11px; letter-spacing: 0.18em; text-transform: uppercase; color: var(--muted); margin: 0 0 4px; }
.cb-title { font-size: 26px; font-weight: 750; letter-spacing: -0.02em; margin: 0; }
.cb-stats { display: flex; gap: 22px; margin: 0; }
.cb-stats dt { font-size: 10px; letter-spacing: 0.14em; text-transform: uppercase; color: var(--muted); }
.cb-stats dd { font-family: var(--font-mono); font-size: 20px; margin: 2px 0 0; }

.cb-grid { display: grid; grid-template-columns: 1fr 1fr 232px; gap: 14px; align-items: start; }
@media (max-width: 900px) { .cb-grid { grid-template-columns: 1fr; } }

.cb-panel { background: var(--panel); border: 1px solid var(--line); border-radius: 12px; padding: 14px; }
.cb-panel-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 12px; }
.cb-panel-head h2 { font-size: 13px; letter-spacing: 0.12em; text-transform: uppercase; color: var(--muted); margin: 0; }
.cb-count { font-family: var(--font-mono); font-size: 12px; color: var(--muted); }

.cb-controls { display: flex; gap: 8px; margin-bottom: 10px; }
.cb-search, .cb-select { background: var(--panel-2); border: 1px solid var(--line); color: var(--text); border-radius: 8px; padding: 8px 10px; font-size: 13px; font-family: inherit; }
.cb-search { flex: 1; min-width: 0; }
.cb-search::placeholder { color: var(--muted); }
.cb-select { cursor: pointer; }

.cb-toggle { display: flex; align-items: center; gap: 8px; width: 100%; background: var(--panel-2); border: 1px solid var(--line); color: var(--muted); border-radius: 8px; padding: 8px 10px; font-size: 12px; font-family: inherit; cursor: pointer; margin-bottom: 12px; transition: color 0.15s, border-color 0.15s; }
.cb-toggle:disabled { opacity: 0.4; cursor: default; }
.cb-toggle .cb-dot { width: 8px; height: 8px; border-radius: 50%; background: var(--line); }
.cb-toggle.is-on { color: var(--perfect); border-color: var(--perfect); }
.cb-toggle.is-on .cb-dot { background: var(--perfect); }

.cb-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; }

.cb-row { display: flex; align-items: center; gap: 10px; background: var(--panel-2); border: 1px solid var(--line); border-radius: 8px; padding: 9px 11px; cursor: grab; transition: border-color 0.15s, background 0.15s; }
.cb-row:hover { border-color: rgba(255,255,255,0.18); }
.cb-row:active { cursor: grabbing; }
.cb-row-main { flex: 1; min-width: 0; display: flex; flex-direction: column; }
.cb-track { font-size: 13px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.cb-artist { font-size: 11px; color: var(--muted); }
.cb-row-meta { display: flex; align-items: center; gap: 8px; }
.cb-mono { font-family: var(--font-mono); font-size: 12px; color: var(--muted); }

.cb-key { font-family: var(--font-mono); font-size: 11px; font-weight: 600; padding: 2px 6px; border-radius: 5px; }
.cb-key.cb-A { background: rgba(95,240,214,0.12); color: var(--perfect); }
.cb-key.cb-B { background: rgba(244,169,78,0.14); color: var(--energy); }

.cb-chip { font-size: 10px; letter-spacing: 0.04em; padding: 2px 7px; border-radius: 100px; white-space: nowrap; }
.tone-perfect { background: rgba(95,240,214,0.16); color: var(--perfect); }
.tone-good { background: rgba(70,201,180,0.16); color: var(--good); }
.tone-energy { background: rgba(244,169,78,0.16); color: var(--energy); }
.tone-clash { background: rgba(255,92,122,0.14); color: var(--clash); }

.cb-add, .cb-remove { flex-shrink: 0; width: 26px; height: 26px; border-radius: 7px; border: 1px solid var(--line); background: transparent; color: var(--muted); font-size: 17px; line-height: 1; cursor: pointer; transition: color 0.15s, border-color 0.15s; }
.cb-add:hover { color: var(--perfect); border-color: var(--perfect); }
.cb-remove:hover { color: var(--clash); border-color: var(--clash); }

.cb-set-row { cursor: pointer; }
.cb-set-row.is-focus { border-color: var(--text); background: var(--panel-2); }
.cb-index { width: 22px; text-align: right; flex-shrink: 0; }

.cb-transition { display: flex; justify-content: space-between; align-items: center; font-size: 10px; letter-spacing: 0.04em; padding: 3px 11px; margin: 3px 0; border-left: 2px solid; opacity: 0.9; }
.cb-transition.tone-perfect { border-color: var(--perfect); color: var(--perfect); }
.cb-transition.tone-good { border-color: var(--good); color: var(--good); }
.cb-transition.tone-energy { border-color: var(--energy); color: var(--energy); }
.cb-transition.tone-clash { border-color: var(--clash); color: var(--clash); }
.cb-transition .cb-mono { color: inherit; opacity: 0.8; }

.cb-empty { font-size: 12px; color: var(--muted); padding: 8px 2px; }
.cb-empty-set { text-align: center; padding: 28px 8px; border: 1px dashed var(--line); border-radius: 8px; }

.cb-aid-now { font-size: 13px; display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin: 0 0 12px; }
.cb-aid-now strong { font-weight: 650; }
.cb-wheel { display: block; width: 100%; max-width: 200px; margin: 0 auto; }
.cb-wheel-label { font-family: var(--font-mono); font-size: 7px; fill: #0d0c1c; text-anchor: middle; font-weight: 700; }
.cb-aid-hint { font-size: 11px; color: var(--muted); margin: 10px 0 0; }

.cb-arc { margin-top: 16px; }
.cb-arc-svg { width: 100%; height: auto; }

@media (prefers-reduced-motion: reduce) {
  .cb * { transition: none !important; }
}
`;
