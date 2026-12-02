// The browser has uploaded every answer: save them, then score (if AI is connected) and send to Telegram
// in the background, after the response has been returned.
import { after } from "next/server";
import { handle, requireViewer, siteUrl } from "@/lib/auth";
import { finishExam, processExam } from "@/lib/exams";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export const POST = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const v = await requireViewer();
  const { id } = await ctx.params;
  const body = (await req.json().catch(() => ({}))) as { items?: unknown };
  const e = await finishExam(v, id, body.items);
  const site = siteUrl(req);
  after(() => processExam(e.id, site).catch((err) => console.error("processExam", err)));
  return Response.json({ id: e.id });
});
