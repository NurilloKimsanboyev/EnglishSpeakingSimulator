// Vercel Blob client uploads: the browser sends audio straight to Blob storage (no 4.5 MB function limit).
// Here we only check who uploads what, then hand out a short-lived upload token.
import { handleUpload, type HandleUploadBody } from "@vercel/blob/client";
import { getViewer } from "@/lib/auth";
import { canSee, getExam } from "@/lib/exams";
import { AUDIO_TYPES } from "@/lib/files";

export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<Response> {
  const body = (await request.json()) as HandleUploadBody;
  try {
    const json = await handleUpload({
      body,
      request,
      onBeforeGenerateToken: async (pathname, clientPayload) => {
        const v = await getViewer();
        if (!v) throw new Error("Kirish uchun shaxsiy havola kerak");
        const examId = String(clientPayload || "");
        const e = examId ? await getExam(examId) : null;
        if (!e || !canSee(v, e) || e.status !== "recording" || !pathname.startsWith(`exams/${examId}/`)) {
          throw new Error("Bu testga fayl yuklab bo‘lmaydi");
        }
        return { allowedContentTypes: AUDIO_TYPES, maximumSizeInBytes: 25 * 1024 * 1024, addRandomSuffix: true };
      },
      onUploadCompleted: async () => {
        // Nothing to do: the browser reports all answers together in /api/exams/[id]/finish.
      },
    });
    return Response.json(json);
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : "Yuklash xatosi" }, { status: 400 });
  }
}
