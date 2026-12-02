// Exams: start (counts toward the daily limit), finish (answers uploaded), process (AI + Telegram).
import "server-only";
import { config } from "./config";
import { db, newId } from "./db";
import { isExamAudioUrl, readFileByUrl } from "./files";
import { aiProvider, finalize } from "./ai";
import { deliverExam, telegramEnabled } from "./telegram";
import { countExamStart, getAdminTelegram, getUser, undoExamStart, usedToday } from "./users";
import { HttpError, type Viewer } from "./auth";
import { PART_NAMES, type Exam, type ExamItem, type ExamSummary, type Mode, type Part } from "./types";

const K = {
  exam: (id: string) => `exam:${id}`,
  all: "exams:all",
  user: (uid: string) => `exams:u:${uid}`,
};
const PARTS: Part[] = ["p11", "p12", "p2", "p3"];
const MODES: Mode[] = ["full", ...PARTS];

export const getExam = (id: string) => db.getJSON<Exam>(K.exam(id));
export const saveExam = (e: Exam) => db.setJSON(K.exam(e.id), e);

export function canSee(v: Viewer, e: Exam) {
  return v.admin || e.userId === v.id;
}

export async function startExam(v: Viewer, mode: string, candidate: string): Promise<Exam> {
  if (!MODES.includes(mode as Mode)) throw new HttpError(400, "Noto‘g‘ri rejim");
  if (!v.admin && v.dailyLimit > 0) {
    const n = await countExamStart(v.id);
    if (n > v.dailyLimit) {
      await undoExamStart(v.id);
      throw new HttpError(429, `Bugungi limit tugadi (${v.dailyLimit} ta test). Ertaga qayta urinib ko‘ring.`);
    }
  }
  const e: Exam = {
    id: `${new Date().toISOString().slice(0, 10).replace(/-/g, "")}-${newId(5)}`,
    userId: v.id,
    userName: v.name,
    candidate: String(candidate || "").trim().slice(0, 80) || v.name,
    mode: mode as Mode,
    status: "recording",
    createdAt: new Date().toISOString(),
    items: [],
    ai: { status: "off" },
    telegram: { status: "off" },
  };
  await saveExam(e);
  await db.lpush(K.all, e.id);
  await db.lpush(K.user(v.id), e.id);
  return e;
}

const str = (v: unknown, max = 600) => String(v ?? "").slice(0, max);
const strList = (v: unknown) => (Array.isArray(v) ? v.slice(0, 6).map((x) => str(x, 300)) : undefined);
const num = (v: unknown, min: number, max: number) => Math.max(min, Math.min(max, Number(v) || 0));

/** Accepts the answers the browser uploaded; only this exam's own files are allowed. */
export async function finishExam(v: Viewer, id: string, rawItems: unknown): Promise<Exam> {
  const e = await getExam(id);
  if (!e || !canSee(v, e)) throw new HttpError(404, "Test topilmadi");
  if (e.status !== "recording") return e; // already finished (double click / retry)
  if (!Array.isArray(rawItems) || !rawItems.length || rawItems.length > 12) throw new HttpError(400, "Javoblar yo‘q");
  e.items = rawItems.map((r: Record<string, unknown>, idx): ExamItem => {
    const part = PARTS.includes(r.part as Part) ? (r.part as Part) : "p11";
    const url = typeof r.audioUrl === "string" && isExamAudioUrl(r.audioUrl, e.id) ? r.audioUrl : null;
    return {
      idx,
      part,
      n: num(r.n, 1, 3),
      label: `${PART_NAMES[part]} · ${num(r.n, 1, 3)}`,
      question: str(r.question),
      questions: strList(r.questions),
      pictures: strList(r.pictures),
      for: strList(r.for),
      against: strList(r.against),
      prep: num(r.prep, 0, 600),
      speak: num(r.speak, 0, 600),
      audioUrl: url,
      audioType: url ? str(r.audioType, 60) : undefined,
      audioBytes: url ? num(r.audioBytes, 0, 100e6) : undefined,
      durationSec: url ? Math.round(num(r.durationSec, 0, 900) * 10) / 10 : undefined,
    };
  });
  e.status = "submitted";
  e.submittedAt = new Date().toISOString();
  const provider = aiProvider(config.aiProvider);
  e.ai = provider ? { status: "pending", provider: provider.name } : { status: "off" };
  e.telegram = { status: telegramEnabled() ? "pending" : "off" };
  await saveExam(e);
  return e;
}

async function userChatId(e: Exam): Promise<number | null> {
  if (e.userId === "admin") return (await getAdminTelegram())?.chatId ?? null;
  return (await getUser(e.userId))?.tgChatId ?? null;
}

/** AI scoring (when connected), then Telegram delivery. Safe to call again (re-send / re-score). */
export async function processExam(id: string, site: string, opts: { ai?: boolean; telegram?: boolean } = { ai: true, telegram: true }) {
  let e = await getExam(id);
  if (!e || e.status !== "submitted") return;

  if (opts.ai) {
    const provider = aiProvider(config.aiProvider);
    if (provider) {
      const why = provider.notReady();
      if (why) {
        e.ai = { status: "error", provider: provider.name, error: why };
      } else {
        e.ai = { status: "pending", provider: provider.name };
        await saveExam(e);
        try {
          const raw = await provider.assess(
            e,
            e.items.map((item) => ({ item, audio: async () => (item.audioUrl ? readFileByUrl(item.audioUrl) : null) })),
          );
          e.assessment = finalize(e, provider.name, raw, provider.name === "mock");
          e.ai = { status: "done", provider: provider.name };
        } catch (err) {
          e.ai = { status: "error", provider: provider.name, error: err instanceof Error ? err.message : String(err) };
        }
      }
      await saveExam(e);
    }
  }

  if (opts.telegram) {
    e = (await getExam(id))!;
    const chat = await userChatId(e);
    e.telegram = { status: telegramEnabled() ? (chat ? "pending" : "not_linked") : "off" };
    await saveExam(e);
    const r = await deliverExam(e, chat, site);
    e = (await getExam(id))!;
    e.telegram = {
      status: r.user,
      admin: r.admin,
      error: r.error,
      sentAt: r.user === "done" || r.admin === "done" ? new Date().toISOString() : e.telegram.sentAt,
    };
    await saveExam(e);
  }
}

export function summarize(e: Exam): ExamSummary {
  return {
    id: e.id,
    userId: e.userId,
    userName: e.userName,
    candidate: e.candidate,
    mode: e.mode,
    status: e.status,
    createdAt: e.createdAt,
    answers: e.items.filter((i) => i.audioUrl).length,
    total: e.assessment?.total ?? null,
    max: e.assessment?.max ?? null,
    level: e.assessment?.level ?? null,
    telegram: e.telegram.status,
  };
}

export async function listExams(v: Viewer | null, limit = 50): Promise<ExamSummary[]> {
  const ids = await db.lrange(v && !v.admin ? K.user(v.id) : K.all, 0, limit - 1);
  const exams = await Promise.all(ids.map(getExam));
  return exams.filter((e): e is Exam => !!e && e.status !== "recording").map(summarize);
}

export async function deleteExam(id: string): Promise<void> {
  const e = await getExam(id);
  if (!e) return;
  const blobs = e.items.map((i) => i.audioUrl).filter((u): u is string => !!u && u.startsWith("https://"));
  if (blobs.length && config.blobToken) {
    const { del } = await import("@vercel/blob");
    await del(blobs).catch((err) => console.error("blob delete", err));
  }
  await db.del(K.exam(id));
  await db.lrem(K.all, id);
  await db.lrem(K.user(e.userId), id);
}

export async function todayInfo(v: Viewer) {
  return { used: v.admin ? 0 : await usedToday(v.id), limit: v.admin ? 0 : v.dailyLimit };
}
