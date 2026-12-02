// Send (again) this exam's answers to Telegram — e.g. after the user linked Telegram.
import { after } from "next/server";
import { handle, HttpError, requireViewer, siteUrl } from "@/lib/auth";
import { canSee, getExam, processExam, saveExam } from "@/lib/exams";
import { telegramEnabled } from "@/lib/telegram";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export const POST = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const v = await requireViewer();
  const { id } = await ctx.params;
  const e = await getExam(id);
  if (!e || !canSee(v, e) || e.status !== "submitted") throw new HttpError(404, "Test topilmadi");
  if (!telegramEnabled()) throw new HttpError(400, "Telegram bot sozlanmagan");
  if (e.telegram.status === "pending") return Response.json({ ok: true });
  e.telegram = { ...e.telegram, status: "pending", error: undefined };
  await saveExam(e);
  const site = siteUrl(req);
  after(() => processExam(id, site, { telegram: true }).catch((err) => console.error(err)));
  return Response.json({ ok: true });
});
