import type { ReactNode } from 'react';

/**
 * Tiny isometric drawing kit. Every illustration in Mooves (city, vehicles, services) is
 * built from these projected solids, so they share one light source and one perspective.
 */
export type P3 = [x: number, y: number, z: number];
export type P2 = [x: number, y: number];
const C = 0.8660254;
export const iso = ([x, y, z]: P3): P2 => [(x - y) * C, (x + y) * 0.5 - z];
const n = (v: number) => Math.round(v * 100) / 100;
export const poly = (pts: P3[]) => `M${pts.map((p) => iso(p).map(n).join(' ')).join('L')}Z`;

/** Shade classes: `t` faces up, `l` faces lower left, `r` faces lower right. */
export type Tone = 'body' | 'hot' | 'dark' | 'glass' | 'card' | 'soft';
export const Face = ({ d, tone, side }: { d: string; tone: Tone; side: 't' | 'l' | 'r' }) => <path d={d} className={`f f-${tone}-${side}`} />;

export const Box = ({ at: [x, y, z], size: [w, d, h], tone = 'body' }: { at: P3; size: P3; tone?: Tone }) => (
  <>
    <Face tone={tone} side="l" d={poly([[x, y + d, z], [x + w, y + d, z], [x + w, y + d, z + h], [x, y + d, z + h]])} />
    <Face tone={tone} side="r" d={poly([[x + w, y, z], [x + w, y + d, z], [x + w, y + d, z + h], [x + w, y, z + h]])} />
    <Face tone={tone} side="t" d={poly([[x, y, z + h], [x + w, y, z + h], [x + w, y + d, z + h], [x, y + d, z + h]])} />
  </>
);

/** A side profile in (x, z), listed clockwise from the bottom left, pulled across `depth`. */
export const Extrude = ({ profile, y = 0, depth, tone = 'body', at = [0, 0] }: { profile: P2[]; y?: number; depth: number; tone?: Tone; at?: P2 }) => {
  const pts = profile.map(([x, z]) => [x + at[0], z + at[1]] as P2);
  return (
    <>
      {pts.map((a, i) => {
        const b = pts[(i + 1) % pts.length]!;
        const nx = -(b[1] - a[1]);
        const nz = b[0] - a[0];
        if (nx + nz <= 0.001) return null;
        return <Face key={i} tone={tone} side={nz > nx ? 't' : 'r'} d={poly([[a[0], y, a[1]], [b[0], y, b[1]], [b[0], y + depth, b[1]], [a[0], y + depth, a[1]]])} />;
      })}
      <Face tone={tone} side="l" d={poly(pts.map(([x, z]) => [x, y + depth, z]))} />
    </>
  );
};

/** A circle standing in the x-z plane, such as a wheel. */
export const disc = (cx: number, y: number, cz: number, r: number, steps = 28) =>
  poly(Array.from({ length: steps }, (_, i) => [cx + r * Math.cos((i / steps) * 2 * Math.PI), y, cz + r * Math.sin((i / steps) * 2 * Math.PI)] as P3));

export const Wheel = ({ x, y, r = 0.85 }: { x: number; y: number; r?: number }) => (
  <>
    <path d={disc(x, y - 0.5, r, r)} className="f f-tyre-in" />
    <path d={disc(x, y, r, r)} className="f f-tyre" />
    <path d={disc(x, y + 0.01, r, r * 0.52)} className="f f-hub" />
  </>
);

export const GroundShadow = ({ x, y, w, d }: { x: number; y: number; w: number; d: number }) => <path d={poly([[x, y, 0], [x + w, y, 0], [x + w, y + d, 0], [x, y + d, 0]])} className="f-shadow" />;

export const Art = ({ box, label, children, className }: { box: [number, number, number, number]; label?: string; children: ReactNode; className?: string }) => (
  <svg viewBox={box.join(' ')} className={`art ${className ?? ''}`} role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
    {children}
  </svg>
);
