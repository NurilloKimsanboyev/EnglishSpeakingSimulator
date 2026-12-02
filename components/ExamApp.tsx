"use client";
// Setup → full-screen exam (question + timer, stage map on top, microphone bar below) → MP3 + upload → result page.
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { api, fmt, store } from "@/lib/client/api";
import { Mic, micError } from "@/lib/client/audio";
import { toMp3 } from "@/lib/client/mp3";
import { initSpeech, say } from "@/lib/client/speech";
import { buildSteps, DEFAULT_TIMES, INSTRUCTIONS, type Step, type Times } from "@/lib/client/steps";
import { uploadAnswer, withRetry, type UploadMode } from "@/lib/client/upload";
import { POINTS, TOTAL_MAX } from "@/lib/ai/rubric";
import { MODE_NAMES, PART_NAMES, type Bank, type ExamSummary, type Mode, type Part } from "@/lib/types";
import PictureCard from "./Picture";
import TelegramConnect from "./TelegramConnect";

interface Props {
  viewer: { name: string; admin: boolean };
  bank: Bank;
  uploadMode: UploadMode;
  today: { used: number; limit: number };
  pastExams: ExamSummary[];
  aiConnected: boolean;
}

type Ring = { cls: string; label: string; left: number; total: number };
type Rec = { blob: Blob; seconds: number } | null;
type Saving = { stage: "convert" | "upload" | "finish"; done: number; total: number; error?: string };

const CIRC = 326.73;
const LVL_N = 40;
const TIME_ROWS: { label: string; prep: keyof Times | null; speak: keyof Times; pts: string }[] = [
  { label: "Part 1.1 · 3 savol", prep: "p11_prep", speak: "p11_speak", pts: POINTS.p11.join(" + ") },
  { label: "Part 1.2 · 1-savol", prep: "p12_prep", speak: "p12_first", pts: String(POINTS.p12[0]) },
  { label: "Part 1.2 · 2–3-savol", prep: null, speak: "p12_speak", pts: POINTS.p12.slice(1).join(" + ") },
  { label: "Part 2", prep: "p2_prep", speak: "p2_speak", pts: String(POINTS.p2[0]) },
  { label: "Part 3", prep: "p3_prep", speak: "p3_speak", pts: String(POINTS.p3[0]) },
];

function StepContent({ step }: { step: Step }) {
  const v = step.view;
  if (v.kind === "part2") {
    return (
      <>
        <div className="pics one">
          <PictureCard p={v.picture} />
        </div>
        <ol className="qlist">
          {v.questions.map((q) => (
            <li key={q}>{q}</li>
          ))}
        </ol>
      </>
    );
  }
  if (v.kind === "part3") {
    return (
      <>
        <p className="topic">{v.topic}</p>
        <div className="debate">
          <div className="side for">
            <h4>FOR</h4>
            <ul>{v.for.map((x) => <li key={x}>{x}</li>)}</ul>
          </div>
          <div className="side against">
            <h4>AGAINST</h4>
            <ul>{v.against.map((x) => <li key={x}>{x}</li>)}</ul>
          </div>
        </div>
      </>
    );
  }
  return (
    <>
      {v.pictures && (
        <div className="pics">
          <PictureCard p={v.pictures[0]} tag="A" />
          <PictureCard p={v.pictures[1]} tag="B" />
        </div>
      )}
      <p className="question">{v.text}</p>
    </>
  );
}

export default function ExamApp({ viewer, bank, uploadMode, today, pastExams, aiConnected }: Props) {
  const router = useRouter();
  const [phase, setPhase] = useState<"setup" | "exam" | "saving">("setup");
  const [candidate, setCandidate] = useState(viewer.admin ? "" : viewer.name);
  const [mode, setMode] = useState<Mode>("full");
  const [tts, setTts] = useState(true);
  const [times, setTimes] = useState<Times>(DEFAULT_TIMES);
  const [msg, setMsg] = useState<{ text: string; err?: boolean } | null>(null);
  const [meterOn, setMeterOn] = useState(false);
  const [busy, setBusy] = useState(false);

  // exam view
  const [steps, setSteps] = useState<Step[]>([]);
  const [cur, setCur] = useState<{ i: number; intro: Part | null }>({ i: 0, intro: null });
  const [progress, setProgress] = useState({ i: 0, frac: 0 });
  const [ring, setRing] = useState<Ring>({ cls: "", label: "Kuting", left: 0, total: 0 });
  const [live, setLive] = useState(false);
  const [saving, setSaving] = useState<Saving | null>(null);

  const mic = useRef(new Mic());
  const abort = useRef<{ aborted: boolean; hooks: (() => void)[] }>({ aborted: false, hooks: [] });
  const inExam = useRef(false);
  const lvlRef = useRef<HTMLDivElement>(null);
  const setupMeterRef = useRef<HTMLElement>(null);
  const recClockRef = useRef<HTMLElement>(null);
  const recTotal = useRef(0);
  const raf = useRef(0);
  const pending = useRef<{ examId: string; steps: Step[]; recs: Rec[]; files: (Blob | null)[]; urls: (string | null)[] } | null>(null);

  const limitReached = !viewer.admin && today.limit > 0 && today.used >= today.limit;

  /* ---------- settings from this device ---------- */
  useEffect(() => {
    initSpeech();
    setTimes({ ...DEFAULT_TIMES, ...store.get<Partial<Times>>("mls_times", {}) });
    setMode(store.get<Mode>("mls_mode", "full"));
    if (viewer.admin) setCandidate(store.get("mls_cand", ""));
  }, [viewer.admin]);

  const setTime = (k: keyof Times, v: string) => {
    const n = Math.max(0, parseInt(v) || 0);
    const t = { ...times, [k]: n };
    setTimes(t);
    store.set("mls_times", t);
  };

  /* ---------- level meter (drawn straight into the DOM, 60 fps) ---------- */
  const startMeter = useCallback(() => {
    cancelAnimationFrame(raf.current);
    const buf = new Uint8Array(new ArrayBuffer(1024));
    const hist = new Array(LVL_N).fill(0);
    let frame = 0;
    const loop = () => {
      const lv = mic.current.level(buf);
      if (setupMeterRef.current) setupMeterRef.current.style.width = `${lv * 100}%`;
      const bars = lvlRef.current?.children;
      if (bars && ++frame % 3 === 0) {
        hist.push(lv);
        hist.shift();
        for (let i = 0; i < bars.length; i++) (bars[i] as HTMLElement).style.height = `${Math.max(10, hist[i] * 100)}%`;
      }
      if (recClockRef.current) recClockRef.current.textContent = fmt(recTotal.current + mic.current.elapsed);
      raf.current = requestAnimationFrame(loop);
    };
    loop();
  }, []);
  useEffect(() => () => cancelAnimationFrame(raf.current), []);

  /* ---------- exam engine ---------- */
  const hook = (fn: () => void) => abort.current.hooks.push(fn);
  const wait = (ms: number) =>
    new Promise<void>((res, rej) => {
      if (abort.current.aborted) return rej(new Error("abort"));
      const t = setTimeout(res, ms);
      hook(() => {
        clearTimeout(t);
        rej(new Error("abort"));
      });
    });
  const countdown = (sec: number, cls: string, label: string, onTick: (el: number) => void) =>
    new Promise<void>((res, rej) => {
      if (sec <= 0) return res();
      const t0 = performance.now();
      const tick = () => {
        const el = (performance.now() - t0) / 1000;
        const left = Math.max(0, sec - el);
        setRing({ cls, label, left: Math.ceil(left), total: sec });
        onTick(Math.min(el, sec));
        if (left <= 0) {
          clearInterval(id);
          res();
        }
      };
      const id = setInterval(tick, 100);
      tick();
      hook(() => {
        clearInterval(id);
        rej(new Error("abort"));
      });
    });

  async function start() {
    setMsg(null);
    if (limitReached) return;
    mic.current.ensureCtx();
    document.documentElement.requestFullscreen?.().catch(() => {});
    try {
      await mic.current.init();
    } catch (e) {
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
      setMsg({ text: micError(e), err: true });
      return;
    }
    let examId: string;
    setBusy(true);
    try {
      examId = (await api<{ id: string }>("/api/exams", { json: { mode, candidate } })).id;
    } catch (e) {
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
      setMsg({ text: (e as Error).message, err: true });
      setBusy(false);
      return;
    }
    setBusy(false);
    store.set("mls_mode", mode);
    if (viewer.admin) store.set("mls_cand", candidate);
    const S = buildSteps(bank, mode, times);
    void run(examId, S);
  }

  async function run(examId: string, S: Step[]) {
    abort.current = { aborted: false, hooks: [] };
    recTotal.current = 0;
    const recs: Rec[] = [];
    setSteps(S);
    setProgress({ i: 0, frac: 0 });
    setCur({ i: 0, intro: null });
    setLive(false);
    setPhase("exam");
    document.body.classList.add("in-exam");
    inExam.current = true;
    window.history.pushState({ exam: 1 }, "");
    let wake: WakeLockSentinel | null = null;
    try {
      wake = (await navigator.wakeLock?.request("screen")) ?? null;
    } catch {
      /* not supported */
    }
    startMeter();
    let finished = 0;
    try {
      for (let i = 0; i < S.length; i++) {
        const s = S[i];
        const tot = s.prep + s.speak || 1;
        setProgress({ i, frac: 0 });
        if (s.intro) {
          setCur({ i, intro: s.part });
          setRing({ cls: "listen", label: "Tinglang", left: 0, total: 0 });
          await say(INSTRUCTIONS[s.part], tts, hook);
        }
        setCur({ i, intro: null });
        setRing({ cls: "listen", label: "Tinglang", left: 0, total: 0 });
        await say(s.say, tts, hook);
        await countdown(s.prep, "prep", "Tayyorlaning", (el) => setProgress({ i, frac: el / tot }));
        mic.current.beep(880, 0.3);
        mic.current.start();
        setLive(true);
        try {
          await countdown(s.speak, "speak", "Gapiring", (el) => setProgress({ i, frac: (s.prep + el) / tot }));
        } finally {
          recTotal.current += mic.current.elapsed;
          recs[i] = await mic.current.stop();
          setLive(false);
        }
        finished = i + 1;
        mic.current.beep(520, 0.35);
        setProgress({ i: i + 1, frac: 0 });
        await wait(700);
      }
    } catch (e) {
      if ((e as Error).message !== "abort") console.error(e);
    }
    try {
      await wake?.release();
    } catch {
      /* ignore */
    }
    inExam.current = false;
    cancelAnimationFrame(raf.current);
    if ("speechSynthesis" in window) speechSynthesis.cancel();
    document.body.classList.remove("in-exam");
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    const n = Math.max(finished, recs.filter(Boolean).length);
    if (!recs.slice(0, n).some(Boolean)) {
      setPhase("setup");
      setMsg({ text: "Test javobsiz to‘xtatildi.", err: true });
      return;
    }
    pending.current = { examId, steps: S.slice(0, n), recs: recs.slice(0, n), files: [], urls: [] };
    void save();
  }

  /** MP3 conversion → upload → finish. Can be resumed with the retry button. */
  async function save() {
    const p = pending.current;
    if (!p) return;
    setPhase("saving");
    const total = p.recs.length;
    try {
      for (let i = 0; i < total; i++) {
        if (p.files[i] !== undefined) continue;
        setSaving({ stage: "convert", done: i, total });
        const r = p.recs[i];
        p.files[i] = r ? ((await toMp3(r.blob, mic.current.ensureCtx())) ?? r.blob) : null;
      }
      for (let i = 0; i < total; i++) {
        if (p.urls[i]) continue;
        setSaving({ stage: "upload", done: i, total });
        const f = p.files[i];
        if (!f) {
          p.urls[i] = null;
          continue;
        }
        const ext = f.type === "audio/mpeg" ? "mp3" : f.type === "audio/mp4" ? "m4a" : f.type.includes("ogg") ? "ogg" : "webm";
        const name = `${String(i + 1).padStart(2, "0")}-${p.steps[i].part}-${p.steps[i].n}.${ext}`;
        p.urls[i] = await withRetry(() => uploadAnswer(uploadMode, p.examId, f, name));
      }
      setSaving({ stage: "finish", done: total, total });
      const items = p.steps.map((s, i) => ({
        part: s.part,
        n: s.n,
        ...s.meta,
        prep: s.prep,
        speak: s.speak,
        audioUrl: p.urls[i],
        audioType: p.files[i]?.type,
        audioBytes: p.files[i]?.size,
        durationSec: p.recs[i]?.seconds,
      }));
      await withRetry(() => api(`/api/exams/${p.examId}/finish`, { json: { items } }));
      pending.current = null;
      router.push(`/r/${p.examId}`);
    } catch (e) {
      setSaving((s) => ({ ...(s ?? { stage: "upload", done: 0, total }), error: (e as Error).message || "Saqlab bo‘lmadi" }));
    }
  }

  /* ---------- exam-time guards: no going back, Esc twice = emergency stop ---------- */
  useEffect(() => {
    let lastEsc = 0;
    const key = (e: KeyboardEvent) => {
      if (!inExam.current || e.key !== "Escape") return;
      const now = Date.now();
      if (now - lastEsc < 1500) {
        abort.current.aborted = true;
        const h = abort.current.hooks;
        abort.current.hooks = [];
        h.forEach((f) => f());
      }
      lastEsc = now;
    };
    const pop = () => inExam.current && window.history.pushState({ exam: 1 }, "");
    const unload = (e: BeforeUnloadEvent) => {
      if (inExam.current || pending.current) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    document.addEventListener("keydown", key);
    window.addEventListener("popstate", pop);
    window.addEventListener("beforeunload", unload);
    return () => {
      document.removeEventListener("keydown", key);
      window.removeEventListener("popstate", pop);
      window.removeEventListener("beforeunload", unload);
    };
  }, []);

  async function micTest() {
    try {
      await mic.current.init();
      setMeterOn(true);
      startMeter();
      mic.current.beep(880, 0.25);
      setMsg({ text: "Mikrofon ulandi. Biror narsa gapiring — yashil chiziq harakatlanishi kerak." });
    } catch (e) {
      setMsg({ text: micError(e), err: true });
    }
  }

  /* ================================================================ render */
  if (phase === "exam") {
    const groups: { p: Part; idx: number[] }[] = [];
    steps.forEach((s, i) => {
      const g = groups.find((x) => x.p === s.part);
      if (g) g.idx.push(i);
      else groups.push({ p: s.part, idx: [i] });
    });
    const step = steps[cur.i];
    return (
      <section id="exam">
        <div className="exam-top">
          <div className="map">
            {groups.map((g) => {
              const done = g.idx.every((k) => k < progress.i);
              const isCur = g.idx.includes(progress.i);
              return (
                <div key={g.p} className={`mgrp${done ? " done" : ""}${isCur ? " cur" : ""}`}>
                  <span className="ml">
                    {PART_NAMES[g.p]}
                    {isCur && g.idx.length > 1 ? ` · ${g.idx.indexOf(progress.i) + 1}/${g.idx.length}` : ""}
                    {done ? " ✓" : ""}
                  </span>
                  <div className="segs">
                    {g.idx.map((k) => (
                      <div key={k} className={`seg${k < progress.i ? " done" : ""}`}>
                        <i style={{ width: k < progress.i ? "100%" : k === progress.i ? `${Math.min(1, progress.frac) * 100}%` : "0" }} />
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
        <div className="exam-main">
          <div className="exam-stage">
            {cur.intro ? (
              <p className="exam-part">{PART_NAMES[cur.intro]}</p>
            ) : step ? (
              <>
                <div className="qnum">{PART_NAMES[step.part]}</div>
                <StepContent step={step} />
              </>
            ) : null}
          </div>
          <div className="exam-timer">
            <div className={`ring ${ring.cls}`}>
              <svg viewBox="0 0 120 120" aria-hidden="true">
                <circle className="track" cx="60" cy="60" r="52" strokeWidth="8" />
                <circle className="bar" cx="60" cy="60" r="52" strokeWidth="8" strokeDasharray={CIRC} strokeDashoffset={ring.total ? CIRC * (1 - ring.left / ring.total) : 0} />
              </svg>
              <div className="t">
                <b>{fmt(ring.left)}</b>
                <span className="phase">{ring.label}</span>
              </div>
            </div>
          </div>
        </div>
        <div className="exam-bottom">
          <div className={`mic${live ? " live" : ""}`}>
            <svg className="mic-ic" viewBox="0 0 24 24" aria-hidden="true">
              <rect x="9" y="3" width="6" height="11" rx="3" />
              <path d="M5 11a7 7 0 0 0 14 0M12 18v3" fill="none" strokeWidth="2" strokeLinecap="round" />
            </svg>
            <span className="dot" />
            <span id="micTxt">{live ? "Yozib olinmoqda" : "Mikrofon ulangan · yozuv javob vaqtida boshlanadi"}</span>
            <div className="lvl" ref={lvlRef}>
              {Array.from({ length: LVL_N }, (_, i) => (
                <b key={i} />
              ))}
            </div>
            <code ref={recClockRef}>0:00</code>
          </div>
        </div>
      </section>
    );
  }

  if (phase === "saving") {
    const st = saving;
    const order = ["convert", "upload", "finish"] as const;
    const k = st ? order.indexOf(st.stage) : 0;
    const labels = ["Javoblar MP3 formatiga o‘girilmoqda", "Javoblar yuklanmoqda", "Test saqlanmoqda"];
    const pct = st ? ((k + (st.total ? st.done / st.total : 0)) / 3) * 100 : 0;
    return (
      <div className="wrap">
        <section className="card proc stack">
          <h2>Javoblar saqlanmoqda</h2>
          <p className="muted">Sahifani yopmang. Bu bir necha soniya oladi.</p>
          <div className="steps">
            {labels.map((l, j) => (
              <div key={l} className={`pstep${j < k ? " done" : j === k ? " cur" : ""}`}>
                <span className="mk" />
                <span>{l}</span>
                <span className="num">{j === k && st && st.stage !== "finish" ? `${st.done + 1} / ${st.total}` : ""}</span>
              </div>
            ))}
          </div>
          <div className="prog">
            <i style={{ width: `${pct}%` }} />
          </div>
          {st?.error && (
            <div className="stack" style={{ gap: 10 }}>
              <p className="err">{st.error}. Internet aloqasini tekshirib, qayta urinib ko‘ring — yozuvlaringiz shu sahifada saqlanib turibdi.</p>
              <div className="row" style={{ justifyContent: "center" }}>
                <button className="primary" onClick={() => void save()}>
                  Qayta urinish
                </button>
              </div>
            </div>
          )}
        </section>
      </div>
    );
  }

  return (
    <div className="wrap">
      <header className="top">
        <div className="brand">
          <h1>Multilevel Speaking Simulyator</h1>
          <span>CEFR Multilevel (O‘zbekiston) · Speaking demo-imtihoni</span>
        </div>
        <div className="row">
          <span className="chip">{viewer.name}</span>
          {viewer.admin && (
            <a className="btn" href="/admin">
              Admin panel
            </a>
          )}
        </div>
      </header>

      <section className="stack">
        <div className="card stack">
          <div>
            <h2>Imtihonga tayyorgarlik</h2>
            <p className="muted">
              Sozlamalarni tekshirib, “Imtihonni boshlash”ni bosing. Test to‘xtovsiz davom etadi: savollar o‘z vaqti bilan almashadi, orqaga qaytib bo‘lmaydi.
              Tugagach javoblaringiz saqlanadi va Telegram’ga savollari bilan yuboriladi.
            </p>
          </div>
          <div className="row">
            <label htmlFor="cand" className="label">
              Ism
            </label>
            <input type="text" id="cand" value={candidate} onChange={(e) => setCandidate(e.target.value)} placeholder="Nomzod ismi familiyasi" autoComplete="name" />
            <label htmlFor="mode" className="label">
              Rejim
            </label>
            <select id="mode" value={mode} onChange={(e) => setMode(e.target.value as Mode)}>
              <option value="full">To‘liq test (1.1 → 1.2 → 2 → 3)</option>
              <option value="p11">Faqat Part 1.1</option>
              <option value="p12">Faqat Part 1.2</option>
              <option value="p2">Faqat Part 2</option>
              <option value="p3">Faqat Part 3</option>
            </select>
          </div>
          <label className="check">
            <input type="checkbox" id="tts" checked={tts} onChange={(e) => setTts(e.target.checked)} /> Ko‘rsatma va savollarni ovozli o‘qish (imtihondagidek)
          </label>
          <div className="row">
            <button id="mictest" onClick={() => void micTest()}>
              Mikrofonni tekshirish
            </button>
            <button id="start" className="primary" disabled={busy || limitReached} onClick={() => void start()}>
              {busy ? "Boshlanmoqda…" : "Imtihonni boshlash"}
            </button>
          </div>
          <div className="meter" hidden={!meterOn}>
            <i ref={setupMeterRef} />
          </div>
          {msg && <div className={msg.err ? "note err" : "note"}>{msg.text}</div>}
          <div className="note" id="limitMsg">
            {viewer.admin ? (
              "Admin rejimi: limit yo‘q."
            ) : limitReached ? (
              <span className="err">Bugungi limit tugadi ({today.limit} ta test). Ertaga qayta kiring.</span>
            ) : today.limit ? (
              `Bugun topshirilgan testlar: ${today.used} / ${today.limit}`
            ) : null}
          </div>
        </div>

        <div className="card">
          <TelegramConnect />
        </div>

        <div className="card stack">
          <h2>Vaqt jadvali (sekund)</h2>
          <div className="tablewrap">
            <table>
              <thead>
                <tr>
                  <th>Bo‘lim</th>
                  <th>Tayyorlanish</th>
                  <th>Javob</th>
                  <th>Maks. ball</th>
                </tr>
              </thead>
              <tbody>
                {TIME_ROWS.map((r) => (
                  <tr key={r.label}>
                    <td>{r.label}</td>
                    <td>
                      {r.prep ? (
                        <input type="number" min={0} aria-label={`${r.label} tayyorlanish`} value={times[r.prep]} onChange={(e) => setTime(r.prep!, e.target.value)} />
                      ) : (
                        <span className="muted">yuqoridagidek</span>
                      )}
                    </td>
                    <td>
                      <input type="number" min={5} aria-label={`${r.label} javob`} value={times[r.speak]} onChange={(e) => setTime(r.speak, e.target.value)} />
                    </td>
                    <td className="num">{r.pts}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="row">
            <button
              onClick={() => {
                setTimes(DEFAULT_TIMES);
                store.set("mls_times", DEFAULT_TIMES);
              }}
            >
              Standart vaqtlar
            </button>
            <span className="note">
              Jami: <b className="num">{TOTAL_MAX}</b> ball{aiConnected ? "" : " · AI baholash keyinroq ulanadi"}
            </span>
          </div>
        </div>

        {pastExams.length > 0 && (
          <div className="card stack">
            <h2>Oldingi testlar</h2>
            <div className="history">
              {pastExams.map((r) => (
                <a key={r.id} href={`/r/${r.id}`}>
                  <span>
                    <b>{r.candidate || r.userName}</b>{" "}
                    <span className="note">
                      · {new Date(r.createdAt).toLocaleString("uz-UZ", { dateStyle: "short", timeStyle: "short" })} · {MODE_NAMES[r.mode]} · {r.answers} ta javob
                    </span>
                  </span>
                  <span className="num">{r.total != null ? `${r.total} / ${r.max}` : "—"}</span>
                  <span className="lvl-tag">{r.level || (r.telegram === "done" ? "Telegram ✓" : "—")}</span>
                </a>
              ))}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
