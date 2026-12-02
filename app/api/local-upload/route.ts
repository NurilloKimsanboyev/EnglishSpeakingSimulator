// Development only (no BLOB_READ_WRITE_TOKEN): stores an uploaded answer in ./.data/files.
import { handle, HttpError, requireViewer } from "@/lib/auth";
import { storage } from "@/lib/config";
import { canSee, getExam } from "@/lib/exams";
import { AUDIO_TYPES, putFile } from "@/lib/files";

export const dynamic = "force-dynamic";

export const PUT = handle(async (req: Request) => {
  if (storage.files !== "local" || process.env.VERCEL) throw new HttpError(404, "Topilmadi");
  const v = await requireViewer();
  const u = new URL(req.url);
  const examId = u.searchParams.get("exam") || "";
  const name = (u.searchParams.get("name") || "").replace(/[^a-zA-Z0-9._-]/g, "");
  const e = await getExam(examId);
  if (!e || !canSee(v, e) || e.status !== "recording" || !name) throw new HttpError(400, "Bu testga fayl yuklab bo‘lmaydi");
  const type = (req.headers.get("content-type") || "").split(";")[0];
  if (!AUDIO_TYPES.includes(type)) throw new HttpError(415, "Audio fayl kutilgan");
  const bytes = new Uint8Array(await req.arrayBuffer());
  if (bytes.length > 25 * 1024 * 1024) throw new HttpError(413, "Fayl juda katta");
  const url = await putFile(`exams/${examId}/${name}`, bytes, type);
  return Response.json({ url });
});
