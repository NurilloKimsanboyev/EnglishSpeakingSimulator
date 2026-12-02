import "server-only";
import { usedToday, type User } from "./users";

export async function userView(u: User, site: string, totals: Record<string, number> = {}) {
  return {
    id: u.id,
    name: u.name,
    dailyLimit: u.dailyLimit,
    active: u.active,
    created: u.created,
    link: `${site}/l/${u.token}`,
    telegram: u.tgChatId ? u.tgName || "ulangan" : null,
    today: await usedToday(u.id),
    total: totals[u.id] ?? 0,
  };
}
