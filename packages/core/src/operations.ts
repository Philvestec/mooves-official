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
  getEstimate: (p: Platform, a: Actor, i: Parameters<Platform['getEstimate']>[1]) => p.getEstimate(a, i),
  // account
  updateProfile: (p: Platform, a: Actor, i: Parameters<Platform['updateProfile']>[1]) => p.updateProfile(a, i),
  closeAccount: (p: Platform, a: Actor, i: Parameters<Platform['closeAccount']>[1]) => p.closeAccount(a, i),
  listAddresses: (p: Platform, a: Actor) => p.listAddresses(a),
  saveAddress: (p: Platform, a: Actor, i: Parameters<Platform['saveAddress']>[1]) => p.saveAddress(a, i),
  removeAddress: (p: Platform, a: Actor, i: Parameters<Platform['removeAddress']>[1]) => p.removeAddress(a, i),
  listPaymentMethods: (p: Platform, a: Actor) => p.listPaymentMethods(a),
  addPaymentMethod: (p: Platform, a: Actor, i: Parameters<Platform['addPaymentMethod']>[1]) => p.addPaymentMethod(a, i),
  makeDefaultPaymentMethod: (p: Platform, a: Actor, i: Parameters<Platform['makeDefaultPaymentMethod']>[1]) => p.makeDefaultPaymentMethod(a, i),
  removePaymentMethod: (p: Platform, a: Actor, i: Parameters<Platform['removePaymentMethod']>[1]) => p.removePaymentMethod(a, i),
  listTransactions: (p: Platform, a: Actor) => p.listTransactions(a),
  listNotifications: (p: Platform, a: Actor) => p.listNotifications(a),
  markNotificationsRead: (p: Platform, a: Actor) => p.markNotificationsRead(a),
  addExpense: (p: Platform, a: Actor, i: Parameters<Platform['addExpense']>[1]) => p.addExpense(a, i),
  removeExpense: (p: Platform, a: Actor, i: Parameters<Platform['removeExpense']>[1]) => p.removeExpense(a, i),
  // support
  listMessages: (p: Platform, a: Actor, i: Parameters<Platform['listMessages']>[1]) => p.listMessages(a, i),
  sendMessage: (p: Platform, a: Actor, i: Parameters<Platform['sendMessage']>[1]) => p.sendMessage(a, i),
  openTicket: (p: Platform, a: Actor, i: Parameters<Platform['openTicket']>[1]) => p.openTicket(a, i),
  listTickets: (p: Platform, a: Actor) => p.listTickets(a),
  replyTicket: (p: Platform, a: Actor, i: Parameters<Platform['replyTicket']>[1]) => p.replyTicket(a, i),
  resolveTicket: (p: Platform, a: Actor, i: Parameters<Platform['resolveTicket']>[1]) => p.resolveTicket(a, i),
  rescheduleJob: (p: Platform, a: Actor, i: Parameters<Platform['rescheduleJob']>[1]) => p.rescheduleJob(a, i),
  proposeChange: (p: Platform, a: Actor, i: Parameters<Platform['proposeChange']>[1]) => p.proposeChange(a, i),
  decideChange: (p: Platform, a: Actor, i: Parameters<Platform['decideChange']>[1]) => p.decideChange(a, i),
  // market
  createRequest: (p: Platform, a: Actor, i: Parameters<Platform['createRequest']>[1]) => p.createRequest(a, i),
  listMyRequests: (p: Platform, a: Actor) => p.listMyRequests(a),
  withdrawRequest: (p: Platform, a: Actor, i: Parameters<Platform['withdrawRequest']>[1]) => p.withdrawRequest(a, i),
  listMarketplace: (p: Platform, a: Actor) => p.listMarketplace(a),
  sendOffer: (p: Platform, a: Actor, i: Parameters<Platform['sendOffer']>[1]) => p.sendOffer(a, i),
  acceptProviderOffer: (p: Platform, a: Actor, i: Parameters<Platform['acceptProviderOffer']>[1]) => p.acceptProviderOffer(a, i),
  listStoredItems: (p: Platform, a: Actor) => p.listStoredItems(a),
  linkRetrieval: (p: Platform, a: Actor, i: Parameters<Platform['linkRetrieval']>[1]) => p.linkRetrieval(a, i),
  // business
  createBusiness: (p: Platform, a: Actor, i: Parameters<Platform['createBusiness']>[1]) => p.createBusiness(a, i),
  updateBusiness: (p: Platform, a: Actor, i: Parameters<Platform['updateBusiness']>[1]) => p.updateBusiness(a, i),
  getBusiness: (p: Platform, a: Actor) => p.getBusiness(a),
  inviteMember: (p: Platform, a: Actor, i: Parameters<Platform['inviteMember']>[1]) => p.inviteMember(a, i),
  removeMember: (p: Platform, a: Actor, i: Parameters<Platform['removeMember']>[1]) => p.removeMember(a, i),
  addFleetVehicle: (p: Platform, a: Actor, i: Parameters<Platform['addFleetVehicle']>[1]) => p.addFleetVehicle(a, i),
  removeFleetVehicle: (p: Platform, a: Actor, i: Parameters<Platform['removeFleetVehicle']>[1]) => p.removeFleetVehicle(a, i),
  addStorageSite: (p: Platform, a: Actor, i: Parameters<Platform['addStorageSite']>[1]) => p.addStorageSite(a, i),
  previewBulk: (p: Platform, a: Actor, i: Parameters<Platform['previewBulk']>[1]) => p.previewBulk(a, i),
  previewRepeat: (p: Platform, a: Actor, i: Parameters<Platform['previewRepeat']>[1]) => p.previewRepeat(a, i),
  bookBulk: (p: Platform, a: Actor, i: Parameters<Platform['bookBulk']>[1]) => p.bookBulk(a, i),
  assignFleetDriver: (p: Platform, a: Actor, i: Parameters<Platform['assignFleetDriver']>[1]) => p.assignFleetDriver(a, i),
  createApiKey: (p: Platform, a: Actor, i: Parameters<Platform['createApiKey']>[1]) => p.createApiKey(a, i),
  revokeApiKey: (p: Platform, a: Actor, i: Parameters<Platform['revokeApiKey']>[1]) => p.revokeApiKey(a, i),
  addWebhook: (p: Platform, a: Actor, i: Parameters<Platform['addWebhook']>[1]) => p.addWebhook(a, i),
  removeWebhook: (p: Platform, a: Actor, i: Parameters<Platform['removeWebhook']>[1]) => p.removeWebhook(a, i),
  // control
  adminListRequests: (p: Platform, a: Actor) => p.adminListRequests(a),
  adminAttention: (p: Platform, a: Actor) => p.adminAttention(a),
  adminAssign: (p: Platform, a: Actor, i: Parameters<Platform['adminAssign']>[1]) => p.adminAssign(a, i),
  resolveException: (p: Platform, a: Actor, i: Parameters<Platform['resolveException']>[1]) => p.resolveException(a, i),
  setUserStatus: (p: Platform, a: Actor, i: Parameters<Platform['setUserStatus']>[1]) => p.setUserStatus(a, i),
  adminConfig: (p: Platform, a: Actor) => p.adminConfig(a),
  setServiceEnabled: (p: Platform, a: Actor, i: Parameters<Platform['setServiceEnabled']>[1]) => p.setServiceEnabled(a, i),
  publishRateCard: (p: Platform, a: Actor, i: Parameters<Platform['publishRateCard']>[1]) => p.publishRateCard(a, i),
  adminAnalytics: (p: Platform, a: Actor) => p.adminAnalytics(a),
  adminHealth: (p: Platform, a: Actor) => p.adminHealth(a),
} as const;

/** Operations that change nothing a screen would need to reload for. `adminAssign` is the one admin write. */
export const isReadOperation = (name: string) => name !== 'adminAssign' && /^(list|get|me$|admin|ledger|audit|driverEarnings|dispatch|preview)/.test(name);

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
