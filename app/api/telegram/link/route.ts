// Telegram link state for the current viewer, with the deep link that connects their chat.
import { handle, requireViewer } from "@/lib/auth";
import { adminTgCode, getAdminTelegram } from "@/lib/users";
import { botInfo, deepLink, telegramEnabled } from "@/lib/telegram";
import type { TelegramLinkState } from "@/lib/types";

export const dynamic = "force-dynamic";

export const GET = handle(async () => {
  const v = await requireViewer();
  if (!telegramEnabled()) return Response.json({ enabled: false, linked: false } satisfies TelegramLinkState);
  const me = await botInfo().catch(() => null);
  if (v.admin) {
    const a = await getAdminTelegram();
    return Response.json({ enabled: true, linked: !!a, chatName: a?.name, botUsername: me?.username, deepLink: await deepLink(await adminTgCode()) } satisfies TelegramLinkState);
  }
  const u = v.user!;
  return Response.json({
    enabled: true,
    linked: !!u.tgChatId,
    chatName: u.tgName,
    botUsername: me?.username,
    deepLink: await deepLink(u.tgCode),
  } satisfies TelegramLinkState);
});
