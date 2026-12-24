# Mooves design system

Source: `apps/web/src/styles.css` (tokens at the top), `ui.tsx` (components), `art/` (drawings), `icons.tsx`.

## Three directions we compared

| | A. Isometric street (built) | B. Departure board | C. Waybill |
|---|---|---|---|
| Idea | The job happens in a small city you can see | Every job is a line on a board: time, place, status | Every job is a paper docket that gets stamped as it goes |
| Colour | White and black, one orange | Yellow on black throughout | White paper, blue carbon ink, red stamp |
| Type | Archivo, wide for headlines | Condensed grotesque, large numerals | Slab serif with a typewriter hand |
| Layout | Scene on top, facts in a sheet below | Dense rows, no pictures | One tall ticket, torn into customer and driver halves |
| Best at | Showing a first-time customer what is happening | Dispatchers with fifty jobs | Trust, receipts and proof |
| Weak at | Needs careful drawing, heavier screens | Cold for someone moving house | Slow to scan, easily looks like a gimmick |
| Fit with your references | Closest to four of the six | Closest to "Move." | None |

**Chosen: A**, because the largest group is people who book rarely and want to know where their things are. Two ideas from B survived: dense tables in operations and business, and time-first rows. From C: the handover codes and the receipt. B and C were compared as written directions and were not built. **Status: PROPOSED**, for the founder to approve.

## Rules
1. Orange means one of two things: the main action, or the thing that is moving. Nothing decorative is orange.
2. One main action per screen. Drivers slide to commit.
3. Every number a customer sees includes VAT.
4. Plain words. No labels above headings, no status codes, no internal names.
5. If it does not work yet, the screen says so.

## Tokens
| Token | Light | Dark | Use |
|---|---|---|---|
| `--bg` / `--card` | #f1f2f4 / #fff | #000 / #17191d | page, panels |
| `--ink` / `--ink-2` | #000 / #565b66 | #fff / #a5abb5 | text, secondary text |
| `--hot` | #ff5b1f | #ff5b1f | main action, movement. Text on it is black |
| `--hot-ink` | #c23a06 | #ff8450 | orange text on a plain background |
| `--ok` / `--bad` | #0a7548 / #c2261d | #5fd39f / #ff8d84 | outcomes, always with words |
| `--edge` | #8b919c | #70757f | field borders |

Radii follow nesting: sheets 28, cards 20, controls 14. Type is Archivo, one variable family: wide and bold for headlines and money, normal width for everything else. Body text is 16px. Fields are 16px so iPhones do not zoom.

Drivers start in dark because they work at night. Anyone can choose light, dark or match-device in Profile.

## Layouts
Phone: floating black bar with one orange centre action. Desktop customers and drivers: top navigation, scene beside facts. Desktop business and operations: left rail and tables.

## Artwork
The city, vehicles, item sizes and service pictures are drawn in code from one isometric grid (`art/iso.tsx`), so they scale, follow the theme and carry no licence. The horned M is redrawn from your logo file.

## Accessibility
Checked with axe (WCAG 2.0, 2.1 and 2.2 A and AA rules) on 27 screens at phone and desktop width: no violations. Text over the drawn maps cannot be judged by the tool and was checked by eye. Sliders also work with Enter and Space. Reduced motion is respected. Not yet done: a screen reader session, or testing with disabled users.
