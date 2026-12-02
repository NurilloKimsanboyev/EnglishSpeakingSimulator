// Personal link: /l/<token>  →  remembers the token in a cookie and opens the exam (or admin) page.
import { NextResponse } from "next/server";
import { COOKIE, siteUrl, viewerFromToken } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET(req: Request, ctx: { params: Promise<{ token: string }> }) {
  const { token } = await ctx.params;
  const viewer = await viewerFromToken(token);
  const base = siteUrl(req);
  if (!viewer) return NextResponse.redirect(new URL("/?denied=1", base), 303);
  const res = NextResponse.redirect(new URL(viewer.admin ? "/admin" : "/", base), 303);
  res.cookies.set(COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: base.startsWith("https://"),
    path: "/",
    maxAge: 365 * 86400,
  });
  return res;
}
