# Mooves design system

Source: `apps/web/src/styles.css` (tokens at `:root`), `ui.tsx` (components).

## Brand
Bull-horn "M" logo redrawn as SVG (`Logo`). Black and white lead; one sharp accent.

## Tokens
| Token | Light | Dark | Use |
|---|---|---|---|
| `--bg` | #ffffff | #0b0b0c | page |
| `--surface` / `--surface-2` | #f4f4f2 / #ebebe8 | #161618 / #202023 | panels, inputs groups |
| `--ink` | #0b0b0c | #f4f4f2 | text, primary buttons |
| `--muted` | #5b5b60 | #a3a3aa | secondary text |
| `--line` | #d9d9d4 | #2c2c30 | borders |
| `--accent` | #ff5b1f | #ff5b1f | the one action/status highlight |
| `--ok` `--warn` `--bad` | green/amber/red | lighter variants | status badges only |
Type: Space Grotesk (display, prices, codes) + Inter (UI). Body 16px; inputs 16px (no iOS zoom); min 13px.
Radius 10px controls, 12–16px surfaces, pill buttons. Targets ≥44px. Focus ring 3px accent.

## Components
`Button` (primary/secondary/ghost/danger, busy spinner), `Field` (visible label + hint), `ErrorNote` (role=alert), `StateBadge`, `Timeline`, `Empty`, `CityMap`, `Money`, skeleton loaders, combobox place picker with keyboard support.

## States every screen handles
Loading (skeleton), empty (with next step), populated, validation error (server message shown at the field group), network error (HTTP client), permission error (403 message), expired session (HTTP client clears session and shows sign-in), disabled actions while busy, success (state change visible in timeline).

## Principles applied
Recognition over recall (place picker, item size examples), Hick (6 live services, rest marked "Coming next"), Fitts (full-width primary actions in quote and driver step cards), Doherty (sandbox operations are synchronous; no artificial delays), reduced motion respected.
