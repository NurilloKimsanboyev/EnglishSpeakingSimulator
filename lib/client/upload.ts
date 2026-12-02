// Uploads one answer: straight to Vercel Blob in production, to the dev server locally.
export type UploadMode = "blob" | "local";

export async function uploadAnswer(mode: UploadMode, examId: string, file: Blob, name: string): Promise<string> {
  const type = (file.type || "audio/webm").split(";")[0];
  if (mode === "blob") {
    const { upload } = await import("@vercel/blob/client");
    const r = await upload(`exams/${examId}/${name}`, file, {
      access: "public",
      handleUploadUrl: "/api/upload",
      clientPayload: examId,
      contentType: type,
    });
    return r.url;
  }
  const r = await fetch(`/api/local-upload?exam=${encodeURIComponent(examId)}&name=${encodeURIComponent(name)}`, {
    method: "PUT",
    headers: { "Content-Type": type },
    body: file,
  });
  const j = (await r.json().catch(() => ({}))) as { url?: string; error?: string };
  if (!r.ok || !j.url) throw new Error(j.error || `Yuklash xatosi (${r.status})`);
  return j.url;
}

export async function withRetry<T>(fn: () => Promise<T>, tries = 3): Promise<T> {
  let last: unknown;
  for (let i = 0; i < tries; i++) {
    try {
      return await fn();
    } catch (e) {
      last = e;
      await new Promise((r) => setTimeout(r, 1000 * (i + 1)));
    }
  }
  throw last;
}
