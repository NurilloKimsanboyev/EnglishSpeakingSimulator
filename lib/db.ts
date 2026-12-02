// Tiny key-value layer.
//  - Production: Upstash Redis over its REST API (no extra package needed).
//  - Development without Redis: a JSON file in ./.data/db.json.
import "server-only";
import { promises as fs } from "fs";
import path from "path";
import { config, storage } from "./config";

type Cmd = (string | number)[];

// ---------------------------------------------------------------- Upstash REST
async function redis<T = unknown>(cmd: Cmd): Promise<T> {
  const r = await fetch(config.redisUrl, {
    method: "POST",
    headers: { Authorization: `Bearer ${config.redisToken}`, "Content-Type": "application/json" },
    body: JSON.stringify(cmd.map(String)),
    cache: "no-store",
  });
  const j = (await r.json().catch(() => ({}))) as { result?: T; error?: string };
  if (!r.ok || j.error) throw new Error(`Redis: ${j.error || r.status}`);
  return j.result as T;
}

// ---------------------------------------------------------------- local file
type LocalData = {
  kv: Record<string, string>;
  exp: Record<string, number>;
  lists: Record<string, string[]>;
  sets: Record<string, string[]>;
};
const LOCAL_FILE = path.join(process.cwd(), ".data", "db.json");
const g = globalThis as unknown as { __msLocalDb?: LocalData; __msLocalLock?: Promise<void> };

async function local(): Promise<LocalData> {
  if (!g.__msLocalDb) {
    try {
      g.__msLocalDb = JSON.parse(await fs.readFile(LOCAL_FILE, "utf8")) as LocalData;
    } catch {
      g.__msLocalDb = { kv: {}, exp: {}, lists: {}, sets: {} };
    }
  }
  return g.__msLocalDb;
}
async function save() {
  const data = g.__msLocalDb;
  if (!data) return;
  const prev = g.__msLocalLock ?? Promise.resolve();
  g.__msLocalLock = prev.then(async () => {
    await fs.mkdir(path.dirname(LOCAL_FILE), { recursive: true });
    const tmp = LOCAL_FILE + ".tmp";
    await fs.writeFile(tmp, JSON.stringify(data));
    await fs.rename(tmp, LOCAL_FILE);
  });
  await g.__msLocalLock;
}
function alive(d: LocalData, key: string) {
  const e = d.exp[key];
  if (e && e < Date.now()) {
    delete d.kv[key];
    delete d.exp[key];
    return false;
  }
  return key in d.kv;
}

// ---------------------------------------------------------------- API
export const db = {
  async get(key: string): Promise<string | null> {
    if (storage.kv === "redis") return redis<string | null>(["GET", key]);
    const d = await local();
    return alive(d, key) ? d.kv[key] : null;
  },
  async set(key: string, value: string, exSeconds?: number): Promise<void> {
    if (storage.kv === "redis") {
      await redis(exSeconds ? ["SET", key, value, "EX", exSeconds] : ["SET", key, value]);
      return;
    }
    const d = await local();
    d.kv[key] = value;
    if (exSeconds) d.exp[key] = Date.now() + exSeconds * 1000;
    else delete d.exp[key];
    await save();
  },
  async del(...keys: string[]): Promise<void> {
    if (!keys.length) return;
    if (storage.kv === "redis") {
      await redis(["DEL", ...keys]);
      return;
    }
    const d = await local();
    for (const k of keys) {
      delete d.kv[k];
      delete d.exp[k];
      delete d.lists[k];
      delete d.sets[k];
    }
    await save();
  },
  /** INCR, setting a TTL when the key is new. */
  async incr(key: string, ttlSeconds?: number): Promise<number> {
    if (storage.kv === "redis") {
      const n = await redis<number>(["INCR", key]);
      if (ttlSeconds && n === 1) await redis(["EXPIRE", key, ttlSeconds]);
      return n;
    }
    const d = await local();
    const n = (alive(d, key) ? Number(d.kv[key]) || 0 : 0) + 1;
    d.kv[key] = String(n);
    if (ttlSeconds && n === 1) d.exp[key] = Date.now() + ttlSeconds * 1000;
    await save();
    return n;
  },
  async decr(key: string): Promise<number> {
    if (storage.kv === "redis") return redis<number>(["DECR", key]);
    const d = await local();
    const n = (alive(d, key) ? Number(d.kv[key]) || 0 : 0) - 1;
    d.kv[key] = String(n);
    await save();
    return n;
  },
  async lpush(key: string, value: string): Promise<void> {
    if (storage.kv === "redis") {
      await redis(["LPUSH", key, value]);
      return;
    }
    const d = await local();
    (d.lists[key] ??= []).unshift(value);
    await save();
  },
  async lrange(key: string, start: number, stop: number): Promise<string[]> {
    if (storage.kv === "redis") return (await redis<string[]>(["LRANGE", key, start, stop])) ?? [];
    const d = await local();
    const l = d.lists[key] ?? [];
    return l.slice(start, stop < 0 ? l.length + stop + 1 : stop + 1);
  },
  async lrem(key: string, value: string): Promise<void> {
    if (storage.kv === "redis") {
      await redis(["LREM", key, 0, value]);
      return;
    }
    const d = await local();
    d.lists[key] = (d.lists[key] ?? []).filter((v) => v !== value);
    await save();
  },
  async sadd(key: string, value: string): Promise<void> {
    if (storage.kv === "redis") {
      await redis(["SADD", key, value]);
      return;
    }
    const d = await local();
    const s = (d.sets[key] ??= []);
    if (!s.includes(value)) s.push(value);
    await save();
  },
  async srem(key: string, value: string): Promise<void> {
    if (storage.kv === "redis") {
      await redis(["SREM", key, value]);
      return;
    }
    const d = await local();
    d.sets[key] = (d.sets[key] ?? []).filter((v) => v !== value);
    await save();
  },
  async smembers(key: string): Promise<string[]> {
    if (storage.kv === "redis") return (await redis<string[]>(["SMEMBERS", key])) ?? [];
    const d = await local();
    return [...(d.sets[key] ?? [])];
  },

  // JSON helpers
  async getJSON<T>(key: string): Promise<T | null> {
    const v = await db.get(key);
    if (v == null) return null;
    try {
      return JSON.parse(v) as T;
    } catch {
      return null;
    }
  },
  async setJSON(key: string, value: unknown, exSeconds?: number): Promise<void> {
    await db.set(key, JSON.stringify(value), exSeconds);
  },
};

export function newId(bytes = 6): string {
  const a = new Uint8Array(bytes);
  crypto.getRandomValues(a);
  return Array.from(a, (b) => b.toString(16).padStart(2, "0")).join("");
}

export function newToken(): string {
  const a = new Uint8Array(18);
  crypto.getRandomValues(a);
  return Buffer.from(a).toString("base64url");
}

/** Today's date (YYYY-MM-DD) in the app's time zone. */
export function today(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: config.timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}
