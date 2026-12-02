"use client";
// Result page: Telegram delivery status, AI assessment (when connected) and every answer with its question and audio.
import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/client/api";
import { CEFR_BANDS, CRITERIA } from "@/lib/ai/rubric";
import { MODE_NAMES, PART_NAMES, type AnswerAssessment, type CriterionKey, type Exam, type ExamItem } from "@/lib/types";
import TelegramConnect from "./TelegramConnect";

const BAND_COLORS = ["#2E8A5A", "#3F93A8", "#C9A24A", "var(--line)"];

function List({ items }: { items?: string[] }) {
  if (!items?.length) return <p className="note">—</p>;
  return (
    <ul className="clean">
      {items.map((x, i) => (
        <li key={i}>{x}</li>
      ))}
    </ul>
  );
}

function Bar({ label, v, max, text }: { label: string; v: number; max: number; text?: string }) {
  const pct = max ? Math.max(0, Math.min(100, (v / max) * 100)) : 0;
  return (
    <div className="barrow">
      <span>{label}</span>
      <div className="track">
        <i style={{ width: `${pct}%` }} />
      </div>
      <span className="v">{text ?? `${v} / ${max}`}</span>
    </div>
  );
}

function Question({ item }: { item: ExamItem }) {
  return (
    <div className="stack" style={{ gap: 8 }}>
      {item.pictures?.length ? (
        <span className="qmeta">{item.pictures.length === 2 ? `Rasmlar: A — ${item.pictures[0]}; B — ${item.pictures[1]}` : `Rasm: ${item.pictures[0]}`}</span>
      ) : null}
      {item.part === "p2" && item.questions ? (
        <ol className="clean qtext">
          {item.questions.map((q) => (
            <li key={q}>{q}</li>
          ))}
        </ol>
      ) : item.part === "p3" ? (
        <>
          <p className="qtext">
            <b>{item.question}</b>
          </p>
          <div className="debate small">
            <div className="side for">
              <h4>FOR</h4>
              <List items={item.for} />
            </div>
            <div className="side against">
              <h4>AGAINST</h4>
              <List items={item.against} />
            </div>
          </div>
        </>
      ) : (
        <p className="qtext">
          <b>{item.question}</b>
        </p>
      )}
    </div>
  );
}

function Assessment({ a }: { a: AnswerAssessment }) {
  return (
    <>
      {a.transcript && <blockquote className="transcript">{a.transcript}</blockquote>}
      {Object.keys(a.scores).length > 0 && (
        <div className="crit">
          {Object.entries(a.scores).map(([k, v]) => (
            <div key={k}>
              <span>{CRITERIA[k as CriterionKey]?.name ?? k}</span>
              <b>{v} / 5</b>
            </div>
          ))}
        </div>
      )}
      {a.comment && (
        <p>
          {a.level && <span className="lvl-tag">{a.level}</span>} {a.comment}
        </p>
      )}
      {(a.strengths?.length || a.improvements?.length) && (
        <div className="two">
          <div className="stack" style={{ gap: 6 }}>
            <h3>Yaxshi chiqdi</h3>
            <List items={a.strengths} />
          </div>
          <div className="stack" style={{ gap: 6 }}>
            <h3>Yaxshilash mumkin</h3>
            <List items={a.improvements} />
          </div>
        </div>
      )}
      {a.errors?.length ? (
        <div className="tablewrap">
          <table className="errs">
            <thead>
              <tr>
                <th>Xato</th>
                <th>To‘g‘risi</th>
                <th>Izoh</th>
              </tr>
            </thead>
            <tbody>
              {a.errors.map((e, i) => (
                <tr key={i}>
                  <td>{e.wrong}</td>
                  <td>{e.correct}</td>
                  <td>{e.why}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      {a.vocabulary?.length ? (
        <div className="vocab">
          {a.vocabulary.map((x) => (
            <span key={x}>{x}</span>
          ))}
        </div>
      ) : null}
      {a.betterAnswer && (
        <details>
          <summary>Namunaviy kuchliroq javob</summary>
          <p className="better">{a.betterAnswer}</p>
        </details>
      )}
    </>
  );
}

export default function ResultView({ initial, admin, telegramOn }: { initial: Exam; admin: boolean; telegramOn: boolean }) {
  const [e, setE] = useState(initial);
  const [msg, setMsg] = useState<string | null>(null);
  const [linkedNow, setLinkedNow] = useState(false);

  const reload = useCallback(async () => {
    try {
      setE(await api<Exam>(`/api/exams/${initial.id}`));
    } catch {
      /* keep what we have */
    }
  }, [initial.id]);

  const busy = e.ai.status === "pending" || e.telegram.status === "pending";
  useEffect(() => {
    if (!busy) return;
    const id = setInterval(() => void reload(), 2500);
    return () => clearInterval(id);
  }, [busy, reload]);

  async function sendTelegram() {
    setMsg(null);
    try {
      await api(`/api/exams/${e.id}/telegram`, { method: "POST" });
      setE({ ...e, telegram: { ...e.telegram, status: "pending" } });
    } catch (err) {
      setMsg((err as Error).message);
    }
  }

  const A = e.assessment;
  const when = new Date(e.submittedAt || e.createdAt).toLocaleString("uz-UZ", { dateStyle: "short", timeStyle: "short" });
  const tg = e.telegram;

  const parts = A
    ? (["p11", "p12", "p2", "p3"] as const)
        .map((p) => {
          const rows = A.answers.filter((x) => e.items[x.idx]?.part === p);
          return rows.length ? { name: PART_NAMES[p], pts: Math.round(rows.reduce((s, x) => s + x.points, 0) * 10) / 10, max: rows.reduce((s, x) => s + x.max, 0) } : null;
        })
        .filter((x): x is { name: string; pts: number; max: number } => !!x)
    : [];
  const crit = A
    ? (Object.keys(CRITERIA) as CriterionKey[])
        .map((k) => {
          const rows = A.answers.filter((x) => x.scores[k] !== undefined);
          const w = rows.reduce((s, x) => s + x.max, 0);
          return rows.length && w ? { k, v: Math.round((rows.reduce((s, x) => s + (x.scores[k] ?? 0) * x.max, 0) / w) * 10) / 10 } : null;
        })
        .filter((x): x is { k: CriterionKey; v: number } => !!x)
    : [];

  return (
    <div className="wrap">
      <header className="top">
        <div className="brand">
          <h1>Test natijasi</h1>
          <span>
            {e.candidate || e.userName} · {when} · {MODE_NAMES[e.mode]}
            {admin && e.userName !== e.candidate ? ` · ${e.userName}` : ""}
          </span>
        </div>
        <div className="row">
          {admin && (
            <a className="btn" href="/admin">
              Admin panel
            </a>
          )}
          <a className="btn primary" href="/">
            Yangi test
          </a>
        </div>
      </header>

      {/* Telegram */}
      {telegramOn && (
        <section className="card stack">
          <h2>Telegram</h2>
          {tg.status === "pending" && (
            <p className="row">
              <span className="spin" /> Javoblaringiz Telegram’ga yuborilmoqda…
            </p>
          )}
          {tg.status === "done" && (
            <p className="ok-msg">
              ✓ Barcha javoblar audio yozuvlari savollari bilan Telegram’ga yuborildi
              {tg.sentAt ? ` (${new Date(tg.sentAt).toLocaleTimeString("uz-UZ", { timeStyle: "short" })})` : ""}.
            </p>
          )}
          {tg.status === "error" && <p className="err">Telegram’ga yuborishda xato: {tg.error}</p>}
          {tg.status === "not_linked" && !linkedNow && <p className="muted">Telegram ulanmagan, shuning uchun natija yuborilmadi. Ulang — keyin shu testni yuborish mumkin.</p>}
          {(tg.status === "not_linked" || linkedNow) && <TelegramConnect compact onLinked={() => setLinkedNow(true)} />}
          {(tg.status === "error" || tg.status === "done" || linkedNow) && (
            <div className="row">
              <button className={linkedNow ? "primary" : ""} onClick={() => void sendTelegram()}>
                {tg.status === "done" ? "Yana bir marta yuborish" : "Telegram’ga yuborish"}
              </button>
            </div>
          )}
          {admin && tg.admin && tg.admin !== "off" && <p className="note">Admin nusxasi: {tg.admin === "done" ? "yuborildi" : tg.admin === "error" ? "xato" : tg.admin}</p>}
          {msg && <p className="err">{msg}</p>}
        </section>
      )}

      {/* AI assessment */}
      <section className="card stack">
        {e.ai.status === "off" && (
          <>
            <h2>AI baholash</h2>
            <p className="muted">AI baholash hali ulanmagan. U ulanganda ball, daraja va har bir javob tahlili (namunaviy javob bilan) shu yerda va Telegram’da chiqadi.</p>
          </>
        )}
        {e.ai.status === "pending" && (
          <p className="row">
            <span className="spin" /> AI javoblarni baholamoqda…
          </p>
        )}
        {e.ai.status === "error" && (
          <>
            <h2>AI baholash</h2>
            <p className="err">Baholab bo‘lmadi: {e.ai.error}</p>
          </>
        )}
        {A && (
          <>
            {A.isMock && <div className="banner">Sinov rejimi: bu ballar haqiqiy emas, faqat ko‘rinishni tekshirish uchun.</div>}
            <div className="score-hero">
              <div className="big">
                <span className="label">Umumiy ball (taxminiy)</span>
                <b>
                  {A.total}
                  <small> / {A.max}</small>
                </b>
                {A.max !== 75 && <span className="note">75 ballik shkalada ≈ {A.scaled75}</span>}
              </div>
              <div className="stack" style={{ gap: 8 }}>
                <span className="level">{A.level}</span>
                <div className="scale" aria-hidden="true">
                  <div className="bands">
                    {[...CEFR_BANDS].reverse().map(([floor], i, arr) => {
                      const next = i + 1 < arr.length ? arr[i + 1][0] : 75;
                      return <span key={floor} style={{ width: `${((next - floor) / 75) * 100}%`, background: BAND_COLORS[arr.length - 1 - i] }} />;
                    })}
                  </div>
                  <div className="ticks">
                    {[0, 38, 51, 65, 75].map((t) => (
                      <span key={t} style={{ left: `${(t / 75) * 100}%` }}>
                        {t}
                      </span>
                    ))}
                  </div>
                  <span className="mk" style={{ left: `${(A.scaled75 / 75) * 100}%` }} />
                </div>
              </div>
            </div>
            <div className="two">
              <div className="stack">
                <h3>Bo‘limlar bo‘yicha</h3>
                <div className="bars">
                  {parts.map((p) => (
                    <Bar key={p.name} label={p.name} v={p.pts} max={p.max} />
                  ))}
                </div>
              </div>
              <div className="stack">
                <h3>Mezonlar bo‘yicha</h3>
                <div className="bars">
                  {crit.map((c) => (
                    <Bar key={c.k} label={CRITERIA[c.k].name} v={c.v} max={5} text={`${c.v.toFixed(1)} / 5`} />
                  ))}
                </div>
              </div>
            </div>
            {A.summary && (
              <div className="stack">
                <h3>Umumiy xulosa</h3>
                <p>{A.summary.text}</p>
                <div className="two">
                  <div className="stack" style={{ gap: 6 }}>
                    <h3>Kuchli tomonlar</h3>
                    <List items={A.summary.strengths} />
                  </div>
                  <div className="stack" style={{ gap: 6 }}>
                    <h3>Ustida ishlash kerak</h3>
                    <List items={A.summary.weaknesses} />
                  </div>
                </div>
                {A.summary.plan?.length ? (
                  <div className="stack" style={{ gap: 6 }}>
                    <h3>Keyingi 2 hafta uchun reja</h3>
                    <List items={A.summary.plan} />
                  </div>
                ) : null}
              </div>
            )}
          </>
        )}
      </section>

      {/* Answers */}
      <h2 style={{ marginTop: 6 }}>Javoblar</h2>
      {e.items.map((item) => {
        const a = A?.answers.find((x) => x.idx === item.idx);
        return (
          <article key={item.idx} className="card answer">
            <div className="answer-head">
              <span className="label">
                {PART_NAMES[item.part]} · {item.n}-savol · {item.speak} s
              </span>
              {a && (
                <span className="pts">
                  {a.points}
                  <small> / {a.max}</small>
                </span>
              )}
            </div>
            <Question item={item} />
            {item.audioUrl ? <audio controls preload="none" src={item.audioUrl} /> : <p className="note">Bu savolga javob yozilmadi.</p>}
            {a && <Assessment a={a} />}
          </article>
        );
      })}
      <p className="note">Ball AI tomonidan taxminiy hisoblanadi va rasmiy natija emas. Darajalar: B1 — 38–50, B2 — 51–64, C1 — 65–75.</p>
    </div>
  );
}
