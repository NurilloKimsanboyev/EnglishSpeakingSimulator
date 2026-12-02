// Admin: re-score an exam with the current AI provider (e.g. once AI is connected), or delete it.
import { after } from "next/server";
import { handle, HttpError, requireAdmin, siteUrl } from "@/lib/auth";
import { config } from "@/lib/config";
import { deleteExam, getExam, processExam } from "@/lib/exams";
import { aiProvider } from "@/lib/ai";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export const POST = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  await requireAdmin();
  const { id } = await ctx.params;
  const e = await getExam(id);
  if (!e || e.status !== "submitted") throw new HttpError(404, "Test topilmadi");
  if (!aiProvider(config.aiProvider)) throw new HttpError(400, "AI baholash ulanmagan (AI_PROVIDER)");
  const site = siteUrl(req);
  after(() => processExam(id, site, { ai: true, telegram: true }).catch((err) => console.error(err)));
  return Response.json({ ok: true });
});

export const DELETE = handle(async (_req: Request, ctx: { params: Promise<{ id: string }> }) => {
  await requireAdmin();
  const { id } = await ctx.params;
  await deleteExam(id);
  return Response.json({ ok: true });
});
