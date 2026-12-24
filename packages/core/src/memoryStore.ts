import { DomainError } from './errors';
import type { Store, StoreSnapshot } from './store';
import { TABLE_NAMES, type TableName, type Tables } from './types';

type Data = { [K in TableName]: Map<string, Tables[K]> };

const clone = <T>(v: T): T => structuredClone(v);

/**
 * In-memory Store used by tests and the browser preview sandbox. Transactions take a
 * copy-on-begin snapshot and restore it if the function throws.
 */
export const createMemoryStore = (initial?: Partial<StoreSnapshot>, onCommit?: (snapshot: StoreSnapshot) => void): Store & { snapshot(): StoreSnapshot } => {
  let data = {} as Data;
  for (const t of TABLE_NAMES) (data as Record<string, Map<string, unknown>>)[t] = new Map((initial?.[t] ?? []).map((r) => [r.id, clone(r)]));
  let depth = 0;

  const snapshot = (): StoreSnapshot => {
    const out = {} as Record<string, unknown[]>;
    for (const t of TABLE_NAMES) out[t] = [...data[t].values()].map(clone);
    return out as StoreSnapshot;
  };
  const copyData = (): Data => {
    const out = {} as Record<string, Map<string, unknown>>;
    for (const t of TABLE_NAMES) out[t] = new Map([...data[t]].map(([k, v]) => [k, clone(v)]));
    return out as Data;
  };

  return {
    get: (table, id) => {
      const row = data[table].get(id);
      return row ? clone(row) : undefined;
    },
    list: (table, where) => [...data[table].values()].filter((r) => (where ? where(r as never) : true)).map(clone) as never,
    insert: (table, row) => {
      if (data[table].has(row.id)) throw new DomainError('CONFLICT', `${table} ${row.id} already exists`);
      (data[table] as Map<string, unknown>).set(row.id, clone(row));
    },
    update: (table, row) => {
      if (!data[table].has(row.id)) throw new DomainError('NOT_FOUND', `${table} ${row.id} not found`);
      (data[table] as Map<string, unknown>).set(row.id, clone(row));
    },
    remove: (table, id) => {
      data[table].delete(id);
    },
    transaction(fn) {
      if (depth > 0) return fn();
      const before = copyData();
      depth++;
      try {
        const result = fn();
        depth--;
        onCommit?.(snapshot());
        return result;
      } catch (err) {
        depth--;
        data = before;
        throw err;
      }
    },
    snapshot,
  };
};
