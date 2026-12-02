import { handle, requireViewer } from "@/lib/auth";
import { todayInfo } from "@/lib/exams";

export const dynamic = "force-dynamic";

export const GET = handle(async () => {
  const v = await requireViewer();
  return Response.json({ name: v.name, admin: v.admin, today: await todayInfo(v) });
});
