"use client";
// Shows whether the viewer's Telegram is linked; offers the deep link and notices when linking is done.
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/lib/client/api";
import type { TelegramLinkState } from "@/lib/types";

export default function TelegramConnect({ compact, onLinked }: { compact?: boolean; onLinked?: () => void }) {
  const [st, setSt] = useState<TelegramLinkState | null>(null);
  const [waiting, setWaiting] = useState(false);
  const linkedRef = useRef(false);

  const load = useCallback(async () => {
    try {
      const s = await api<TelegramLinkState>("/api/telegram/link");
      setSt(s);
      if (s.linked && !linkedRef.current) {
        linkedRef.current = true;
        setWaiting(false);
        onLinked?.();
      }
    } catch {
      /* not signed in or offline */
    }
  }, [onLinked]);

  useEffect(() => {
    void load();
  }, [load]);

  // After the user opens the bot, check every few seconds until linked (max ~3 min).
  useEffect(() => {
    if (!waiting) return;
    let n = 0;
    const id = setInterval(() => {
      if (++n > 60) {
        setWaiting(false);
        return;
      }
      void load();
    }, 3000);
    const vis = () => document.visibilityState === "visible" && void load();
    document.addEventListener("visibilitychange", vis);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", vis);
    };
  }, [waiting, load]);

  if (!st || !st.enabled) return null;
  if (st.linked) {
    return (
      <div className="tgcard">
        <span className="chip ok">Telegram ulangan{st.chatName ? `: ${st.chatName}` : ""}</span>
        {!compact && <span className="note">Natijalar va audio yozuvlar shu chatga yuboriladi.</span>}
      </div>
    );
  }
  return (
    <div className="tgcard">
      <div className="stack" style={{ gap: 4 }}>
        <b>Natijalarni Telegram’da oling</b>
        <span className="note">Botni ochib “Start” tugmasini bosing — har testdan keyin javoblaringiz audio yozuvlari savollari bilan yuboriladi.</span>
      </div>
      <div className="row">
        {st.deepLink ? (
          <a className="btn primary" href={st.deepLink} target="_blank" rel="noopener noreferrer" onClick={() => setWaiting(true)}>
            Telegram’ga ulash
          </a>
        ) : (
          <span className="note">Bot hozircha javob bermayapti.</span>
        )}
        {waiting && (
          <span className="row note">
            <span className="spin" /> Ulanish kutilmoqda…
          </span>
        )}
      </div>
    </div>
  );
}
