// Fetches photos for Part 1.2 / Part 2 from Wikimedia Commons and stores them (Blob or local).
// Runs in small batches so each request stays well inside the function time limit.
import "server-only";
import { allPictures, getImages, saveImages, type ImageInfo } from "./bank";
import { putFile } from "./files";

const API = "https://commons.wikimedia.org/w/api.php";
const UA = { "User-Agent": "MultilevelSpeakingDemo/2.0 (exam practice tool)" };

const strip = (s?: string) =>
  (s ?? "")
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

interface Info {
  thumburl?: string;
  mime?: string;
  width?: number;
  height?: number;
  descriptionurl?: string;
  extmetadata?: Record<string, { value?: string }>;
}

async function search(q: string): Promise<Info[]> {
  const p = new URLSearchParams({
    action: "query", format: "json", generator: "search", gsrnamespace: "6", gsrlimit: "15",
    gsrsearch: `${q} filetype:bitmap`, prop: "imageinfo", iiprop: "url|mime|size|extmetadata",
    iiurlwidth: "1000", iiextmetadatafilter: "Artist|LicenseShortName",
  });
  const r = await fetch(`${API}?${p}`, { headers: UA, cache: "no-store" });
  if (!r.ok) throw new Error(`Wikimedia ${r.status}`);
  const j = (await r.json()) as { query?: { pages?: Record<string, { index?: number; imageinfo?: Info[] }> } };
  return Object.values(j.query?.pages ?? {})
    .sort((a, b) => (a.index ?? 0) - (b.index ?? 0))
    .map((p) => p.imageinfo?.[0])
    .filter((i): i is Info => !!i && /jpeg|png/.test(i.mime ?? "") && !!i.thumburl && (i.width ?? 0) >= 640 && (i.width ?? 0) >= (i.height ?? 0) * 1.1);
}

async function fetchOne(caption: string, query: string, randomize: boolean): Promise<ImageInfo> {
  const words = query.split(/\s+/);
  let found: Info[] = [];
  for (let n = words.length; n >= 2 && !found.length; n--) found = await search(words.slice(0, n).join(" "));
  if (!found.length) throw new Error("topilmadi");
  const pickFrom = found.slice(0, randomize ? 6 : 1);
  const ii = pickFrom[Math.floor(Math.random() * pickFrom.length)];
  const img = await fetch(ii.thumburl!, { headers: UA });
  if (!img.ok) throw new Error(`rasm ${img.status}`);
  const png = /png/.test(ii.mime ?? "");
  const url = await putFile(`images/${slug(caption)}.${png ? "png" : "jpg"}`, new Uint8Array(await img.arrayBuffer()), png ? "image/png" : "image/jpeg");
  const md = ii.extmetadata ?? {};
  return {
    url,
    author: strip(md.Artist?.value) || "Noma’lum muallif",
    license: strip(md.LicenseShortName?.value) || "Wikimedia Commons",
    source: ii.descriptionurl,
  };
}

/** Fetches up to `batch` missing pictures (or all, one batch at a time, when force). */
export async function fetchImagesBatch(opts: { force?: boolean; skip?: string[]; batch?: number }) {
  const imgs = await getImages();
  const pics = allPictures();
  const skip = new Set(opts.skip ?? []);
  const todo = pics.filter((p) => !skip.has(p.caption) && (opts.force || !imgs[p.caption])).slice(0, opts.batch ?? 8);
  const failed: string[] = [];
  await Promise.all(
    todo.map(async (p) => {
      try {
        imgs[p.caption] = await fetchOne(p.caption, p.search || p.caption, !!opts.force);
      } catch {
        failed.push(p.caption);
      }
    }),
  );
  await saveImages(imgs);
  const have = pics.filter((p) => imgs[p.caption]).length;
  return { processed: todo.map((p) => p.caption), failed, have, total: pics.length };
}

export async function imagesStatus() {
  const imgs = await getImages();
  const pics = allPictures();
  return {
    have: pics.filter((p) => imgs[p.caption]).length,
    total: pics.length,
    credits: pics.filter((p) => imgs[p.caption]).map((p) => ({ caption: p.caption, ...imgs[p.caption] })),
  };
}
