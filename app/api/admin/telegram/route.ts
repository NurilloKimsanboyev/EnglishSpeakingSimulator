// Admin: bot status, connect the webhook (one click after deploy), and polling for local development.
import { handle, HttpError, requireAdmin, siteUrl } from "@/lib/auth";
import { botInfo, deleteWebhook, pollUpdates, setWebhook, telegramEnabled, webhookInfo } from "@/lib/telegram";

export const dynamic = "force-dynamic";

export const GET = handle(async (req: Request) => {
  await requireAdmin();
  if (!telegramEnabled()) return Response.json({ enabled: false });
  const site = siteUrl(req);
  try {
    const [me, info] = await Promise.all([botInfo(), webhookInfo()]);
    return Response.json({
      enabled: true,
      bot: me,
      webhook: info,
      expectedUrl: `${site}/api/telegram/webhook`,
      canWebhook: site.startsWith("https://"),
    });
  } catch (e) {
    return Response.json({ enabled: true, error: e instanceof Error ? e.message : String(e) });
  }
});

export const POST = handle(async (req: Request) => {
  await requireAdmin();
  if (!telegramEnabled()) throw new HttpError(400, "TELEGRAM_BOT_TOKEN ko‘rsatilmagan");
  const { action } = (await req.json().catch(() => ({}))) as { action?: string };
  const site = siteUrl(req);
  if (action === "setWebhook") {
    if (!site.startsWith("https://")) throw new HttpError(400, "Webhook faqat https manzil bilan ishlaydi. Lokal kompyuterda “Xabarlarni tekshirish” tugmasidan foydalaning.");
    await setWebhook(`${site}/api/telegram/webhook`);
    return Response.json({ ok: true });
  }
  if (action === "deleteWebhook") {
    await deleteWebhook();
    return Response.json({ ok: true });
  }
  if (action === "poll") {
    const info = await webhookInfo();
    if (info.url) throw new HttpError(400, "Webhook o‘rnatilgan: xabarlar o‘zi keladi. Lokal sinov uchun avval webhookni o‘chiring.");
    return Response.json({ ok: true, processed: await pollUpdates(site) });
  }
  throw new HttpError(400, "Noma’lum amal");
});
