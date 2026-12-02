// Question bank (data/questions.json) plus the photos fetched for Part 1.2 and Part 2.
import "server-only";
import raw from "@/data/questions.json";
import { db } from "./db";
import type { Bank, Picture } from "./types";

export const BANK = raw as Bank;

export interface ImageInfo {
  url: string;
  author?: string;
  license?: string;
  source?: string;
}

export const getImages = async () => (await db.getJSON<Record<string, ImageInfo>>("images")) ?? {};
export const saveImages = (m: Record<string, ImageInfo>) => db.setJSON("images", m);

export function allPictures(): Picture[] {
  return [...BANK.p12.flatMap((s) => [s.a, s.b]), ...BANK.p2];
}

/** The bank with image URLs filled in (sent to the browser). */
export async function bankWithImages(): Promise<Bank> {
  const imgs = await getImages();
  const pic = <T extends Picture>(p: T): T => ({ ...p, img: imgs[p.caption]?.url ?? null });
  return {
    p11: BANK.p11,
    p12: BANK.p12.map((s) => ({ ...s, a: pic(s.a), b: pic(s.b) })),
    p2: BANK.p2.map(pic),
    p3: BANK.p3,
  };
}
