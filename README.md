# DJ Crate Builder

A harmonic mixing tool for DJs, built with React. The app helps you build setlists by analysing key and tempo compatibility between tracks — so every transition is a deliberate choice, not a guess.

## The Idea

Most of the interesting logic lives in the relationship *between* tracks rather than in the tracks themselves. The Camelot Wheel system assigns every musical key a code (1A–12B), and tracks that share neighbouring codes blend cleanly. This app makes those relationships visible and actionable.

## Features

- **Crate** — your track library with artist, title, BPM and Camelot key. Searchable and sortable.
- **Set Builder** — drag tracks from the Crate into your set in the order you want to play them.
- **Harmonic Analysis** — every transition is graded automatically:
  - `Perfect` — same key
  - `Relative` — same number, major/minor swap
  - `Smooth` — one step on the Camelot Wheel
  - `Energy Lift` — a deliberate two-step jump
  - `Clash` — incompatible keys, proceed with caution
- **BPM Compatibility** — `tight` (≤3% drift), `workable` (≤6%), `jump` (beyond 6%)
- **Camelot Wheel Visualiser** — lights up the keys that blend cleanly with the current track. Click any track in the set to re-anchor the wheel.
- **Energy Arc** — a slider that maps the energy curve of your set over time.
- **Set Stats** — total tracks, average BPM, and estimated runtime.

## Tech Stack

- React (Vite)

## Keywords

DJ tools, harmonic mixing, Camelot Wheel, setlist builder, BPM matching, key compatibility, React
