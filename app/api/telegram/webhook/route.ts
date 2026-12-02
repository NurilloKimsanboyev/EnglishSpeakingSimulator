// Telegram → this site. Checked with the secret token set in setWebhook.
import { siteUrl } from "@/lib/auth";
import { handleUpdate, telegramEnabled, webhookSecret } from "@/lib/telegram";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  if (!telegramEnabled() || req.headers.get("x-telegram-bot-api-secret-token") !== webhookSecret()) {
    return new Response("forbidden", { status: 403 });
  }
  const update = await req.json().catch(() => null);
  if (update) {
    try {
      await handleUpdate(update, siteUrl(req));
    } catch (e) {
      console.error("telegram webhook", e); // answer 200 anyway so Telegram does not retry forever
    }
  }
  return Response.json({ ok: true });
}
