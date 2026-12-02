// Audio and image files: Vercel Blob in production, ./.data/files in local development.
import "server-only";
import { promises as fs } from "fs";
import path from "path";
import { storage } from "./config";

export const LOCAL_FILES = path.join(process.cwd(), ".data", "files");
export const LOCAL_PREFIX = "/api/local-file/";

export const AUDIO_TYPES = ["audio/mpeg", "audio/mp4", "audio/webm", "audio/ogg", "audio/wav", "audio/x-m4a"];

/** Resolve a path under the local files folder, refusing anything that escapes it. */
export function localPath(rel: string): string {
  const p = path.resolve(LOCAL_FILES, rel);
  if (!p.startsWith(LOCAL_FILES + path.sep)) throw new Error("Noto‘g‘ri fayl yo‘li");
  return p;
}

export async function putFile(pathname: string, bytes: Uint8Array, contentType: string): Promise<string> {
  if (storage.files === "blob") {
    const { put } = await import("@vercel/blob");
    const r = await put(pathname, Buffer.from(bytes), { access: "public", contentType, addRandomSuffix: true });
    return r.url;
  }
  const p = localPath(pathname);
  await fs.mkdir(path.dirname(p), { recursive: true });
  await fs.writeFile(p, bytes);
  return LOCAL_PREFIX + pathname;
}

export async function readFileByUrl(url: string): Promise<{ bytes: Uint8Array; contentType: string }> {
  if (url.startsWith(LOCAL_PREFIX)) {
    const rel = decodeURIComponent(url.slice(LOCAL_PREFIX.length));
    return { bytes: new Uint8Array(await fs.readFile(localPath(rel))), contentType: mimeOf(rel) };
  }
  const r = await fetch(url, { cache: "no-store" });
  if (!r.ok) throw new Error(`Faylni o‘qib bo‘lmadi (${r.status})`);
  return { bytes: new Uint8Array(await r.arrayBuffer()), contentType: r.headers.get("content-type") || mimeOf(url) };
}

export function mimeOf(name: string): string {
  const ext = name.split("?")[0].split(".").pop()?.toLowerCase();
  return (
    { mp3: "audio/mpeg", m4a: "audio/mp4", webm: "audio/webm", ogg: "audio/ogg", wav: "audio/wav", jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png" }[
      ext || ""
    ] || "application/octet-stream"
  );
}

/** True when the URL is one of this exam's uploaded answers. */
export function isExamAudioUrl(url: string, examId: string): boolean {
  if (storage.files === "local") return url.startsWith(`${LOCAL_PREFIX}exams/${examId}/`);
  try {
    const u = new URL(url);
    return u.protocol === "https:" && u.hostname.endsWith(".blob.vercel-storage.com") && u.pathname.startsWith(`/exams/${examId}/`);
  } catch {
    return false;
  }
}
