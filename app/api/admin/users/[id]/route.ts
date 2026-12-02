import { handle, HttpError, requireAdmin, siteUrl } from "@/lib/auth";
import { deleteUser, updateUser } from "@/lib/users";
import { userView } from "@/lib/admin-view";

export const dynamic = "force-dynamic";

export const PATCH = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  await requireAdmin();
  const { id } = await ctx.params;
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const u = await updateUser(id, {
    name: typeof b.name === "string" ? b.name : undefined,
    dailyLimit: b.dailyLimit !== undefined ? Number(b.dailyLimit) : undefined,
    active: typeof b.active === "boolean" ? b.active : undefined,
    newToken: b.newToken === true,
    unlinkTelegram: b.unlinkTelegram === true,
  });
  if (!u) throw new HttpError(404, "Foydalanuvchi topilmadi");
  return Response.json(await userView(u, siteUrl(req)));
});

export const DELETE = handle(async (_req: Request, ctx: { params: Promise<{ id: string }> }) => {
  await requireAdmin();
  const { id } = await ctx.params;
  if (!(await deleteUser(id))) throw new HttpError(404, "Foydalanuvchi topilmadi");
  return Response.json({ ok: true });
});
