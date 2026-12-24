import { createFileStore } from "./file";
import { createPool, createPostgresStore } from "./postgres";
import type { StoreAdapter } from "./types";

// Next.js can load a module more than once (one copy per route bundle, plus
// the realtime voice server). A global keeps everyone on the same store.
const globals = globalThis as typeof globalThis & { __aivaStore?: StoreAdapter };

export function store(): StoreAdapter {
  globals.__aivaStore ??= process.env.DATABASE_URL
    ? createPostgresStore(() => createPool(process.env.DATABASE_URL!))
    : createFileStore();
  return globals.__aivaStore;
}

// Tests and custom deployments can bring their own adapter.
export function setStore(adapter: StoreAdapter): void {
  globals.__aivaStore = adapter;
}
