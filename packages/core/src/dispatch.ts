import { VEHICLES, vehicleRank } from './catalogue';
import { haversineKm } from './geo';
import type { DriverProfile, Job } from './types';

/** Max straight-line distance from a driver's last known location to the pickup. */
export const DISPATCH_RADIUS_KM = 15;
/** How many eligible drivers receive an offer at once. */
export const OFFER_FAN_OUT = 5;
/** An unanswered offer round closes after this long and the job is offered again. */
export const OFFER_TTL_SECONDS = 90;

export type IneligibleReason =
  | 'not_approved' | 'offline' | 'no_vehicle' | 'vehicle_too_small' | 'missing_waste_licence'
  | 'document_expired' | 'declined' | 'busy' | 'too_far' | 'no_location';

export type DriverEligibility = { driverId: string; eligible: boolean; reasons: IneligibleReason[]; distanceKm?: number; rating: number };

export const driverRating = (d: DriverProfile) => (d.ratingCount === 0 ? 5 : d.ratingTotal / d.ratingCount);

/** Pure eligibility check: the same rules guard offers and acceptance. */
export const assessDriver = (job: Pick<Job, 'serviceId' | 'price' | 'pickup' | 'declinedBy'>, driver: DriverProfile, busyDriverIds: Set<string>, today?: string): DriverEligibility => {
  const reasons: IneligibleReason[] = [];
  if (driver.status !== 'approved') reasons.push('not_approved');
  if (!driver.online) reasons.push('offline');
  if (!driver.vehicle) reasons.push('no_vehicle');
  else {
    const needed = vehicleRank(job.price.vehicle);
    const has = vehicleRank(driver.vehicle.vehicleClass);
    if (has < needed || driver.vehicle.maxKg < job.price.loadKg || driver.vehicle.maxM3 < job.price.loadM3) reasons.push('vehicle_too_small');
  }
  if (job.serviceId === 'waste_removal' && !driver.wasteCarrierRegistration) reasons.push('missing_waste_licence');
  if (today && driver.documents.some((d) => d.expiresOn && d.expiresOn < today)) reasons.push('document_expired');
  if (job.declinedBy.includes(driver.id)) reasons.push('declined');
  if (busyDriverIds.has(driver.id)) reasons.push('busy');
  let distanceKm: number | undefined;
  if (!driver.location) reasons.push('no_location');
  else {
    distanceKm = Math.round(haversineKm(driver.location, job.pickup) * 10) / 10;
    if (distanceKm > DISPATCH_RADIUS_KM) reasons.push('too_far');
  }
  return { driverId: driver.id, eligible: reasons.length === 0, reasons, distanceKm, rating: driverRating(driver) };
};

/** Nearest first; rating breaks ties within 1 km. */
export const rankEligible = (rows: DriverEligibility[]): DriverEligibility[] =>
  rows
    .filter((r) => r.eligible)
    .sort((a, b) => {
      const d = (a.distanceKm ?? 0) - (b.distanceKm ?? 0);
      return Math.abs(d) > 1 ? d : b.rating - a.rating;
    });

export const vehicleLabel = (id: string) => VEHICLES.find((v) => v.id === id)?.label ?? id;
