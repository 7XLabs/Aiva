// The storage contract. AIVA keeps every entity as a JSON record, so an
// adapter only needs these few operations — see file.ts and postgres.ts.

export type Kind =
  | "business"
  | "appointment"
  | "order"
  | "call"
  | "task"
  | "waitlist";

export interface StoredRecord {
  id: string;
  businessId?: string;
}

export interface StoreAdapter {
  readonly name: string;
  // Records in insertion order, optionally only those of one business.
  list<T extends StoredRecord>(kind: Kind, businessId?: string): Promise<T[]>;
  get<T extends StoredRecord>(kind: Kind, id: string): Promise<T | undefined>;
  // Insert or replace by id.
  put<T extends StoredRecord>(kind: Kind, record: T): Promise<T>;
  // Runs fn while holding an exclusive lock on key. This is what makes
  // "check the slot, then book it" safe when two callers want the same time.
  withLock<T>(key: string, fn: () => Promise<T>): Promise<T>;
}
