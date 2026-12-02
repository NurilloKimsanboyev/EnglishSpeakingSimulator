// Development only: serves files saved in ./.data/files (audio only to their owner; images to anyone signed in).
import { promises as fs } from "fs";
import { handle, HttpError, requireViewer } from "@/lib/auth";
import { storage } from "@/lib/config";
import { canSee, getExam } from "@/lib/exams";
import { localPath, mimeOf } from "@/lib/files";

export const dynamic = "force-dynamic";

export const GET = handle(async (_req: Request, ctx: { params: Promise<{ path: string[] }> }) => {
  if (storage.files !== "local") throw new HttpError(404, "Topilmadi");
  const { path: parts } = await ctx.params;
  const rel = parts.map(decodeURIComponent).join("/");
  if (rel.startsWith("exams/")) {
    const v = await requireViewer();
    const e = await getExam(parts[1] ?? "");
    if (!e || !canSee(v, e)) throw new HttpError(404, "Topilmadi");
  } else if (!rel.startsWith("images/")) throw new HttpError(404, "Topilmadi");
  let bytes: Buffer;
  try {
    bytes = await fs.readFile(localPath(rel));
  } catch {
    throw new HttpError(404, "Topilmadi");
  }
  return new Response(new Uint8Array(bytes), { headers: { "Content-Type": mimeOf(rel), "Cache-Control": "private, max-age=3600" } });
});
