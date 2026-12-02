// Who is looking at the page. Access is by personal link: /l/<token> stores the token in a cookie.
import "server-only";
import { cookies } from "next/headers";
import { config, storage } from "./config";
import { db, newToken } from "./db";
import { getUserByToken, type User } from "./users";

export const COOKIE = "mls_t";

export interface Viewer {
  id: string; // "admin" for the administrator
  name: string;
  admin: boolean;
  dailyLimit: number;
  user?: User;
}

function same(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

/** ADMIN_TOKEN from the environment; in local development one is generated once and kept in .data. */
export async function adminToken(): Promise<string> {
  if (config.adminToken) return config.adminToken;
  if (storage.kv !== "local") return ""; // production without ADMIN_TOKEN: no admin access
  let t = await db.get("admin:token");
  if (!t) {
    t = newToken();
    await db.set("admin:token", t);
  }
  return t;
}

export async function viewerFromToken(token: string | undefined | null): Promise<Viewer | null> {
  if (!token) return null;
  const at = await adminToken();
  if (at && same(token, at)) return { id: "admin", name: "Admin", admin: true, dailyLimit: 0 };
  const u = await getUserByToken(token);
  if (!u || !u.active) return null;
  return { id: u.id, name: u.name, admin: false, dailyLimit: u.dailyLimit, user: u };
}

export async function getViewer(): Promise<Viewer | null> {
  const jar = await cookies();
  return viewerFromToken(jar.get(COOKIE)?.value);
}

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export async function requireViewer(): Promise<Viewer> {
  const v = await getViewer();
  if (!v) throw new HttpError(401, "Kirish uchun shaxsiy havola kerak");
  return v;
}

export async function requireAdmin(): Promise<Viewer> {
  const v = await requireViewer();
  if (!v.admin) throw new HttpError(403, "Faqat admin uchun");
  return v;
}

/** Wraps a route handler: turns HttpError into a JSON response. */
export function handle<A extends unknown[]>(fn: (...args: A) => Promise<Response>) {
  return async (...args: A): Promise<Response> => {
    try {
      return await fn(...args);
    } catch (e) {
      if (e instanceof HttpError) return Response.json({ error: e.message }, { status: e.status });
      console.error(e);
      return Response.json({ error: e instanceof Error ? e.message : "Server xatosi" }, { status: 500 });
    }
  };
}

/** Base URL of the site for links (PUBLIC_URL, else the request's own origin). */
export function siteUrl(req: Request): string {
  if (config.publicUrl) return config.publicUrl;
  const h = req.headers;
  const host = h.get("x-forwarded-host") || h.get("host");
  const proto = h.get("x-forwarded-proto") || new URL(req.url).protocol.replace(":", "");
  return host ? `${proto}://${host}` : new URL(req.url).origin;
}
