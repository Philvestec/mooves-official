import type { ItemSize, ServiceId } from '@mooves/core';
import { Art, Box, Extrude, Face, GroundShadow, iso, poly, type P3 } from './iso';
import { Vehicle } from './vehicles';

const Carton = ({ at, size }: { at: P3; size: P3 }) => {
  const [x, y, z] = at;
  const [w, d, h] = size;
  const m = d * 0.42;
  const t = d * 0.16;
  return (
    <>
      <Box at={at} size={size} tone="card" />
      <Face tone="hot" side="t" d={poly([[x, y + m, z + h + 0.01], [x + w, y + m, z + h + 0.01], [x + w, y + m + t, z + h + 0.01], [x, y + m + t, z + h + 0.01]])} />
      <Face tone="hot" side="r" d={poly([[x + w + 0.01, y + m, z + h * 0.62], [x + w + 0.01, y + m + t, z + h * 0.62], [x + w + 0.01, y + m + t, z + h], [x + w + 0.01, y + m, z + h]])} />
    </>
  );
};

const Sofa = () => (
  <>
    <GroundShadow x={-0.2} y={0.2} w={9.6} d={4.4} />
    <Box at={[0, 0, 0.5]} size={[9, 1.1, 3.6]} tone="hot" />
    <Box at={[0, 1, 0.5]} size={[1.1, 3, 2.4]} tone="hot" />
    <Box at={[1.1, 1.1, 0.5]} size={[6.8, 2.9, 1]} tone="hot" />
    <Box at={[1.15, 1.1, 1.5]} size={[3.3, 2.8, 0.7]} tone="hot" />
    <Box at={[4.55, 1.1, 1.5]} size={[3.3, 2.8, 0.7]} tone="hot" />
    <Box at={[7.9, 1, 0.5]} size={[1.1, 3, 2.4]} tone="hot" />
    <Box at={[0.3, 3.4, 0]} size={[0.4, 0.4, 0.5]} tone="dark" />
    <Box at={[8.3, 3.4, 0]} size={[0.4, 0.4, 0.5]} tone="dark" />
  </>
);

const House = () => {
  const win = (x: number, z: number) => <Face key={`${x}${z}`} tone="glass" side="l" d={poly([[x, 6.01, z], [x, 6.01, z + 1.4], [x + 1.2, 6.01, z + 1.4], [x + 1.2, 6.01, z]])} />;
  return (
    <>
      <GroundShadow x={-0.3} y={0.4} w={7.6} d={6.4} />
      <Box at={[0, 0, 0]} size={[7, 6, 5]} />
      <Extrude y={-0.4} depth={6.8} profile={[[-0.5, 4.9], [3.5, 8.2], [7.5, 4.9]]} tone="hot" />
      <Face tone="body" side="l" d={poly([[0.2, 6.41, 4.95], [3.5, 6.41, 7.65], [6.8, 6.41, 4.95]])} />
      <Box at={[1.4, 1, 6]} size={[1, 1, 2.2]} tone="dark" />
      {[win(0.8, 2.8), win(5, 2.8), win(5, 0.7)]}
      <Face tone="hot" side="l" d={poly([[2.8, 6.01, 0], [2.8, 6.01, 2.6], [4.2, 6.01, 2.6], [4.2, 6.01, 0]])} />
      <Face tone="glass" side="r" d={poly([[7.01, 1.2, 2.4], [7.01, 4.6, 2.4], [7.01, 4.6, 4], [7.01, 1.2, 4]])} />
    </>
  );
};

const Armchair = () => (
  <>
    <GroundShadow x={-0.2} y={0.2} w={5.4} d={4.6} />
    <Box at={[0, 0, 0.5]} size={[4.8, 1, 4.2]} />
    <Box at={[0, 1, 0.5]} size={[0.9, 3, 2.4]} />
    <Box at={[0.9, 1, 0.5]} size={[3, 3, 1.6]} tone="soft" />
    <Box at={[3.9, 1, 0.5]} size={[0.9, 3, 2.4]} />
    {/* Sold tag */}
    <path d={`M${iso([4.4, 1, 4.6]).join(' ')}l1.6 -1.2`} className="f-string" />
    <g transform={`translate(${iso([4.4, 1, 4.6])[0] + 1.5} ${iso([4.4, 1, 4.6])[1] - 3.1}) rotate(14)`}>
      <path d="M0 1.9 L1.2 0.4 H4.8 V3.4 H1.2 Z" className="f f-hot-t" />
      <circle cx="1.35" cy="1.9" r="0.32" className="f-hole" />
    </g>
  </>
);

const Skip = () => (
  <>
    <GroundShadow x={0.6} y={0.3} w={8.2} d={4.6} />
    <Face tone="dark" side="t" d={poly([[0.3, 0, 3.4], [9, 0, 3.4], [9, 4, 3.4], [0.3, 4, 3.4]])} />
    <Box at={[1.6, 0.8, 3]} size={[2, 2.2, 1.8]} tone="card" />
    <Box at={[4, 0.6, 3]} size={[3.4, 0.7, 2.6]} />
    <Box at={[5.6, 1.6, 3]} size={[1.6, 1.8, 1.2]} tone="soft" />
    <Extrude depth={4} profile={[[1.7, 0], [0, 3.4], [0.3, 3.4], [1.95, 0.1]]} tone="hot" />
    <Face tone="hot" side="l" d={poly([[1.7, 4, 0], [0, 4, 3.4], [9.3, 4, 3.4], [7.6, 4, 0]])} />
    <Face tone="hot" side="r" d={poly([[7.6, 0, 0], [9.3, 0, 3.4], [9.3, 4, 3.4], [7.6, 4, 0]])} />
    <path d={poly([[0.1, 4.02, 3], [9.2, 4.02, 3]])} className="f-line" />
  </>
);

const Donation = () => (
  <>
    <GroundShadow x={-0.2} y={0.2} w={6.6} d={5} />
    <Face tone="dark" side="t" d={poly([[0, 0, 3], [6, 0, 3], [6, 4.4, 3], [0, 4.4, 3]])} />
    <Box at={[0.7, 0.8, 2]} size={[1.7, 2.6, 3]} tone="hot" />
    <Box at={[2.6, 0.8, 2]} size={[0.9, 2.6, 3.6]} />
    <Box at={[3.7, 0.8, 2]} size={[1.6, 2.6, 2.3]} tone="soft" />
    <Face tone="card" side="l" d={poly([[0, 4.4, 0], [6, 4.4, 0], [6, 4.4, 3], [0, 4.4, 3]])} />
    <Face tone="card" side="r" d={poly([[6, 0, 0], [6, 4.4, 0], [6, 4.4, 3], [6, 0, 3]])} />
    <Face tone="card" side="t" d={poly([[0, 4.4, 3], [6, 4.4, 3], [6.2, 5.8, 2.4], [-0.2, 5.8, 2.4]])} />
    <Face tone="card" side="t" d={poly([[6, 0, 3], [6, 4.4, 3], [7.4, 4.6, 2.4], [7.4, -0.2, 2.4]])} />
  </>
);

const Container = () => (
  <>
    <GroundShadow x={-0.2} y={0.3} w={9.6} d={4.6} />
    <Box at={[0, 0, 0]} size={[9, 4.2, 4.6]} tone="hot" />
    {Array.from({ length: 11 }, (_, i) => <path key={i} d={poly([[0.8 + i * 0.75, 4.22, 0.35], [0.8 + i * 0.75, 4.22, 4.25]])} className="f-line" />)}
    <path d={poly([[9.02, 2.1, 0.2], [9.02, 2.1, 4.4]])} className="f-line" />
    {[0.7, 1.5, 2.7, 3.5].map((y) => <path key={y} d={poly([[9.04, y, 0.3], [9.04, y, 4.3]])} className="f-rod" />)}
  </>
);

const Pallet = () => (
  <>
    <GroundShadow x={-0.2} y={0.2} w={7.2} d={6.2} />
    {[0, 2.5, 5].map((y) => <Box key={y} at={[0, y, 0]} size={[6.6, 0.8, 0.6]} tone="card" />)}
    <Box at={[-0.1, -0.1, 0.6]} size={[6.8, 6, 0.3]} tone="card" />
    <Carton at={[0.1, 0.1, 0.9]} size={[3.1, 2.7, 2.2]} />
    <Carton at={[3.3, 0.1, 0.9]} size={[3.1, 2.7, 2.2]} />
    <Carton at={[0.1, 2.9, 0.9]} size={[3.1, 2.7, 2.2]} />
    <Carton at={[3.3, 2.9, 0.9]} size={[3.1, 2.7, 2.2]} />
    <Carton at={[0.1, 0.1, 3.1]} size={[3.1, 2.7, 2.2]} />
    <Carton at={[3.3, 0.1, 3.1]} size={[3.1, 2.7, 2.2]} />
    <Box at={[0.1, 2.9, 3.1]} size={[3.1, 2.7, 1.5]} tone="hot" />
  </>
);

const Toolbox = () => (
  <>
    <GroundShadow x={-0.2} y={0.2} w={7.4} d={3.8} />
    <Box at={[0, 0, 0]} size={[7, 3.4, 2.4]} tone="hot" />
    <Extrude depth={3.4} profile={[[0, 2.45], [0.9, 3.7], [6.1, 3.7], [7, 2.45]]} tone="dark" />
    <Box at={[1.8, 1.4, 3.7]} size={[0.5, 0.6, 1]} tone="body" />
    <Box at={[4.7, 1.4, 3.7]} size={[0.5, 0.6, 1]} tone="body" />
    <Box at={[1.8, 1.4, 4.7]} size={[3.4, 0.6, 0.5]} tone="body" />
    <Face tone="body" side="l" d={poly([[1.3, 3.42, 1.8], [2.1, 3.42, 1.8], [2.1, 3.42, 2.8], [1.3, 3.42, 2.8]])} />
    <Face tone="body" side="l" d={poly([[4.9, 3.42, 1.8], [5.7, 3.42, 1.8], [5.7, 3.42, 2.8], [4.9, 3.42, 2.8]])} />
  </>
);

export const ServiceArt = ({ id }: { id: ServiceId }) => {
  switch (id) {
    case 'instant_delivery': return <Vehicle kind="bike" />;
    case 'parcel': return <Art box={[-5.4, -5.4, 11, 11.4]}><GroundShadow x={-0.2} y={0.2} w={6} d={5.4} /><Carton at={[0, 0, 0]} size={[5.6, 4.8, 3.6]} /><Carton at={[0.6, 0.8, 3.61]} size={[2.6, 2.2, 1.7]} /></Art>;
    case 'bulky_item': return <Art box={[-4.4, -4.8, 13, 12.2]}><Sofa /></Art>;
    case 'house_removal': return <Art box={[-7.2, -8.6, 15, 16.2]}><House /></Art>;
    case 'marketplace_collection': return <Art box={[-4.6, -7.4, 13, 12.6]}><Armchair /></Art>;
    case 'waste_removal': return <Art box={[-4.6, -4.8, 13.6, 12.4]}><Skip /></Art>;
    case 'recycling_donation': return <Art box={[-6, -5, 13, 11.6]}><Donation /></Art>;
    case 'storage': return <Art box={[-4.4, -5.2, 13, 12.6]}><Container /></Art>;
    case 'freight': return <Art box={[-6, -5.6, 12.6, 13]}><Pallet /></Art>;
    case 'task': return <Art box={[-4, -6.4, 11.4, 12.8]}><Toolbox /></Art>;
  }
};

const S: Record<ItemSize, P3> = { envelope: [3, 2.2, 0.25], small: [2.4, 2, 1.5], medium: [3.4, 3, 2.6], large: [4.4, 3.8, 3.6], xl: [6, 4.2, 4.6] };
export const SizeArt = ({ size }: { size: ItemSize }) => (
  <Art box={[-4, -5, 9.8, 10.6]}>
    <Carton at={[0, 0, 0]} size={S[size]} />
  </Art>
);
