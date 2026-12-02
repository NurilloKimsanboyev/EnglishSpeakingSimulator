// Telegram bot: linking users (/start <code>) and delivering exam results
// (audio of every answer with its question, plus the AI assessment once AI is connected).
import "server-only";
import { createHash } from "crypto";
import { config } from "./config";
import { db } from "./db";
import { readFileByUrl } from "./files";
import { CRITERIA } from "./ai/rubric";
import { MODE_NAMES, PART_NAMES, type Exam, type ExamItem, type AnswerAssessment, type CriterionKey } from "./types";
import { getAdminTelegram, linkTelegram, unlinkTelegramChat } from "./users";

export const telegramEnabled = () => !!config.telegramToken;

export function webhookSecret(): string {
  return config.telegramSecret || createHash("sha256").update("ms-webhook:" + config.telegramToken).digest("hex").slice(0, 40);
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

type TgResponse<T> = { ok: boolean; result?: T; description?: string; error_code?: number; parameters?: { retry_after?: number } };

export async function tg<T = unknown>(method: string, body?: Record<string, unknown> | FormData): Promise<T> {
  if (!config.telegramToken) throw new Error("TELEGRAM_BOT_TOKEN ko‘rsatilmagan");
  const url = `${config.telegramApiBase}/bot${config.telegramToken}/${method}`;
  for (let attempt = 0; ; attempt++) {
    const init: RequestInit =
      body instanceof FormData
        ? { method: "POST", body }
        : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body ?? {}) };
    const r = await fetch(url, { ...init, cache: "no-store" });
    const j = (await r.json().catch(() => ({ ok: false, description: `HTTP ${r.status}` }))) as TgResponse<T>;
    if (j.ok) return j.result as T;
    if (j.error_code === 429 && attempt < 3) {
      await sleep(((j.parameters?.retry_after ?? 2) + 0.5) * 1000);
      continue;
    }
    throw new Error(`Telegram ${method}: ${j.description || r.status}`);
  }
}

/* ------------------------------------------------------------------ bot info & webhook */
export async function botInfo(): Promise<{ username: string; first_name: string } | null> {
  if (!telegramEnabled()) return null;
  const key = "tg:me:" + createHash("sha256").update(config.telegramToken).digest("hex").slice(0, 8);
  const cached = await db.getJSON<{ username: string; first_name: string }>(key);
  if (cached) return cached;
  const me = await tg<{ username: string; first_name: string }>("getMe");
  await db.setJSON(key, { username: me.username, first_name: me.first_name }, 86400);
  return me;
}

export async function deepLink(code: string): Promise<string | undefined> {
  const me = await botInfo().catch(() => null);
  return me ? `https://t.me/${me.username}?start=${code}` : undefined;
}

export const setWebhook = (url: string) =>
  tg<boolean>("setWebhook", { url, secret_token: webhookSecret(), allowed_updates: ["message"], drop_pending_updates: true });
export const deleteWebhook = () => tg<boolean>("deleteWebhook", { drop_pending_updates: false });
export const webhookInfo = () => tg<{ url: string; pending_update_count: number; last_error_message?: string; last_error_date?: number }>("getWebhookInfo");

/* ------------------------------------------------------------------ incoming updates */
interface TgUpdate {
  update_id: number;
  message?: { chat: { id: number; type: string; first_name?: string; last_name?: string; username?: string; title?: string }; text?: string };
}

export const esc = (s: unknown) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export async function sendMessage(chatId: number, html: string, extra: Record<string, unknown> = {}) {
  for (const part of splitText(html, 4000)) {
    await tg("sendMessage", { chat_id: chatId, text: part, parse_mode: "HTML", link_preview_options: { is_disabled: true }, ...extra });
  }
}

export async function handleUpdate(u: TgUpdate, site: string): Promise<void> {
  const m = u.message;
  if (!m?.text || m.chat.type !== "private") return;
  const chatId = m.chat.id;
  const name = [m.chat.first_name, m.chat.last_name].filter(Boolean).join(" ") || m.chat.username || String(chatId);
  const [cmd, payload] = m.text.trim().split(/\s+/, 2);

  if (cmd === "/start" && payload) {
    const r = await linkTelegram(payload, chatId, name);
    if (!r) {
      await sendMessage(chatId, "Bu havola eskirgan yoki noto‘g‘ri. Saytdagi <b>Telegram’ga ulash</b> tugmasini qaytadan bosing.");
    } else if (r.kind === "admin") {
      await sendMessage(chatId, "✅ Admin sifatida ulandingiz. Endi barcha foydalanuvchilar natijalarining nusxasi shu yerga keladi.");
    } else {
      await sendMessage(
        chatId,
        `✅ ${esc(r.user.name)}, Telegram ulandi.\nEndi har bir testdan keyin javoblaringiz audio yozuvlari savollari bilan shu yerga yuboriladi.\n\nSayt: ${esc(site)}`,
      );
    }
    return;
  }
  if (cmd === "/stop") {
    const any = await unlinkTelegramChat(chatId);
    await sendMessage(chatId, any ? "Telegram uzildi. Natijalar endi bu yerga yuborilmaydi." : "Bu chat hech qaysi foydalanuvchiga ulanmagan.");
    return;
  }
  await sendMessage(
    chatId,
    "Salom! Bu bot Multilevel Speaking test natijalarini yuboradi.\n\nUlash uchun saytga shaxsiy havolangiz orqali kiring va <b>Telegram’ga ulash</b> tugmasini bosing.\n/stop — natijalarni olishni to‘xtatish.",
  );
}

/** Local development: fetch updates by polling instead of a webhook. */
export async function pollUpdates(site: string): Promise<number> {
  const offKey = "tg:offset";
  const offset = Number(await db.get(offKey)) || 0;
  const ups = await tg<TgUpdate[]>("getUpdates", { offset, timeout: 0, allowed_updates: ["message"] });
  for (const u of ups) {
    await handleUpdate(u, site).catch((e) => console.error("tg update", e));
    await db.set(offKey, String(u.update_id + 1));
  }
  return ups.length;
}

/* ------------------------------------------------------------------ result delivery */
export function splitText(s: string, max: number): string[] {
  if (s.length <= max) return [s];
  const out: string[] = [];
  let rest = s;
  while (rest.length > max) {
    let cut = rest.lastIndexOf("\n", max);
    if (cut < max * 0.5) cut = rest.lastIndexOf(" ", max);
    if (cut < max * 0.5) cut = max;
    out.push(rest.slice(0, cut));
    rest = rest.slice(cut).replace(/^\s+/, "");
  }
  if (rest) out.push(rest);
  return closeTags(out);
}

/** Keep simple HTML tags balanced across split parts (b, i only — the ones we use across lines). */
function closeTags(parts: string[]): string[] {
  let carry: string[] = [];
  return parts.map((p) => {
    let s = carry.map((t) => `<${t}>`).join("") + p;
    const open: string[] = [];
    for (const m of s.matchAll(/<(\/)?(b|i)>/g)) {
      if (m[1]) open.splice(open.lastIndexOf(m[2]), 1);
      else open.push(m[2]);
    }
    carry = [...open];
    s += open.reverse().map((t) => `</${t}>`).join("");
    return s;
  });
}

function truncate(s: string, max: number): string {
  if (s.length <= max) return s;
  return closeTags([s.slice(0, max - 1).replace(/<[^>]*$/, "") + "…"])[0];
}

export function itemCaption(item: ExamItem, a?: AnswerAssessment): string {
  const head = `<b>${esc(PART_NAMES[item.part])} · ${item.n}-savol</b>${a ? `  —  ${a.points} / ${a.max} ball` : ""}`;
  const lines: string[] = [head];
  if (item.pictures?.length) {
    lines.push(item.pictures.length === 2 ? `Rasmlar: A — ${esc(item.pictures[0])}; B — ${esc(item.pictures[1])}` : `Rasm: ${esc(item.pictures[0])}`);
  }
  if (item.part === "p2" && item.questions?.length) {
    item.questions.forEach((q, i) => lines.push(`${i + 1}. ${esc(q)}`));
  } else if (item.part === "p3") {
    lines.push(`<i>${esc(item.question)}</i>`);
    if (item.for?.length) lines.push(`FOR: ${esc(item.for.join("; "))}`);
    if (item.against?.length) lines.push(`AGAINST: ${esc(item.against.join("; "))}`);
  } else {
    lines.push(esc(item.question));
  }
  lines.push(`⏱ Tayyorlanish ${item.prep} s · Javob ${item.speak} s`);
  return truncate(lines.join("\n"), 1024);
}

export function assessmentText(item: ExamItem, a: AnswerAssessment): string {
  const L: string[] = [`<b>${esc(PART_NAMES[item.part])} · ${item.n}-savol — tahlil</b>  ${a.points} / ${a.max}${a.level ? ` · ${esc(a.level)}` : ""}`];
  const sc = Object.entries(a.scores)
    .filter(([, v]) => v !== undefined)
    .map(([k, v]) => `${CRITERIA[k as CriterionKey]?.name ?? k} ${v}/5`);
  if (sc.length) L.push(sc.join(" · "));
  if (a.transcript) L.push("", `<b>Javobingiz matni:</b>\n<i>${esc(a.transcript)}</i>`);
  if (a.comment) L.push("", esc(a.comment));
  if (a.strengths?.length) L.push("", "<b>Yaxshi chiqdi:</b>", ...a.strengths.map((s) => `• ${esc(s)}`));
  if (a.improvements?.length) L.push("", "<b>Yaxshilash mumkin:</b>", ...a.improvements.map((s) => `• ${esc(s)}`));
  if (a.errors?.length) L.push("", "<b>Xatolar:</b>", ...a.errors.map((e) => `✗ ${esc(e.wrong)} → ✓ ${esc(e.correct)}${e.why ? ` (${esc(e.why)})` : ""}`));
  if (a.betterAnswer) L.push("", "<b>Namunaviy kuchliroq javob:</b>", `<i>${esc(a.betterAnswer)}</i>`);
  if (a.vocabulary?.length) L.push("", `<b>Foydali iboralar:</b> ${esc(a.vocabulary.join(", "))}`);
  return L.join("\n");
}

function headerText(exam: Exam, site: string, forAdmin: boolean): string {
  const d = new Date(exam.submittedAt || exam.createdAt);
  const when = new Intl.DateTimeFormat("uz-UZ", { timeZone: config.timeZone, dateStyle: "short", timeStyle: "short" }).format(d);
  const A = exam.assessment;
  const L = [
    "<b>Multilevel Speaking — test natijasi</b>",
    forAdmin ? `Foydalanuvchi: ${esc(exam.userName)}` : "",
    `Nomzod: ${esc(exam.candidate || exam.userName)}`,
    `Sana: ${esc(when)} · ${esc(MODE_NAMES[exam.mode])}`,
    `Javoblar: ${exam.items.filter((i) => i.audioUrl).length} ta`,
  ].filter(Boolean);
  if (A) {
    L.push("", `<b>Umumiy ball: ${A.total} / ${A.max}</b>  ·  Daraja: <b>${esc(A.level)}</b>`);
    if (A.max !== 75) L.push(`75 ballik shkalada ≈ ${A.scaled75}`);
    if (A.isMock) L.push("⚠️ Sinov rejimi: ballar haqiqiy emas.");
  } else {
    L.push("", "Quyida har bir javobingizning audio yozuvi savoli bilan birga.");
    if (exam.ai.status === "error") L.push("AI baholashda xato bo‘ldi; tahlil keyinroq yuboriladi.");
    else if (exam.ai.status === "off") L.push("AI baholash hali ulanmagan.");
  }
  L.push("", `Saytda ko‘rish: ${esc(site)}/r/${exam.id}`);
  return L.join("\n");
}

function summaryText(exam: Exam): string | null {
  const s = exam.assessment?.summary;
  if (!s) return null;
  const L = ["<b>Umumiy xulosa</b>", esc(s.text)];
  if (s.strengths?.length) L.push("", "<b>Kuchli tomonlar:</b>", ...s.strengths.map((x) => `• ${esc(x)}`));
  if (s.weaknesses?.length) L.push("", "<b>Ustida ishlash kerak:</b>", ...s.weaknesses.map((x) => `• ${esc(x)}`));
  if (s.plan?.length) L.push("", "<b>Keyingi 2 hafta uchun reja:</b>", ...s.plan.map((x, i) => `${i + 1}. ${esc(x)}`));
  return L.join("\n");
}

async function sendAnswerAudio(chatId: number, exam: Exam, item: ExamItem, caption: string) {
  const f = await readFileByUrl(item.audioUrl!);
  const type = (item.audioType || f.contentType).split(";")[0];
  const isMp3 = type === "audio/mpeg";
  const isM4a = type === "audio/mp4" || type === "audio/x-m4a";
  const ext = isMp3 ? "mp3" : isM4a ? "m4a" : type.includes("ogg") ? "ogg" : type.includes("wav") ? "wav" : "webm";
  const name = `${String(item.idx + 1).padStart(2, "0")}_${PART_NAMES[item.part].replace(/[ .]/g, "")}_${item.n}.${ext}`;
  const fd = new FormData();
  fd.set("chat_id", String(chatId));
  fd.set("caption", caption);
  fd.set("parse_mode", "HTML");
  const blob = new Blob([f.bytes as BlobPart], { type });
  if (isMp3 || isM4a) {
    fd.set("audio", blob, name);
    fd.set("title", `${PART_NAMES[item.part]} · ${item.n}-savol`);
    fd.set("performer", exam.candidate || exam.userName);
    if (item.durationSec) fd.set("duration", String(Math.round(item.durationSec)));
    await tg("sendAudio", fd);
  } else {
    fd.set("document", blob, name);
    await tg("sendDocument", fd);
  }
}

/** Sends one exam to one chat. */
export async function deliverToChat(chatId: number, exam: Exam, site: string, forAdmin = false): Promise<void> {
  await sendMessage(chatId, headerText(exam, site, forAdmin));
  const A = exam.assessment;
  for (const item of exam.items) {
    if (!item.audioUrl) continue;
    const a = A?.answers.find((x) => x.idx === item.idx);
    await sendAnswerAudio(chatId, exam, item, itemCaption(item, a));
    await sleep(250);
    if (a && (a.comment || a.transcript)) {
      await sendMessage(chatId, assessmentText(item, a));
      await sleep(250);
    }
  }
  const s = summaryText(exam);
  if (s) await sendMessage(chatId, s);
}

export interface DeliveryResult {
  user: "done" | "error" | "not_linked" | "off";
  admin: "done" | "error" | "off";
  error?: string;
}

export async function deliverExam(exam: Exam, userChatId: number | null | undefined, site: string): Promise<DeliveryResult> {
  if (!telegramEnabled()) return { user: "off", admin: "off" };
  const res: DeliveryResult = { user: userChatId ? "done" : "not_linked", admin: "off" };
  if (userChatId) {
    try {
      await deliverToChat(userChatId, exam, site);
    } catch (e) {
      res.user = "error";
      res.error = e instanceof Error ? e.message : String(e);
    }
  }
  const admin = await getAdminTelegram();
  if (admin?.chatId && admin.chatId !== userChatId) {
    try {
      await deliverToChat(admin.chatId, exam, site, true);
      res.admin = "done";
    } catch (e) {
      res.admin = "error";
      res.error ??= e instanceof Error ? e.message : String(e);
    }
  }
  return res;
}
