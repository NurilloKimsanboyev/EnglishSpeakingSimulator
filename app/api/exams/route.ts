// GET: my exams.  POST: start a new exam (counts toward today's limit).
import { handle, requireViewer } from "@/lib/auth";
import { listExams, startExam } from "@/lib/exams";

export const dynamic = "force-dynamic";

export const GET = handle(async () => {
  const v = await requireViewer();
  return Response.json(await listExams(v, 50));
});

export const POST = handle(async (req: Request) => {
  const v = await requireViewer();
  const body = (await req.json().catch(() => ({}))) as { mode?: string; candidate?: string };
  const e = await startExam(v, body.mode ?? "full", body.candidate ?? "");
  return Response.json({ id: e.id });
});
