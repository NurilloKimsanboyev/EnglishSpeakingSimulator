import { handle, requireAdmin, siteUrl } from "@/lib/auth";
import { config } from "@/lib/config";
import { listExams } from "@/lib/exams";
import { createUser, listUsers } from "@/lib/users";
import { userView } from "@/lib/admin-view";

export const dynamic = "force-dynamic";

export const GET = handle(async (req: Request) => {
  await requireAdmin();
  const site = siteUrl(req);
  const totals: Record<string, number> = {};
  for (const e of await listExams(null, 2000)) totals[e.userId] = (totals[e.userId] ?? 0) + 1;
  const users = await Promise.all((await listUsers()).map((u) => userView(u, site, totals)));
  return Response.json({ users, defaultLimit: config.defaultDailyLimit, site });
});

export const POST = handle(async (req: Request) => {
  await requireAdmin();
  const b = (await req.json().catch(() => ({}))) as { name?: string; dailyLimit?: number };
  const u = await createUser(String(b.name ?? ""), b.dailyLimit ?? config.defaultDailyLimit);
  return Response.json(await userView(u, siteUrl(req)));
});
