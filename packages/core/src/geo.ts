/**
 * Maps engine boundary. v0 ships a fixed gazetteer of real London coordinates and a
 * straight-line distance estimate with a road factor. Live geocoding and road routing
 * require an external provider (see MOOVES_INTEGRATION_REGISTER.md) and plug in behind
 * the Geocoder / RouteEstimator ports.
 */
export type LatLng = { lat: number; lng: number };
export type Place = LatLng & { id: string; label: string; area: string };

export type RouteEstimate = {
  distanceKm: number;
  durationMin: number;
  method: 'haversine-road-factor' | 'provider';
};

export interface Geocoder {
  search(query: string): Place[];
  byId(id: string): Place | undefined;
}

export interface RouteEstimator {
  estimate(stops: LatLng[]): RouteEstimate;
}

const EARTH_RADIUS_KM = 6371;
/** Typical ratio of urban road distance to straight-line distance. */
export const ROAD_FACTOR = 1.35;
/** Average urban van speed used for the estimate, km/h. */
export const URBAN_SPEED_KMH = 22;
const MIN_LEG_MINUTES = 6;

const toRad = (deg: number) => (deg * Math.PI) / 180;

export const haversineKm = (a: LatLng, b: LatLng): number => {
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(h));
};

export const estimateRoute: RouteEstimator['estimate'] = (stops) => {
  let distanceKm = 0;
  let durationMin = 0;
  for (let i = 1; i < stops.length; i++) {
    const leg = haversineKm(stops[i - 1]!, stops[i]!) * ROAD_FACTOR;
    distanceKm += leg;
    durationMin += Math.max(MIN_LEG_MINUTES, (leg / URBAN_SPEED_KMH) * 60);
  }
  return { distanceKm: Math.round(distanceKm * 10) / 10, durationMin: Math.round(durationMin), method: 'haversine-road-factor' };
};

export const routeEstimator: RouteEstimator = { estimate: estimateRoute };

/** Real coordinates (approximate centroids) for London locations used by the v0 gazetteer. */
export const LONDON_GAZETTEER: Place[] = [
  ['kings-cross', "King's Cross", 'N1C', 51.5308, -0.1238],
  ['camden-town', 'Camden Town', 'NW1', 51.5392, -0.1426],
  ['islington', 'Islington, Angel', 'N1', 51.5322, -0.1058],
  ['shoreditch', 'Shoreditch', 'E1', 51.5265, -0.0789],
  ['hackney', 'Hackney Central', 'E8', 51.5472, -0.0559],
  ['stratford', 'Stratford', 'E15', 51.5416, -0.0033],
  ['canary-wharf', 'Canary Wharf', 'E14', 51.5054, -0.0235],
  ['greenwich', 'Greenwich', 'SE10', 51.4826, -0.0077],
  ['peckham', 'Peckham', 'SE15', 51.4740, -0.0691],
  ['brixton', 'Brixton', 'SW2', 51.4613, -0.1156],
  ['clapham', 'Clapham Junction', 'SW11', 51.4642, -0.1703],
  ['battersea', 'Battersea Power Station', 'SW11', 51.4816, -0.1446],
  ['wimbledon', 'Wimbledon', 'SW19', 51.4214, -0.2064],
  ['putney', 'Putney', 'SW15', 51.4612, -0.2160],
  ['fulham', 'Fulham Broadway', 'SW6', 51.4802, -0.1953],
  ['chelsea', 'Chelsea, Sloane Square', 'SW1', 51.4924, -0.1565],
  ['westminster', 'Westminster', 'SW1A', 51.4995, -0.1248],
  ['soho', 'Soho', 'W1', 51.5136, -0.1365],
  ['marylebone', 'Marylebone', 'W1', 51.5226, -0.1571],
  ['paddington', 'Paddington', 'W2', 51.5154, -0.1755],
  ['notting-hill', 'Notting Hill', 'W11', 51.5090, -0.1960],
  ['shepherds-bush', "Shepherd's Bush", 'W12', 51.5046, -0.2187],
  ['hammersmith', 'Hammersmith', 'W6', 51.4927, -0.2239],
  ['ealing', 'Ealing Broadway', 'W5', 51.5150, -0.3017],
  ['kilburn', 'Kilburn', 'NW6', 51.5470, -0.1960],
  ['hampstead', 'Hampstead', 'NW3', 51.5566, -0.1780],
  ['highgate', 'Highgate', 'N6', 51.5714, -0.1469],
  ['finsbury-park', 'Finsbury Park', 'N4', 51.5642, -0.1065],
  ['tottenham', 'Tottenham Hale', 'N17', 51.5882, -0.0594],
  ['walthamstow', 'Walthamstow', 'E17', 51.5830, -0.0199],
  ['bank', 'Bank, City of London', 'EC2', 51.5133, -0.0890],
  ['london-bridge', 'London Bridge', 'SE1', 51.5049, -0.0863],
  ['elephant', 'Elephant & Castle', 'SE1', 51.4943, -0.1001],
  ['lewisham', 'Lewisham', 'SE13', 51.4657, -0.0142],
  ['croydon', 'East Croydon', 'CR0', 51.3755, -0.0927],
  ['richmond', 'Richmond', 'TW9', 51.4613, -0.3037],
].map(([id, label, area, lat, lng]) => ({ id, label, area, lat, lng }) as Place);

export const gazetteer: Geocoder = {
  search(query) {
    const q = query.trim().toLowerCase();
    if (!q) return LONDON_GAZETTEER.slice(0, 8);
    return LONDON_GAZETTEER.filter((p) => p.label.toLowerCase().includes(q) || p.area.toLowerCase().startsWith(q)).slice(0, 8);
  },
  byId: (id) => LONDON_GAZETTEER.find((p) => p.id === id),
};

export const LONDON_BOUNDS = { minLat: 51.36, maxLat: 51.6, minLng: -0.32, maxLng: 0.01 };
