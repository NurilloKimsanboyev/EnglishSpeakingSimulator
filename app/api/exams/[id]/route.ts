import { handle, HttpError, requireViewer } from "@/lib/auth";
import { canSee, getExam } from "@/lib/exams";

export const dynamic = "force-dynamic";

export const GET = handle(async (_req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const v = await requireViewer();
  const { id } = await ctx.params;
  const e = await getExam(id);
  if (!e || !canSee(v, e)) throw new HttpError(404, "Test topilmadi");
  return Response.json(e);
});
