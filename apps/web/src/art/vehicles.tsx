import type { VehicleClass } from '@mooves/core';
import { Art, Box, disc, Extrude, Face, GroundShadow, iso, poly, Wheel, type P3 } from './iso';

const D = 3.6; // vehicle width

const Van = () => (
  <>
    <GroundShadow x={-0.4} y={0.4} w={10.6} d={D + 0.6} />
    <Extrude depth={D} profile={[[0, 0.7], [0, 4.3], [0.4, 4.6], [6.6, 4.6], [8.5, 2.7], [9.9, 2.3], [10, 0.7]]} />
    <Face tone="glass" side="r" d={poly([[6.85, 0.35, 4.38], [8.35, 0.35, 2.88], [8.35, D - 0.35, 2.88], [6.85, D - 0.35, 4.38]])} />
    <Face tone="glass" side="l" d={poly([[5.5, D + 0.01, 2.7], [5.5, D + 0.01, 4.1], [6.6, D + 0.01, 4.1], [7.9, D + 0.01, 2.7]])} />
    <Face tone="hot" side="l" d={poly([[0, D + 0.01, 1.7], [0, D + 0.01, 2.25], [9.9, D + 0.01, 2.0], [9.95, D + 0.01, 1.5]])} />
    <Face tone="dark" side="r" d={poly([[10.01, 0.2, 0.7], [10.01, D - 0.2, 0.7], [10.01, D - 0.2, 1.2], [10.01, 0.2, 1.2]])} />
    <Face tone="card" side="t" d={poly([[10.02, D - 1, 1.5], [10.02, D - 0.25, 1.5], [9.97, D - 0.25, 2], [9.97, D - 1, 2]])} />
    <path d={poly([[3.2, D + 0.02, 0.9], [3.2, D + 0.02, 4.2]])} className="f-line" />
    <path d={poly([[5.3, D + 0.02, 0.9], [5.3, D + 0.02, 4.2]])} className="f-line" />
    <Wheel x={2.1} y={D} />
    <Wheel x={8.0} y={D} />
  </>
);

const BoxTruck = ({ length, height }: { length: number; height: number }) => {
  const cab = length + 0.3;
  return (
    <>
      <GroundShadow x={-0.4} y={0.4} w={cab + 3.8} d={D + 0.7} />
      <Box at={[0, 0.2, 0.9]} size={[cab + 0.4, D - 0.4, 0.5]} tone="dark" />
      <Extrude depth={D} profile={[[cab, 0.8], [cab, 4.1], [cab + 1.7, 4.1], [cab + 2.7, 2.6], [cab + 3.2, 2.3], [cab + 3.2, 0.8]]} />
      <Face tone="glass" side="r" d={poly([[cab + 1.85, 0.3, 3.88], [cab + 2.6, 0.3, 2.75], [cab + 2.6, D - 0.3, 2.75], [cab + 1.85, D - 0.3, 3.88]])} />
      <Face tone="glass" side="l" d={poly([[cab + 0.5, D + 0.01, 2.5], [cab + 0.5, D + 0.01, 3.7], [cab + 1.65, D + 0.01, 3.7], [cab + 2.4, D + 0.01, 2.5]])} />
      <Face tone="dark" side="r" d={poly([[cab + 3.21, 0.2, 0.8], [cab + 3.21, D - 0.2, 0.8], [cab + 3.21, D - 0.2, 1.3], [cab + 3.21, 0.2, 1.3]])} />
      <Box at={[0, -0.15, 1.4]} size={[length, D + 0.3, height]} tone="hot" />
      <path d={LOGO_ON_SIDE(length, height)} className="f-livery" />
      <Wheel x={1.9} y={D} />
      {length > 9 ? <Wheel x={3.9} y={D} /> : null}
      <Wheel x={cab + 1.7} y={D} />
    </>
  );
};

/** The Mooves M painted on the side of the load box. */
const LOGO_ON_SIDE = (length: number, height: number) => {
  const k = height * 0.0062;
  const cx = length / 2 - 0.48 * 100 * k;
  const y = D + 0.17;
  const M: [number, number][] = [[0, 0], [0, 62], [14, 62], [48, 36], [82, 62], [96, 62], [96, 0], [80, 0], [80, 42], [48, 18], [16, 42], [16, 0]];
  return poly(M.map(([a, b]) => [cx + a * k, y, 1.4 + height * 0.3 + b * k] as P3));
};

const Car = () => (
  <>
    <GroundShadow x={-0.3} y={0.4} w={9} d={D + 0.4} />
    <Extrude depth={D} profile={[[0, 0.7], [0, 2.1], [0.5, 2.4], [8, 2.2], [8.5, 1.6], [8.5, 0.7]]} tone="hot" />
    <Extrude y={0.3} depth={D - 0.6} profile={[[0.7, 2.35], [1.7, 3.7], [5, 3.7], [6.4, 2.3]]} tone="glass" />
    <Extrude y={0.3} depth={D - 0.6} profile={[[1.6, 3.6], [1.75, 3.8], [4.95, 3.8], [5.1, 3.6]]} tone="hot" />
    <path d={poly([[3.5, D - 0.28, 2.4], [3.5, D - 0.28, 3.65]])} className="f-line" />
    <Wheel x={1.8} y={D} r={0.8} />
    <Wheel x={6.8} y={D} r={0.8} />
  </>
);

const Bike = () => {
  const y = 1.4;
  const line = (...pts: [number, number][]) => `M${pts.map(([x, z]) => iso([x, y, z]).map((v) => v.toFixed(2)).join(' ')).join('L')}`;
  return (
    <>
      <GroundShadow x={0} y={0.9} w={10} d={1.6} />
      <path d={disc(1.6, y, 1.35, 1.35)} className="f-spoke" />
      <path d={disc(8.8, y, 1, 1)} className="f-spoke" />
      <path d={line([1.6, 1.35], [3.7, 1.2], [3, 3.6], [1.6, 1.35])} className="f-frame" />
      <path d={line([3.7, 1.2], [5.1, 3.1], [3.1, 3.2])} className="f-frame" />
      <path d={line([5.1, 3.1], [5.5, 4.3], [4.8, 4.5])} className="f-frame" />
      <path d={line([4.9, 1.1], [8.8, 1])} className="f-frame" />
      <path d={line([2.4, 3.75], [3.6, 3.75])} className="f-seat" />
      <Box at={[5.4, 0.2, 1.1]} size={[2.9, 2.5, 2]} tone="hot" />
    </>
  );
};

const VIEW: Record<VehicleClass, [number, number, number, number]> = {
  bike: [-2.6, -3.2, 11, 9.8], car: [-4.2, -4, 12.4, 11.4], small_van: [-4.2, -5.2, 13.6, 13], luton_van: [-4.4, -6.8, 15.4, 15.6], truck_7_5t: [-4.4, -7.2, 18.4, 17.4],
};
const VehicleBody = ({ kind }: { kind: VehicleClass }) =>
  kind === 'bike' ? <Bike /> : kind === 'car' ? <Car /> : kind === 'small_van' ? <Van /> : kind === 'luton_van' ? <BoxTruck length={7.6} height={4.6} /> : <BoxTruck length={11} height={5} />;

export const Vehicle = ({ kind, label }: { kind: VehicleClass; label?: string }) => (
  <Art box={VIEW[kind]} label={label}>
    <VehicleBody kind={kind} />
  </Art>
);
