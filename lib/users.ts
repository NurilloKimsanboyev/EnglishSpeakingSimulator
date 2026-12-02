// Users who may open the exam through a personal link.
import "server-only";
import { db, newId, newToken, today } from "./db";
import { config } from "./config";

export interface User {
  id: string;
  name: string;
  token: string;
  dailyLimit: number; // 0 = unlimited
  active: boolean;
  created: string;
  tgCode: string; // code inside the Telegram deep link
  tgChatId?: number | null;
  tgName?: string;
}

const K = {
  all: "users",
  user: (id: string) => `user:${id}`,
  token: (t: string) => `token:${t}`,
  tgcode: (c: string) => `tgcode:${c}`,
  adminTg: "admin:tg",
  adminTgCode: "admin:tgcode",
  day: (uid: string) => `day:${uid}:${today()}`,
};

export async function listUsers(): Promise<User[]> {
  const ids = await db.smembers(K.all);
  const users = await Promise.all(ids.map((id) => db.getJSON<User>(K.user(id))));
  return users.filter((u): u is User => !!u).sort((a, b) => a.created.localeCompare(b.created));
}

export const getUser = (id: string) => db.getJSON<User>(K.user(id));

export async function getUserByToken(token: string): Promise<User | null> {
  const id = await db.get(K.token(token));
  return id ? getUser(id) : null;
}

export async function createUser(name: string, dailyLimit = config.defaultDailyLimit): Promise<User> {
  const u: User = {
    id: newId(4),
    name: name.trim().slice(0, 80) || "Foydalanuvchi",
    token: newToken(),
    dailyLimit: Math.max(0, Math.floor(dailyLimit) || 0),
    active: true,
    created: new Date().toISOString(),
    tgCode: newId(8),
    tgChatId: null,
  };
  await db.setJSON(K.user(u.id), u);
  await db.set(K.token(u.token), u.id);
  await db.set(K.tgcode(u.tgCode), u.id);
  await db.sadd(K.all, u.id);
  return u;
}

export async function updateUser(
  id: string,
  ch: { name?: string; dailyLimit?: number; active?: boolean; newToken?: boolean; unlinkTelegram?: boolean },
): Promise<User | null> {
  const u = await getUser(id);
  if (!u) return null;
  if (ch.name !== undefined) u.name = String(ch.name).trim().slice(0, 80) || u.name;
  if (ch.dailyLimit !== undefined) u.dailyLimit = Math.max(0, Math.floor(Number(ch.dailyLimit)) || 0);
  if (ch.active !== undefined) u.active = !!ch.active;
  if (ch.newToken) {
    await db.del(K.token(u.token));
    u.token = newToken();
    await db.set(K.token(u.token), u.id);
  }
  if (ch.unlinkTelegram) {
    u.tgChatId = null;
    u.tgName = undefined;
  }
  await db.setJSON(K.user(u.id), u);
  return u;
}

export async function deleteUser(id: string): Promise<boolean> {
  const u = await getUser(id);
  if (!u) return false;
  await db.del(K.user(id), K.token(u.token), K.tgcode(u.tgCode));
  await db.srem(K.all, id);
  return true;
}

/* ---------- daily limit ---------- */
export async function usedToday(uid: string): Promise<number> {
  return Number(await db.get(K.day(uid))) || 0;
}
export async function countExamStart(uid: string): Promise<number> {
  return db.incr(K.day(uid), 2 * 86400);
}
export async function undoExamStart(uid: string): Promise<void> {
  await db.decr(K.day(uid));
}

/* ---------- Telegram linking ---------- */
export interface AdminTelegram {
  chatId: number;
  name?: string;
}
export const getAdminTelegram = () => db.getJSON<AdminTelegram>(K.adminTg);

export async function adminTgCode(): Promise<string> {
  let c = await db.get(K.adminTgCode);
  if (!c) {
    c = "a" + newId(8);
    await db.set(K.adminTgCode, c);
    await db.set(K.tgcode(c), "admin");
  }
  return c;
}

/** Called by the bot on /start <code>. Returns who was linked. */
export async function linkTelegram(code: string, chatId: number, chatName: string): Promise<{ kind: "user"; user: User } | { kind: "admin" } | null> {
  const owner = await db.get(K.tgcode(code));
  if (!owner) return null;
  if (owner === "admin") {
    await db.setJSON(K.adminTg, { chatId, name: chatName } satisfies AdminTelegram);
    return { kind: "admin" };
  }
  const u = await getUser(owner);
  if (!u || !u.active) return null;
  u.tgChatId = chatId;
  u.tgName = chatName;
  await db.setJSON(K.user(u.id), u);
  return { kind: "user", user: u };
}

export async function unlinkTelegramChat(chatId: number): Promise<boolean> {
  let any = false;
  for (const u of await listUsers()) {
    if (u.tgChatId === chatId) {
      await updateUser(u.id, { unlinkTelegram: true });
      any = true;
    }
  }
  const a = await getAdminTelegram();
  if (a?.chatId === chatId) {
    await db.del(K.adminTg);
    any = true;
  }
  return any;
}
