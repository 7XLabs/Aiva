// Zero-setup store: one JSON file, cached in memory. Great for trying AIVA
// and for single-server installs. On read-only hosts it keeps working from
// memory and says so once.
import { promises as fs } from "fs";
import path from "path";
import { AsyncLocalStorage } from "async_hooks";
import { seedBusinesses } from "../seed";
import type { Kind, StoreAdapter, StoredRecord } from "./types";

// Section names match the store.json written by earlier AIVA versions.
const SECTION: Record<Kind, string> = {
  business: "businesses",
  appointment: "appointments",
  order: "orders",
  call: "calls",
  task: "actionItems",
  waitlist: "waitlist",
};

type Data = Record<string, StoredRecord[]>;

export function createFileStore(
  file = path.join(process.env.DATA_DIR ?? path.join(process.cwd(), "data"), "store.json")
): StoreAdapter {
  let data: Data | null = null;
  let mtime = 0;
  let memoryOnly = false;
  let writing: Promise<void> = Promise.resolve();
  let dirty = false;

  async function load(): Promise<Data> {
    // Another process (npm run seed:demo) may have replaced the file.
    const onDisk = memoryOnly ? null : await fs.stat(file).catch(() => null);
    if (data && (dirty || !onDisk || onDisk.mtimeMs === mtime)) return data;

    if (onDisk) {
      const raw = await fs.readFile(file, "utf-8");
      try {
        data = JSON.parse(raw) as Data;
      } catch {
        // Never silently replace a customer's data with an empty store.
        throw new Error(`${file} is not valid JSON. Fix or move it, then restart AIVA.`);
      }
      mtime = onDisk.mtimeMs;
    } else {
      data = { businesses: structuredClone(seedBusinesses) };
    }
    for (const section of Object.values(SECTION)) data[section] ??= [];
    return data;
  }

  // Writes are serialized and atomic (temp file + rename), so a crash or two
  // overlapping requests can't leave a half-written store behind.
  function persist(): Promise<void> {
    dirty = true;
    writing = writing.then(async () => {
      if (!dirty || memoryOnly || !data) return;
      dirty = false;
      const tmp = `${file}.${process.pid}.tmp`;
      try {
        await fs.mkdir(path.dirname(file), { recursive: true });
        await fs.writeFile(tmp, JSON.stringify(data, null, 2), "utf-8");
        await fs.rename(tmp, file);
        mtime = (await fs.stat(file)).mtimeMs;
      } catch (err) {
        const code = (err as NodeJS.ErrnoException).code;
        if (code === "EROFS" || code === "EACCES" || code === "ENOENT") {
          memoryOnly = true;
          console.warn(
            `[store] ${path.dirname(file)} is not writable (${code}). Data lives in memory only — set DATABASE_URL to keep it.`
          );
        } else {
          console.error("[store] write failed", err);
        }
      }
    });
    return writing;
  }

  const held = new AsyncLocalStorage<Set<string>>();
  const queues = new Map<string, Promise<unknown>>();

  return {
    name: "file",

    async list<T extends StoredRecord>(kind: Kind, businessId?: string) {
      const rows = (await load())[SECTION[kind]] as T[];
      const wanted = businessId ? rows.filter((r) => r.businessId === businessId) : rows;
      // Callers get copies: editing a result must not edit the store.
      return structuredClone(wanted);
    },

    async get<T extends StoredRecord>(kind: Kind, id: string) {
      const row = (await load())[SECTION[kind]].find((r) => r.id === id);
      return structuredClone(row) as T | undefined;
    },

    async put<T extends StoredRecord>(kind: Kind, record: T) {
      const rows = (await load())[SECTION[kind]];
      const copy = structuredClone(record);
      const at = rows.findIndex((r) => r.id === record.id);
      if (at >= 0) rows[at] = copy;
      else rows.push(copy);
      await persist();
      return record;
    },

    async withLock<T>(key: string, fn: () => Promise<T>) {
      const mine = held.getStore() ?? new Set<string>();
      if (mine.has(key)) return fn(); // re-entrant
      const run = () => held.run(new Set([...mine, key]), fn);
      const turn = (queues.get(key) ?? Promise.resolve()).then(run, run);
      const settled = turn.catch(() => {});
      queues.set(key, settled);
      void settled.then(() => {
        if (queues.get(key) === settled) queues.delete(key);
      });
      return turn;
    },
  };
}
