import type { Role } from '@mooves/core';
import { useSyncExternalStore } from 'react';

/** Addresses look like `#c-job-MV-1004`: app letter, screen, then an optional reference. */
const LETTER: Record<Role, string> = { customer: 'c', driver: 'd', business: 'b', admin: 'o' };
const ROLE: Record<string, Role> = { c: 'customer', d: 'driver', b: 'business', o: 'admin' };
const OLD: Record<string, string> = { customer: 'c-home', driver: 'd-home', admin: 'o-home', business: 'b-home' };
export type Route = { role?: Role; screen: string; arg?: string };

const read = (): string => {
  const raw = typeof window === 'undefined' ? '' : window.location.hash.slice(1);
  return OLD[raw] ?? raw;
};
export const parseRoute = (hash: string): Route => {
  const m = /^([cdbo])-([a-z]+)(?:-(.+))?$/.exec(hash);
  return m ? { role: ROLE[m[1]!], screen: m[2]!, arg: m[3] } : { screen: hash || 'welcome' };
};
const listen = (fn: () => void) => {
  window.addEventListener('hashchange', fn);
  return () => window.removeEventListener('hashchange', fn);
};
export const useRoute = (): Route => parseRoute(useSyncExternalStore(listen, read));
export const href = (role: Role, screen: string, arg?: string) => `#${LETTER[role]}-${screen}${arg ? `-${arg}` : ''}`;
export const go = (hash: string) => {
  window.location.hash = hash;
  window.scrollTo(0, 0);
};
