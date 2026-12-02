"use client";
// Admin: users and personal links, Telegram bot setup, photos, all exams.
import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/client/api";
import { MODE_NAMES, type ExamSummary } from "@/lib/types";
import TelegramConnect from "./TelegramConnect";

interface Env {
  kv: "redis" | "local";
  files: "blob" | "local";
  onVercel: boolean;
  missing: string[];
  ai: string;
  aiReady: string;
  telegram: boolean;
}
interface UserRow {
  id: string;
  name: string;
  dailyLimit: number;
  active: boolean;
  created: string;
  link: string;
  telegram: string | null;
  today: number;
  total: number;
}
interface TgStatus {
  enabled: boolean;
  error?: string;
  bot?: { username: string; first_name: string };
  webhook?: { url: string; pending_update_count: number; last_error_message?: string };
  expectedUrl?: string;
  canWebhook?: boolean;
}
interface ImgStatus {
  have: number;
  total: number;
  credits: { caption: string; author?: string; license?: string; source?: string }[];
}

const TG_LABEL: Record<string, string> = { done: "yuborildi", pending: "yuborilmoqda", error: "xato", not_linked: "ulanmagan", off: "—" };

export default function AdminApp({ env }: { env: Env }) {
  const [users, setUsers] = useState<UserRow[] | null>(null);
  const [site, setSite] = useState("");
  const [name, setName] = useState("");
  const [limit, setLimit] = useState(3);
  const [note, setNote] = useState<{ text: string; err?: boolean } | null>(null);
  const [tg, setTg] = useState<TgStatus | null>(null);
  const [tgMsg, setTgMsg] = useState<string | null>(null);
  const [imgs, setImgs] = useState<ImgStatus | null>(null);
  const [imgBusy, setImgBusy] = useState<string | null>(null);
  const [exams, setExams] = useState<ExamSummary[]>([]);
  const [copied, setCopied] = useState<string | null>(null);
  const [armedKey, setArmedKey] = useState<string | null>(null);
  const arm = (k: string) => {
    if (armedKey === k) {
      setArmedKey(null);
      return true;
    }
    setArmedKey(k);
    setTimeout(() => setArmedKey((a) => (a === k ? null : a)), 3000);
    return false;
  };

  const loadUsers = useCallback(async () => {
    try {
      const d = await api<{ users: UserRow[]; defaultLimit: number; site: string }>("/api/admin/users");
      setUsers(d.users);
      setSite(d.site);
    } catch (e) {
      setNote({ text: (e as Error).message, err: true });
    }
  }, []);
  const loadTg = useCallback(async () => setTg(await api<TgStatus>("/api/admin/telegram").catch((e) => ({ enabled: true, error: (e as Error).message }))), []);
  const loadImgs = useCallback(async () => setImgs(await api<ImgStatus>("/api/admin/images").catch(() => null)), []);
  const loadExams = useCallback(async () => setExams(await api<ExamSummary[]>("/api/admin/exams").catch(() => [])), []);

  useEffect(() => {
    void loadUsers();
    void loadTg();
    void loadImgs();
    void loadExams();
  }, [loadUsers, loadTg, loadImgs, loadExams]);

  async function act(fn: () => Promise<unknown>, after?: () => void) {
    try {
      await fn();
      after?.();
    } catch (e) {
      setNote({ text: (e as Error).message, err: true });
    }
  }

  async function copy(text: string, key: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(key);
      setTimeout(() => setCopied(null), 1500);
    } catch {
      window.prompt("Havolani nusxalang:", text);
    }
  }

  async function addUser(ev: React.FormEvent) {
    ev.preventDefault();
    await act(
      () => api<UserRow>("/api/admin/users", { json: { name, dailyLimit: limit } }),
      () => {
        setNote({ text: `${name} qo‘shildi. Havolani nusxalab, unga yuboring.` });
        setName("");
        void loadUsers();
      },
    );
  }

  async function tgAction(action: string) {
    setTgMsg(null);
    try {
      const r = await api<{ processed?: number }>("/api/admin/telegram", { json: { action } });
      if (action === "poll") setTgMsg(`${r.processed ?? 0} ta yangi xabar qayta ishlandi.`);
      if (action === "setWebhook") setTgMsg("Webhook ulandi. Endi bot xabarlarni o‘zi qabul qiladi.");
      if (action === "deleteWebhook") setTgMsg("Webhook o‘chirildi.");
      void loadTg();
      void loadUsers();
    } catch (e) {
      setTgMsg((e as Error).message);
    }
  }

  async function fetchImages(force: boolean) {
    setImgBusy("Yuklanmoqda…");
    const skip: string[] = [];
    let failed = 0;
    try {
      for (let round = 0; round < 20; round++) {
        const r = await api<{ processed: string[]; failed: string[]; have: number; total: number }>("/api/admin/images", { json: { force, skip } });
        skip.push(...r.processed);
        failed += r.failed.length;
        setImgs((s) => (s ? { ...s, have: r.have, total: r.total } : s));
        setImgBusy(`Yuklanmoqda… ${r.have} / ${r.total}`);
        if (!r.processed.length || (!force && r.have + failed >= r.total)) break;
      }
      setImgBusy(failed ? `${failed} ta rasm topilmadi — qayta urinib ko‘ring.` : "Barcha rasmlar saqlandi.");
    } catch (e) {
      setImgBusy((e as Error).message);
    }
    void loadImgs();
  }

  const envRows: [string, string][] = [
    ["Ma’lumotlar bazasi", env.kv === "redis" ? "Upstash Redis" : "lokal fayl (.data) — faqat kompyuterda sinash uchun"],
    ["Audio va rasmlar", env.files === "blob" ? "Vercel Blob" : "lokal fayl (.data) — faqat kompyuterda sinash uchun"],
    ["Telegram bot", env.telegram ? "sozlangan" : "TELEGRAM_BOT_TOKEN ko‘rsatilmagan"],
    ["AI baholash", env.ai === "none" ? "ulanmagan (zaxira joy tayyor)" : `${env.ai}: ${env.aiReady}`],
  ];

  return (
    <div className="wrap">
      <header className="top">
        <div className="brand">
          <h1>Multilevel Speaking Admin</h1>
          <span>Foydalanuvchilar, Telegram bot, rasmlar va natijalar</span>
        </div>
        <a className="btn" href="/">
          Imtihon sahifasi
        </a>
      </header>

      {env.missing.length > 0 && (
        <div className="banner">
          Sozlanmagan muhit o‘zgaruvchilari: <b>{env.missing.join(", ")}</b>. Vercel → Project → Settings → Environment Variables bo‘limida qo‘shing va qayta deploy qiling.
        </div>
      )}

      <section className="card stack">
        <h2>Holat</h2>
        <dl className="kv">
          {envRows.map(([k, v]) => (
            <div key={k} style={{ display: "contents" }}>
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
      </section>

      {/* ---------------- users ---------------- */}
      <section className="card stack">
        <div>
          <h2>Foydalanuvchilar</h2>
          <p className="muted">Har bir foydalanuvchi o‘z shaxsiy havolasi orqali kiradi. Havola tarqalib ketsa, “Yangi havola” tugmasini bosing: eskisi darhol ishlamay qoladi.</p>
        </div>
        <form className="addrow" onSubmit={addUser}>
          <label htmlFor="newName" className="label">
            Ism
          </label>
          <input type="text" id="newName" value={name} onChange={(e) => setName(e.target.value)} placeholder="Masalan: Aziza Karimova" required />
          <label htmlFor="newLimit" className="label">
            Kunlik limit
          </label>
          <input type="number" id="newLimit" min={0} value={limit} onChange={(e) => setLimit(Math.max(0, parseInt(e.target.value) || 0))} />
          <span className="note">0 = cheklovsiz</span>
          <button className="primary" type="submit">
            Foydalanuvchi qo‘shish
          </button>
        </form>
        {note && <div className={note.err ? "note err" : "note ok-msg"}>{note.text}</div>}
        <div className="tablewrap">
          <table className="users">
            <thead>
              <tr>
                <th>Ism</th>
                <th>Shaxsiy havola</th>
                <th title="0 = cheklovsiz">Bugun / limit</th>
                <th>Telegram</th>
                <th>Testlar</th>
                <th>Holat</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {users === null ? (
                <tr>
                  <td colSpan={7} className="note">
                    Yuklanmoqda…
                  </td>
                </tr>
              ) : users.length === 0 ? (
                <tr>
                  <td colSpan={7} className="note">
                    Hali foydalanuvchi yo‘q. Yuqorida qo‘shing.
                  </td>
                </tr>
              ) : (
                users.map((u) => (
                  <tr key={u.id} className={u.active ? "" : "off"}>
                    <td>
                      <b>{u.name}</b>
                      <br />
                      <span className="note">{u.created.slice(0, 10)}</span>
                    </td>
                    <td>
                      <div className="linkcell">
                        <code title={u.link}>{u.link}</code>
                        <button className="sm" onClick={() => void copy(u.link, u.id)}>
                          {copied === u.id ? "Nusxalandi" : "Nusxalash"}
                        </button>
                      </div>
                    </td>
                    <td className="num">
                      {u.today} /{" "}
                      <input
                        type="number"
                        min={0}
                        defaultValue={u.dailyLimit}
                        aria-label="Kunlik limit"
                        onBlur={(e) => {
                          const v = Math.max(0, parseInt(e.target.value) || 0);
                          if (v !== u.dailyLimit) void act(() => api(`/api/admin/users/${u.id}`, { method: "PATCH", json: { dailyLimit: v } }), loadUsers);
                        }}
                      />
                    </td>
                    <td>{u.telegram ? <span className="chip ok">{u.telegram}</span> : <span className="note">ulanmagan</span>}</td>
                    <td className="num">{u.total}</td>
                    <td>{u.active ? <span className="chip ok">Faol</span> : <span className="chip bad">O‘chirilgan</span>}</td>
                    <td>
                      <div className="row" style={{ flexWrap: "nowrap" }}>
                        <button className="sm" onClick={() => void act(() => api(`/api/admin/users/${u.id}`, { method: "PATCH", json: { active: !u.active } }), loadUsers)}>
                          {u.active ? "O‘chirish" : "Yoqish"}
                        </button>
                        <button
                          className="sm"
                          onClick={() => {
                            if (arm("tok" + u.id)) void act(() => api(`/api/admin/users/${u.id}`, { method: "PATCH", json: { newToken: true } }), loadUsers);
                          }}
                        >
                          {armedKey === "tok" + u.id ? "Tasdiqlang" : "Yangi havola"}
                        </button>
                        <button
                          className="sm"
                          onClick={() => {
                            if (arm("del" + u.id)) void act(() => api(`/api/admin/users/${u.id}`, { method: "DELETE" }), loadUsers);
                          }}
                        >
                          {armedKey === "del" + u.id ? "Rostdanmi?" : "Olib tashlash"}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        {site && <p className="note">Havolalar manzili: {site}</p>}
      </section>

      {/* ---------------- telegram ---------------- */}
      <section className="card stack">
        <div>
          <h2>Telegram bot</h2>
          <p className="muted">Test tugagach foydalanuvchiga har bir javobining audio yozuvi savoli bilan yuboriladi. Siz ham ulansangiz, barcha natijalarning nusxasi sizga keladi.</p>
        </div>
        {!env.telegram ? (
          <p className="err">TELEGRAM_BOT_TOKEN topilmadi. Tokenni kompyuterda .env.local fayliga (.env.example emas), Vercel’da esa Environment Variables bo‘limiga yozing va serverni qayta ishga tushiring.</p>
        ) : !tg ? (
          <p className="note">Tekshirilmoqda…</p>
        ) : tg.error ? (
          <p className="err">{tg.error}</p>
        ) : (
          <>
            <dl className="kv">
              <dt>Bot</dt>
              <dd>
                {tg.bot ? (
                  <a href={`https://t.me/${tg.bot.username}`} target="_blank" rel="noopener noreferrer">
                    @{tg.bot.username}
                  </a>
                ) : (
                  "—"
                )}
              </dd>
              <dt>Webhook</dt>
              <dd>
                {tg.webhook?.url ? (tg.webhook.url === tg.expectedUrl ? "✓ ulangan" : `boshqa manzilga ulangan: ${tg.webhook.url}`) : "ulanmagan"}
                {tg.webhook?.last_error_message ? ` · oxirgi xato: ${tg.webhook.last_error_message}` : ""}
              </dd>
            </dl>
            <div className="row">
              {tg.canWebhook ? (
                <button className={tg.webhook?.url === tg.expectedUrl ? "" : "primary"} onClick={() => void tgAction("setWebhook")}>
                  {tg.webhook?.url === tg.expectedUrl ? "Webhookni qayta ulash" : "Webhookni ulash"}
                </button>
              ) : (
                <>
                  <button className="primary" onClick={() => void tgAction("poll")}>
                    Xabarlarni tekshirish
                  </button>
                  <span className="note">Lokal rejim: foydalanuvchi botda “Start” bosgandan keyin shu tugmani bosing.</span>
                </>
              )}
              {tg.webhook?.url && !tg.canWebhook && (
                <button onClick={() => void tgAction("deleteWebhook")}>Webhookni o‘chirish</button>
              )}
            </div>
            {tgMsg && <p className="note">{tgMsg}</p>}
            <div className="stack" style={{ gap: 6 }}>
              <h3>Admin nusxasi</h3>
              <TelegramConnect />
            </div>
          </>
        )}
      </section>

      {/* ---------------- images ---------------- */}
      <section className="card stack">
        <div>
          <h2>Rasmlar</h2>
          <p className="muted">Part 1.2 va Part 2 uchun fotosuratlar Wikimedia Commons’dan olinadi va saqlanadi.</p>
        </div>
        <div className="stack" style={{ gap: 8 }}>
          <div className="row" style={{ justifyContent: "space-between" }}>
            <b>
              Rasmlar: {imgs?.have ?? "…"} / {imgs?.total ?? "…"}
            </b>
            <span className="note">{imgBusy}</span>
          </div>
          <div className="prog">
            <i style={{ width: imgs ? `${(imgs.have / Math.max(1, imgs.total)) * 100}%` : 0 }} />
          </div>
        </div>
        <div className="row">
          <button className="primary" disabled={!!imgBusy?.startsWith("Yuklanmoqda")} onClick={() => void fetchImages(false)}>
            Rasmlarni yuklab olish
          </button>
          <button disabled={!!imgBusy?.startsWith("Yuklanmoqda")} onClick={() => void fetchImages(true)}>
            Boshqa rasmlar bilan almashtirish
          </button>
        </div>
        <details>
          <summary>Mualliflar va litsenziyalar</summary>
          <div className="credits">
            {imgs?.credits.length
              ? imgs.credits.map((c) => (
                  <div key={c.caption}>
                    {c.caption} — {c.author} · {c.license}
                    {c.source && (
                      <>
                        {" · "}
                        <a href={c.source} target="_blank" rel="noopener noreferrer">
                          manba
                        </a>
                      </>
                    )}
                  </div>
                ))
              : "Hali rasm yuklanmagan."}
          </div>
        </details>
      </section>

      {/* ---------------- exams ---------------- */}
      <section className="card stack">
        <h2>Barcha testlar</h2>
        <div className="tablewrap">
          <table>
            <thead>
              <tr>
                <th>Sana</th>
                <th>Foydalanuvchi</th>
                <th>Nomzod</th>
                <th>Rejim</th>
                <th>Javoblar</th>
                <th>Telegram</th>
                <th>Ball</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {exams.length === 0 ? (
                <tr>
                  <td colSpan={8} className="note">
                    Hali test yo‘q.
                  </td>
                </tr>
              ) : (
                exams.map((r) => (
                  <tr key={r.id}>
                    <td className="num">
                      <a href={`/r/${r.id}`}>{new Date(r.createdAt).toLocaleString("uz-UZ", { dateStyle: "short", timeStyle: "short" })}</a>
                    </td>
                    <td>{r.userName}</td>
                    <td>{r.candidate}</td>
                    <td>{MODE_NAMES[r.mode]}</td>
                    <td className="num">{r.answers}</td>
                    <td>{TG_LABEL[r.telegram] ?? r.telegram}</td>
                    <td className="num">{r.total != null ? `${r.total} / ${r.max} · ${r.level}` : "—"}</td>
                    <td>
                      <div className="row" style={{ flexWrap: "nowrap" }}>
                        {env.ai !== "none" && (
                          <button className="sm" onClick={() => void act(() => api(`/api/admin/exams/${r.id}`, { method: "POST" }), () => setNote({ text: "Qayta baholash boshlandi." }))}>
                            Baholash
                          </button>
                        )}
                        <button
                          className="sm"
                          onClick={() => {
                            if (arm("ex" + r.id)) void act(() => api(`/api/admin/exams/${r.id}`, { method: "DELETE" }), loadExams);
                          }}
                        >
                          {armedKey === "ex" + r.id ? "Rostdanmi?" : "O‘chirish"}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
