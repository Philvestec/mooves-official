import type { TableName, Tables } from './types';

/**
 * Persistence port. Synchronous so a whole use case runs inside one transaction
 * (node:sqlite on the server, an in-memory snapshot in the browser sandbox).
 */
export interface Store {
  get<T extends TableName>(table: T, id: string): Tables[T] | undefined;
  list<T extends TableName>(table: T, where?: (row: Tables[T]) => boolean): Tables[T][];
  insert<T extends TableName>(table: T, row: Tables[T]): void;
  update<T extends TableName>(table: T, row: Tables[T]): void;
  remove<T extends TableName>(table: T, id: string): void;
  /** Runs fn atomically: every write inside commits together or not at all. */
  transaction<R>(fn: () => R): R;
}

export type StoreSnapshot = { [K in TableName]: Tables[K][] };
