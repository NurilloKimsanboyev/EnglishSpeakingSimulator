import { handle, requireAdmin } from "@/lib/auth";
import { fetchImagesBatch, imagesStatus } from "@/lib/images";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

export const GET = handle(async () => {
  await requireAdmin();
  return Response.json(await imagesStatus());
});

/** Fetches one batch; the admin page calls this repeatedly until nothing is left. */
export const POST = handle(async (req: Request) => {
  await requireAdmin();
  const b = (await req.json().catch(() => ({}))) as { force?: boolean; skip?: string[] };
  return Response.json(await fetchImagesBatch({ force: !!b.force, skip: Array.isArray(b.skip) ? b.skip.map(String) : [], batch: 8 }));
});
