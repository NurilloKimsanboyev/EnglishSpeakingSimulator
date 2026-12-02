import type { Picture as Pic } from "@/lib/types";

const HUES = [200, 160, 28, 265, 340, 12, 190, 130];

/** Photo when one has been fetched, otherwise a coloured card with the caption. */
export default function PictureCard({ p, tag }: { p: Pic; tag?: string }) {
  if (p.img) {
    return (
      <figure className="photo">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={p.img} alt={p.caption} />
        {tag && <span className="tag">{tag}</span>}
      </figure>
    );
  }
  let h = 0;
  for (const c of p.caption) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const hue = HUES[h % HUES.length];
  return (
    <div className="pic" style={{ background: `linear-gradient(140deg,hsl(${hue} 55% 42%),hsl(${(hue + 40) % 360} 50% 28%))` }}>
      {tag && <span className="tag">{tag}</span>}
      <div className="em">{p.emoji}</div>
      <span className="cap">{p.caption}</span>
    </div>
  );
}
