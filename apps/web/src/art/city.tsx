import type { VehicleClass } from '@mooves/core';
import { memo, useMemo, type ReactNode } from 'react';
import { iso, poly, type P2, type P3 } from './iso';

const hash = (s: string) => [...s].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0, 2166136261);
const random = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const N = 7; // blocks each way
const B = 10; // block size
const R = 3.4; // road width
const STEP = B + R;
const roadLine = (i: number) => i * STEP - R / 2;

type Solid = { x: number; y: number; w: number; d: number; h: number; kind: 'plain' | 'from' | 'to' };

const windows = (s: Solid, face: 'l' | 'r') => {
  const len = face === 'l' ? s.w : s.d;
  const cols = Math.max(1, Math.floor(len / 1.25));
  const rows = Math.max(1, Math.floor((s.h - 0.8) / 1.5));
  const gap = len / cols;
  let d = '';
  for (let c = 0; c < cols; c++)
    for (let r = 0; r < rows; r++) {
      const a = gap * (c + 0.25);
      const b = gap * (c + 0.75);
      const z = 0.8 + r * 1.5;
      d += face === 'l' ? poly([[s.x + a, s.y + s.d, z], [s.x + b, s.y + s.d, z], [s.x + b, s.y + s.d, z + 0.85], [s.x + a, s.y + s.d, z + 0.85]]) : poly([[s.x + s.w, s.y + a, z], [s.x + s.w, s.y + b, z], [s.x + s.w, s.y + b, z + 0.85], [s.x + s.w, s.y + a, z + 0.85]]);
    }
  return d;
};

const Building = ({ s }: { s: Solid }) => {
  const { x, y, w, d, h } = s;
  const c = s.kind === 'plain' ? '' : ' hot';
  return (
    <g className={`bld${c}`}>
      <path className="b-l" d={poly([[x, y + d, 0], [x + w, y + d, 0], [x + w, y + d, h], [x, y + d, h]])} />
      <path className="b-r" d={poly([[x + w, y, 0], [x + w, y + d, 0], [x + w, y + d, h], [x + w, y, h]])} />
      <path className="b-t" d={poly([[x, y, h], [x + w, y, h], [x + w, y + d, h], [x, y + d, h]])} />
      <path className="b-rim" d={poly([[x + 0.4, y + 0.4, h], [x + w - 0.4, y + 0.4, h], [x + w - 0.4, y + d - 0.4, h], [x + 0.4, y + d - 0.4, h]])} />
      <path className="b-wl" d={windows(s, 'l')} />
      <path className="b-wr" d={windows(s, 'r')} />
    </g>
  );
};

const Tree = ({ x, y }: { x: number; y: number }) => {
  const [a, b] = iso([x, y, 0]);
  return (
    <g>
      <path d={`M${a} ${b}V${b - 1.6}`} className="tree-stem" />
      <circle cx={a} cy={b - 2.3} r={1.15} className="tree" />
    </g>
  );
};

const along = (pts: P2[], t: number) => {
  const lens = pts.slice(1).map((p, i) => Math.abs(p[0] - pts[i]![0]) + Math.abs(p[1] - pts[i]![1]));
  let left = Math.min(1, Math.max(0, t)) * lens.reduce((a, b) => a + b, 0);
  for (let i = 0; i < lens.length; i++) {
    const a = pts[i]!;
    const b = pts[i + 1]!;
    if (left <= lens[i]! || i === lens.length - 1) {
      const k = lens[i] ? Math.min(1, left / lens[i]!) : 0;
      return { at: [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k] as P2, dir: b[0] !== a[0] ? 'x' : 'y', index: i, sign: Math.sign(b[0] - a[0] + b[1] - a[1]) || 1 };
    }
    left -= lens[i]!;
  }
  return { at: pts[0]!, dir: 'x', index: 0, sign: 1 };
};

const pathOf = (pts: P2[]) => {
  const q = pts.map(([x, y]) => iso([x, y, 0]));
  let d = `M${q[0]!.join(' ')}`;
  for (let i = 1; i < q.length - 1; i++) {
    const [a, b, c] = [q[i - 1]!, q[i]!, q[i + 1]!];
    const near = (from: P2, to: P2) => { const l = Math.hypot(to[0] - from[0], to[1] - from[1]); const k = Math.min(2.4, l / 2) / l; return [from[0] + (to[0] - from[0]) * k, from[1] + (to[1] - from[1]) * k]; };
    d += `L${near(b, a).join(' ')}Q${b.join(' ')} ${near(b, c).join(' ')}`;
  }
  return `${d}L${q.at(-1)!.join(' ')}`;
};

const plan = (seedText: string, crop: 'tall' | 'wide') => {
  const rnd = random(hash(seedText));
  // Phones read top to bottom, wide screens right to left, so the trip runs along the longer side.
  const from: P2 = crop === 'tall' ? [2 + Math.floor(rnd() * 2), 1] : [4 + Math.floor(rnd() * 1.6), 1];
  const to: P2 = crop === 'tall' ? [from[0] + 1, 4] : [2, 4 + Math.floor(rnd() * 1.6)];
  const startY = roadLine(from[1] + 1);
  const sx = from[0] * STEP + B / 2;
  const ex = to[0] * STEP + B / 2;
  const start: P2[] = [[sx, startY - R / 2 + 0.4], [sx, startY]];
  let route: P2[];
  if (crop === 'tall') {
    const side = roadLine(to[0] + 1);
    const doorY = to[1] * STEP + B / 2;
    route = [...start, [side, startY], [side, doorY], [side - R / 2 + 0.4, doorY]];
  } else {
    const midX = roadLine(3 + Math.floor(rnd() * 2));
    const endY = roadLine(to[1] + 1);
    route = [...start, [midX, startY], [midX, endY], [ex, endY], [ex, endY - R / 2 + 0.4]];
  }
  const samples = Array.from({ length: 60 }, (_, i) => along(route, i / 59).at);
  /** Would a tall building here stand between the viewer and the route? */
  const hides = (x: number, y: number) => samples.some(([px, py]) => x + B - px > 0 && x - px < 8 && y + B - py > 0 && y - py < 8);

  const solids: Solid[] = [];
  const parks: P2[] = [];
  const trees: P2[] = [];
  for (let i = 0; i < N; i++)
    for (let j = 0; j < N; j++) {
      const x = i * STEP;
      const y = j * STEP;
      const end = i === from[0] && j === from[1] ? 'from' : i === to[0] && j === to[1] ? 'to' : undefined;
      if (end) {
        solids.push({ x: x + 1.8, y: y + 1.8, w: 6.4, d: 6.4, h: end === 'to' ? 11 : 9, kind: end });
        continue;
      }
      // Keep the blocks in front of the route low, so the line stays readable.
      const beforeRoute = hides(x, y) || [from, to].some(([a, b]) => i >= a && i <= a + 1 && j >= b && j <= b + 1);
      const roll = rnd();
      if (roll < 0.17) {
        parks.push([x, y]);
        for (let k = 0; k < 4; k++) trees.push([x + 1.6 + rnd() * 6.8, y + 1.6 + rnd() * 6.8]);
      } else if (roll < 0.55) {
        const h = 3.5 + (beforeRoute ? -0.8 + rnd() : rnd() * 9);
        solids.push({ x: x + 1, y: y + 1, w: 8, d: 8, h, kind: 'plain' });
      } else {
        for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]] as P2[]) if (rnd() > 0.12) solids.push({ x: x + 0.8 + a * 4.5, y: y + 0.8 + b * 4.5, w: 3.8, d: 3.8, h: 2.4 + rnd() * (beforeRoute ? 0.9 : 8), kind: 'plain' });
        else trees.push([x + 2.7 + a * 4.5, y + 2.7 + b * 4.5]);
      }
    }
  return { route, solids, parks, trees };
};

const VEHICLE_SIZE: Record<VehicleClass, P3> = { bike: [2.4, 1, 1.4], car: [3.2, 1.7, 1.3], small_van: [4, 2, 2.1], luton_van: [4.8, 2.2, 2.8], truck_7_5t: [6, 2.4, 3.1] };

const MiniVehicle = ({ at, dir, sign, kind }: { at: P2; dir: string; sign: number; kind: VehicleClass }) => {
  const [l, w, h] = VEHICLE_SIZE[kind];
  const [dx, dy] = dir === 'x' ? [l, w] : [w, l];
  const x = at[0] - dx / 2;
  const y = at[1] - dy / 2;
  const box = (bx: number, by: number, z: number, a: number, b: number, c: number, tone: string) => (
    <g className={tone}>
      <path className="b-l" d={poly([[bx, by + b, z], [bx + a, by + b, z], [bx + a, by + b, z + c], [bx, by + b, z + c]])} />
      <path className="b-r" d={poly([[bx + a, by, z], [bx + a, by + b, z], [bx + a, by + b, z + c], [bx + a, by, z + c]])} />
      <path className="b-t" d={poly([[bx, by, z + c], [bx + a, by, z + c], [bx + a, by + b, z + c], [bx, by + b, z + c]])} />
    </g>
  );
  const cab = l * 0.3;
  const parts = dir === 'x'
    ? sign > 0 ? [box(x, y, 0.4, l - cab, w, h, 'v-load'), box(x + l - cab, y, 0.4, cab, w, h * 0.72, 'v-cab')] : [box(x, y, 0.4, cab, w, h * 0.72, 'v-cab'), box(x + cab, y, 0.4, l - cab, w, h, 'v-load')]
    : sign > 0 ? [box(x, y, 0.4, w, l - cab, h, 'v-load'), box(x, y + l - cab, 0.4, w, cab, h * 0.72, 'v-cab')] : [box(x, y, 0.4, w, cab, h * 0.72, 'v-cab'), box(x, y + cab, 0.4, w, l - cab, h, 'v-load')];
  return <g className="mini">{parts.map((p, i) => <g key={i}>{p}</g>)}</g>;
};

const Ground = memo(({ parks }: { parks: P2[] }) => {
  const span = N * STEP;
  const blocks: ReactNode[] = [];
  for (let i = -1; i <= N; i++) for (let j = -1; j <= N; j++) {
    const park = parks.some((p) => p[0] === i * STEP && p[1] === j * STEP);
    blocks.push(<path key={`${i}.${j}`} className={park ? 'g-park' : 'g-block'} d={poly([[i * STEP, j * STEP, 0], [i * STEP + B, j * STEP, 0], [i * STEP + B, j * STEP + B, 0], [i * STEP, j * STEP + B, 0]])} />);
  }
  const lanes = Array.from({ length: N + 1 }, (_, i) => [[[-STEP, roadLine(i)], [span + STEP, roadLine(i)]], [[roadLine(i), -STEP], [roadLine(i), span + STEP]]] as [P2, P2][]).flat();
  return (
    <>
      <path className="g-road" d={poly([[-STEP * 2, -STEP * 2, 0], [span + STEP * 2, -STEP * 2, 0], [span + STEP * 2, span + STEP * 2, 0], [-STEP * 2, span + STEP * 2, 0]])} />
      {lanes.map(([a, b], i) => <path key={i} className="g-lane" d={`M${iso([...a, 0]).join(' ')}L${iso([...b, 0]).join(' ')}`} />)}
      {blocks}
    </>
  );
});

/**
 * Original illustrated city. The street plan is generated from the job itself, so each trip
 * has its own picture, but it is an illustration: `progress` is real, the streets are not.
 */
export const City = ({ seed, progress, vehicle = 'small_van', label, crop = 'tall', bare }: { seed: string; progress?: number; vehicle?: VehicleClass; label: string; crop?: 'tall' | 'wide'; bare?: boolean }) => {
  const p = useMemo(() => plan(seed, crop), [seed, crop]);
  const d = useMemo(() => pathOf(p.route), [p]);
  const here = progress === undefined ? undefined : along(p.route, progress);
  const done = here ? pathOf([...p.route.slice(0, here.index + 1), here.at].length > 1 ? [...p.route.slice(0, here.index + 1), here.at] : [p.route[0]!, p.route[0]!]) : undefined;
  const items = [
    ...p.solids.map((s, i) => ({ depth: s.x + s.w / 2 + s.y + s.d / 2, node: <Building key={`b${i}`} s={s} /> })),
    ...p.trees.map(([x, y], i) => ({ depth: x + y, node: <Tree key={`t${i}`} x={x} y={y} /> })),
    ...(here ? [{ depth: here.at[0] + here.at[1], node: <MiniVehicle key="v" at={here.at} dir={here.dir} sign={here.sign} kind={vehicle} /> }] : []),
  ].sort((a, b) => a.depth - b.depth);
  const marker = (kind: 'from' | 'to') => {
    const s = p.solids.find((x) => x.kind === kind)!;
    const [x, y] = iso([s.x + s.w / 2, s.y + s.d / 2, s.h]);
    return (
      <g transform={`translate(${x} ${y})`} className={`pin pin-${kind}`}>
        <path d="M0 0C-1.2 -2.2 -3.4 -3.3 -3.4 -6A3.4 3.4 0 0 1 3.4 -6C3.4 -3.3 1.2 -2.2 0 0Z" />
        {kind === 'from' ? <circle cy={-6} r={1.3} /> : <rect x={-1.2} y={-7.2} width={2.4} height={2.4} />}
      </g>
    );
  };
  return (
    <svg className="city" viewBox={crop === 'tall' ? '-36 2 72 80' : '-62 14 124 62'} preserveAspectRatio="xMidYMid slice" role="img" aria-label={label}>
      <Ground parks={p.parks} />
      {bare ? null : <path d={d} className="route route-bed" />}
      {bare ? null : <path d={d} className={`route${here ? ' route-ahead' : ''}`} />}
      {done ? <path d={done} className="route" /> : null}
      {items.map((x) => x.node)}
      {bare ? null : <path d={d} className="route route-ghost" />}
      {bare ? null : marker('from')}
      {bare ? null : marker('to')}
    </svg>
  );
};
