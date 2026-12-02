import { handle, requireAdmin } from "@/lib/auth";
import { listExams } from "@/lib/exams";

export const dynamic = "force-dynamic";

export const GET = handle(async () => {
  await requireAdmin();
  return Response.json(await listExams(null, 300));
});
