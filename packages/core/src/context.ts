import type { z } from 'zod';
import type { ServiceDefinition } from './catalogue';
import type { DriverEligibility } from './dispatch';
import type { Geocoder, RouteEstimator } from './geo';
import type { PaymentProcessor } from './payments';
import type { Input, Schemas } from './schemas';
import type { Store } from './store';
import type { Actor, DriverProfile, Job, Member, Payment, PaymentMethod, Quote, RateCard, Role, User } from './types';
import type { ActorRole, JobState } from './workflow';

/** What a driver may see of a job: never the verification codes. */
export type DriverJobView = Omit<Job, 'pickupCode' | 'deliveryCode'>;

/** Shared rules handed to each module, so no module re-implements a guard, a transition or a payment step. */
export type Ctx = {
  store: Store;
  processor: PaymentProcessor;
  now(): Date;
  iso(): string;
  newId(prefix: string): string;
  secret(bytes: number): string;
  geocoder: Geocoder;
  routes: RouteEstimator;
  parse<K extends keyof Schemas>(key: K, input: unknown): z.output<Schemas[K]>;
  requireUser(actor: Actor): User;
  requireRole(actor: Actor, role: Role): User;
  requireShipper(actor: Actor): { user: User; businessId?: string };
  membership(actor: Actor): Member;
  ownsJob(actor: Actor, job: Pick<Job, 'customerId' | 'businessId'>): boolean;
  operatesJob(actor: Actor, job: Job): boolean;
  payerId(actor: Actor): string;
  savedMethod(actor: Actor, id?: string): PaymentMethod;
  getJobOr404(id: string): Job;
  getDriverOr404(id: string): DriverProfile;
  audit(actorId: string, role: ActorRole, action: string, target: string, details?: Record<string, unknown>): void;
  transition(job: Job, to: JobState, actorId: string, role: ActorRole, reason?: string, evidenceIds?: string[]): Job;
  withIdempotency<R>(actor: Actor, op: string, key: string, fn: () => R): R;
  notify(userId: string, title: string, body: string, jobRef?: string): void;
  rateCard(): RateCard & { version: number };
  service(id: string): ServiceDefinition | undefined;
  assess(job: Job, driver: DriverProfile): DriverEligibility;
  dispatch(job: Job): Job;
  sweepOffers(): void;
  voidPayment(job: Job): boolean;
  refund(actor: Actor, jobId: string, amount: number, reason: string): { job: Job; refundReference: string };
  buildQuote(actor: Actor, input: Input<'createQuote'>): Quote;
  createJob(actor: Actor, quote: Quote, extra?: Partial<Job>): Job;
  pay(actor: Actor, jobId: string, method: { token: string; label: string }, key: string): { job: Job; payment: Payment };
  forDriver(job: Job): DriverJobView;
};
