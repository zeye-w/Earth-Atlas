import type { D1Database } from "./stats.ts";

/**
 * The last good snapshot of each /api feed, kept in D1 so that every isolate
 * can fall back on it. An isolate's own in-memory copy is lost whenever
 * Cloudflare starts a fresh one, and a fresh isolate that meets a brief
 * GitHub release error (429, or 404 while an asset is being replaced) would
 * otherwise answer 502 although a good snapshot was served minutes earlier.
 */
export interface LastGood {
  /** Keep a body that was just loaded and checked (at most once per SAVE_EVERY_MS per isolate). */
  save(name: string, body: string): void;
  /** The saved body if it was saved less than maxAgeMs ago, else null. Never throws. */
  read(name: string, maxAgeMs: number): Promise<string | null>;
}
interface Ctx { waitUntil(promise: Promise<unknown>): void }

const SAVE_EVERY_MS = 5 * 60_000;
const SCHEMA = "CREATE TABLE IF NOT EXISTS last_good (name TEXT PRIMARY KEY, body TEXT NOT NULL, at INTEGER NOT NULL)";
const savedAt = new Map<string, number>();
const ready = new WeakMap<D1Database, Promise<unknown>>();

function schema(db: D1Database) {
  let promise = ready.get(db);
  if (!promise) {
    promise = db.prepare(SCHEMA).run().catch((error) => { ready.delete(db); throw error; });
    ready.set(db, promise);
  }
  return promise;
}

export function lastGood(db: D1Database | undefined, ctx?: Ctx, now = () => Date.now()): LastGood | undefined {
  if (!db) return undefined;
  return {
    save(name, body) {
      const at = now();
      if (at - (savedAt.get(name) ?? 0) < SAVE_EVERY_MS) return;
      savedAt.set(name, at);
      const write = schema(db)
        .then(() => db.prepare("INSERT OR REPLACE INTO last_good (name, body, at) VALUES (?, ?, ?)").bind(name, body, at).run())
        .catch((error) => { savedAt.delete(name); console.warn("last_good save failed", name, String(error)); });
      if (ctx) ctx.waitUntil(write);
    },
    async read(name, maxAgeMs) {
      try {
        await schema(db);
        const row = await db.prepare("SELECT body, at FROM last_good WHERE name = ?").bind(name).first<{ body: string; at: number }>();
        return row && now() - row.at < maxAgeMs ? row.body : null;
      } catch (error) {
        console.warn("last_good read failed", name, String(error));
        return null;
      }
    },
  };
}
