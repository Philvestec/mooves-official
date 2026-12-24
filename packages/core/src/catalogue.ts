import type { Pence } from './money';

export type VehicleClass = 'bike' | 'car' | 'small_van' | 'luton_van' | 'truck_7_5t';

export type VehicleSpec = {
  id: VehicleClass;
  label: string;
  maxKg: number;
  maxM3: number;
  /** Multiplier applied to distance and labour rates. */
  rateMultiplier: number;
};

/** Ordered smallest to largest; dispatch and pricing rely on this order. */
export const VEHICLES: VehicleSpec[] = [
  { id: 'bike', label: 'Cargo bike', maxKg: 15, maxM3: 0.08, rateMultiplier: 0.8 },
  { id: 'car', label: 'Car', maxKg: 60, maxM3: 0.5, rateMultiplier: 1 },
  { id: 'small_van', label: 'Small van', maxKg: 700, maxM3: 4.5, rateMultiplier: 1.4 },
  { id: 'luton_van', label: 'Luton van', maxKg: 1100, maxM3: 18, rateMultiplier: 1.9 },
  { id: 'truck_7_5t', label: '7.5 tonne truck', maxKg: 2600, maxM3: 38, rateMultiplier: 2.6 },
];

export const vehicleRank = (v: VehicleClass) => VEHICLES.findIndex((s) => s.id === v);

export type ServiceId =
  | 'instant_delivery'
  | 'parcel'
  | 'bulky_item'
  | 'house_removal'
  | 'marketplace_collection'
  | 'waste_removal'
  | 'storage'
  | 'freight'
  | 'task'
  | 'recycling_donation';

export type ServiceDefinition = {
  id: ServiceId;
  name: string;
  summary: string;
  /** `live`: instant price and booking. `quote`: customer posts a request, verified providers send prices. */
  availability: 'live' | 'quote' | 'planned';
  baseFee: Pence;
  perKm: Pence;
  /** Labour per helper per minute on site (loading/unloading). */
  labourPerMin: Pence;
  minLabourMin: number;
  defaultHelpers: number;
  minVehicle: VehicleClass;
  /** Evidence the driver must capture before the job can complete. */
  requiredEvidence: EvidenceKind[];
  /** Extra regulatory note shown to the customer and driver. */
  complianceNote?: string;
};

export type EvidenceKind = 'pickup_photo' | 'delivery_photo' | 'item_condition' | 'seller_handover' | 'waste_transfer_note';

export const SERVICES: ServiceDefinition[] = [
  {
    id: 'instant_delivery', name: 'Instant delivery', summary: 'Collected within the hour, delivered direct.',
    availability: 'live', baseFee: 450, perKm: 110, labourPerMin: 0, minLabourMin: 0, defaultHelpers: 0,
    minVehicle: 'bike', requiredEvidence: ['delivery_photo'],
  },
  {
    id: 'parcel', name: 'Parcels & documents', summary: 'Same-day or scheduled parcel delivery.',
    availability: 'live', baseFee: 350, perKm: 85, labourPerMin: 0, minLabourMin: 0, defaultHelpers: 0,
    minVehicle: 'bike', requiredEvidence: ['delivery_photo'],
  },
  {
    id: 'bulky_item', name: 'Furniture & bulky items', summary: 'Sofas, appliances and single large items.',
    availability: 'live', baseFee: 1800, perKm: 150, labourPerMin: 45, minLabourMin: 20, defaultHelpers: 1,
    minVehicle: 'small_van', requiredEvidence: ['pickup_photo', 'item_condition', 'delivery_photo'],
  },
  {
    id: 'house_removal', name: 'House & office removals', summary: 'Full moves with crew and the right van.',
    availability: 'live', baseFee: 4500, perKm: 190, labourPerMin: 55, minLabourMin: 90, defaultHelpers: 2,
    minVehicle: 'luton_van', requiredEvidence: ['pickup_photo', 'item_condition', 'delivery_photo'],
  },
  {
    id: 'marketplace_collection', name: 'Marketplace collection',
    summary: 'We collect what you bought on Facebook Marketplace, Gumtree or eBay.',
    availability: 'live', baseFee: 1500, perKm: 140, labourPerMin: 40, minLabourMin: 15, defaultHelpers: 1,
    minVehicle: 'car', requiredEvidence: ['seller_handover', 'item_condition', 'delivery_photo'],
    complianceNote: 'Mooves collects and delivers only. Pay the seller through the marketplace, never in cash via the driver.',
  },
  {
    id: 'waste_removal', name: 'Waste removal', summary: 'Household and garden waste taken to a licensed site.',
    availability: 'live', baseFee: 3500, perKm: 160, labourPerMin: 45, minLabourMin: 20, defaultHelpers: 1,
    minVehicle: 'small_van', requiredEvidence: ['pickup_photo', 'waste_transfer_note'],
    complianceNote: 'Drivers must hold a waste carrier registration. A waste transfer note is issued for every job.',
  },
  {
    id: 'recycling_donation', name: 'Recycle or donate', summary: 'Good things to a charity, the rest to recycling.',
    availability: 'live', baseFee: 1900, perKm: 140, labourPerMin: 40, minLabourMin: 15, defaultHelpers: 1,
    minVehicle: 'small_van', requiredEvidence: ['pickup_photo', 'delivery_photo'],
    complianceNote: 'Tell the charity or recycling point to expect the drop-off. Mooves records the handover with a photo.',
  },
  {
    id: 'storage', name: 'Storage', summary: 'Collected, listed item by item, returned when you ask.',
    availability: 'quote', baseFee: 0, perKm: 0, labourPerMin: 0, minLabourMin: 0, defaultHelpers: 1,
    minVehicle: 'small_van', requiredEvidence: ['pickup_photo', 'item_condition'],
  },
  {
    id: 'freight', name: 'Freight & pallets', summary: 'Pallets and heavy loads, priced by verified operators.',
    availability: 'quote', baseFee: 0, perKm: 0, labourPerMin: 0, minLabourMin: 0, defaultHelpers: 0,
    minVehicle: 'luton_van', requiredEvidence: ['pickup_photo', 'delivery_photo'],
  },
  {
    id: 'task', name: 'Tasks', summary: 'Assembly, mounting, lifting and errands.',
    availability: 'quote', baseFee: 0, perKm: 0, labourPerMin: 0, minLabourMin: 0, defaultHelpers: 0,
    minVehicle: 'bike', requiredEvidence: ['delivery_photo'],
  },
];

export const serviceById = (id: string): ServiceDefinition | undefined => SERVICES.find((s) => s.id === id);

export type ItemSize = 'envelope' | 'small' | 'medium' | 'large' | 'xl';

/** Reference volumes/weights used to size the load from a plain description. */
export const ITEM_SIZES: Record<ItemSize, { label: string; m3: number; kg: number; example: string }> = {
  envelope: { label: 'Envelope', m3: 0.002, kg: 0.5, example: 'Documents, keys' },
  small: { label: 'Small', m3: 0.03, kg: 5, example: 'Shoebox, laptop' },
  medium: { label: 'Medium', m3: 0.25, kg: 20, example: 'Suitcase, TV, chair' },
  large: { label: 'Large', m3: 1.2, kg: 60, example: 'Sofa, wardrobe, fridge' },
  xl: { label: 'Extra large', m3: 2.5, kg: 110, example: 'Corner sofa, piano' },
};
