import type { Platform } from './platform';
import type { Actor } from './types';

/**
 * The public operation catalogue: one contract shared by the HTTP API (`POST /v1/ops/:name`)
 * and the browser sandbox client. Permission checks live inside each Platform method.
 */
export const operations = {
  me: (p: Platform, a: Actor) => p.me(a),
  createQuote: (p: Platform, a: Actor, i: Parameters<Platform['createQuote']>[1]) => p.createQuote(a, i),
  confirmBooking: (p: Platform, a: Actor, i: Parameters<Platform['confirmBooking']>[1]) => p.confirmBooking(a, i),
  authorisePayment: (p: Platform, a: Actor, i: Parameters<Platform['authorisePayment']>[1]) => p.authorisePayment(a, i),
  cancelJob: (p: Platform, a: Actor, i: Parameters<Platform['cancelJob']>[1]) => p.cancelJob(a, i),
  listMyJobs: (p: Platform, a: Actor) => p.listMyJobs(a),
  getJob: (p: Platform, a: Actor, i: Parameters<Platform['getJob']>[1]) => p.getJob(a, i),
  reviewJob: (p: Platform, a: Actor, i: Parameters<Platform['reviewJob']>[1]) => p.reviewJob(a, i),
  submitDriverOnboarding: (p: Platform, a: Actor, i: Parameters<Platform['submitDriverOnboarding']>[1]) => p.submitDriverOnboarding(a, i),
  setAvailability: (p: Platform, a: Actor, i: Parameters<Platform['setAvailability']>[1]) => p.setAvailability(a, i),
  recordLocation: (p: Platform, a: Actor, i: Parameters<Platform['recordLocation']>[1]) => p.recordLocation(a, i),
  listOffers: (p: Platform, a: Actor) => p.listOffers(a),
  acceptOffer: (p: Platform, a: Actor, i: Parameters<Platform['acceptOffer']>[1]) => p.acceptOffer(a, i),
  declineOffer: (p: Platform, a: Actor, i: Parameters<Platform['declineOffer']>[1]) => p.declineOffer(a, i),
  advanceJob: (p: Platform, a: Actor, i: Parameters<Platform['advanceJob']>[1]) => p.advanceJob(a, i),
  reportFailure: (p: Platform, a: Actor, i: Parameters<Platform['reportFailure']>[1]) => p.reportFailure(a, i),
  driverEarnings: (p: Platform, a: Actor) => p.driverEarnings(a),
  adminOverview: (p: Platform, a: Actor) => p.adminOverview(a),
  adminListJobs: (p: Platform, a: Actor) => p.adminListJobs(a),
  adminListDrivers: (p: Platform, a: Actor) => p.adminListDrivers(a),
  adminListUsers: (p: Platform, a: Actor) => p.adminListUsers(a),
  reviewDriver: (p: Platform, a: Actor, i: Parameters<Platform['reviewDriver']>[1]) => p.reviewDriver(a, i),
  refundJob: (p: Platform, a: Actor, i: Parameters<Platform['refundJob']>[1]) => p.refundJob(a, i),
  runPayouts: (p: Platform, a: Actor) => p.runPayouts(a),
  ledger: (p: Platform, a: Actor) => p.ledger(a),
  auditLog: (p: Platform, a: Actor) => p.auditLog(a),
  dispatchDiagnostics: (p: Platform, a: Actor, i: Parameters<Platform['dispatchDiagnostics']>[1]) => p.dispatchDiagnostics(a, i),
} as const;

export type Operations = typeof operations;
export type OperationName = keyof Operations;
export type OperationInput<K extends OperationName> = Parameters<Operations[K]> extends [Platform, Actor, infer I] ? I : undefined;
export type OperationResult<K extends OperationName> = ReturnType<Operations[K]>;

export const isOperationName = (name: string): name is OperationName => Object.prototype.hasOwnProperty.call(operations, name);

/** Runs an operation; handles the failed-code bookkeeping so a wrong PIN is counted even though advanceJob rolls back. */
export const runOperation = <K extends OperationName>(platform: Platform, actor: Actor, name: K, input: OperationInput<K>): OperationResult<K> => {
  try {
    return (operations[name] as (p: Platform, a: Actor, i: unknown) => OperationResult<K>)(platform, actor, input);
  } catch (err) {
    if (name === 'advanceJob' && (err as { failedCode?: boolean }).failedCode) {
      platform.recordFailedCode(actor, { jobId: (input as { jobId: string }).jobId });
    }
    throw err;
  }
};
