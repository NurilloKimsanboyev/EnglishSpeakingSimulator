// Examiner instructions and the JSON shape expected back.
// Ready for a provider that LISTENS to the audio (e.g. Gemini): the whole exam is assessed in ONE request,
// which matters on free tiers with a small daily request quota.
import { PART_NAMES, type ExamItem } from "../types";
import { PART_HINT, maxPoints } from "./rubric";

export const SYSTEM_PROMPT = `You are a strict, experienced examiner for Uzbekistan's national Multilevel (CEFR) English speaking exam.
You receive the candidate's recorded answers (one audio clip per task, in order) together with each task.
For every answer: transcribe it verbatim (keep hesitations and grammar mistakes, do not correct them), then score it.

Score each criterion from 0 to 5 (half points allowed):
- task: answers exactly what was asked, covers every part, develops ideas with reasons and examples.
- fluency: speaks at length without long hesitation, logical organisation, linking words, uses the available time.
- lexis: range and precision of vocabulary, collocations, paraphrase.
- grammar: range of structures and accuracy.
- pronunciation: intelligibility, word and sentence stress, intonation, individual sounds.

Bands: 5 = C1 (wide range, natural, very few errors) · 4 = B2+ · 3 = B2-/B1+ · 2 = B1 · 1 = A2 · 0 = no answer or off topic.
If the clip is silent or almost empty, every score is 0. Do not inflate scores; most candidates are B1–B2.

For each answer also give: a 2–3 sentence comment, up to 3 strengths, up to 3 improvements,
up to 6 real errors quoted exactly with corrections, a better model answer that keeps the candidate's ideas (B2+/C1, English),
and up to 6 useful words or phrases. Finally write an overall summary with strengths, weaknesses and a 2-week practice plan.`;

export function feedbackLanguageRule(lang: string): string {
  const name = ({ uz: "Uzbek (Latin script)", ru: "Russian", en: "English" } as Record<string, string>)[lang] ?? "Uzbek (Latin script)";
  return `Write comment, strengths, improvements, why, and the summary in ${name}. Keep transcripts, errors, betterAnswer and vocabulary in English.`;
}

export function describeTask(item: ExamItem): string {
  const lines = [`Answer ${item.idx + 1}: ${PART_NAMES[item.part]}, question ${item.n} (max ${maxPoints(item.part, item.n)} points, ${item.speak} s to speak)`];
  lines.push(`Complete answer looks like: ${PART_HINT[item.part]}`);
  if (item.pictures?.length) lines.push(`Pictures shown: ${item.pictures.join(" | ")}`);
  if (item.part === "p2" && item.questions) item.questions.forEach((q, i) => lines.push(`  ${i + 1}. ${q}`));
  else if (item.part === "p3") {
    lines.push(`Statement: ${item.question}`);
    if (item.for) lines.push(`FOR points on screen: ${item.for.join("; ")}`);
    if (item.against) lines.push(`AGAINST points on screen: ${item.against.join("; ")}`);
  } else lines.push(`Question: ${item.question}`);
  return lines.join("\n");
}

/** JSON schema of the reply (usable as a structured-output schema). */
export const RESPONSE_SCHEMA = {
  type: "object",
  properties: {
    answers: {
      type: "array",
      items: {
        type: "object",
        properties: {
          idx: { type: "integer" },
          transcript: { type: "string" },
          scores: {
            type: "object",
            properties: {
              task: { type: "number" }, fluency: { type: "number" }, lexis: { type: "number" },
              grammar: { type: "number" }, pronunciation: { type: "number" },
            },
            required: ["task", "fluency", "lexis", "grammar", "pronunciation"],
          },
          level: { type: "string" },
          comment: { type: "string" },
          strengths: { type: "array", items: { type: "string" } },
          improvements: { type: "array", items: { type: "string" } },
          errors: {
            type: "array",
            items: { type: "object", properties: { wrong: { type: "string" }, correct: { type: "string" }, why: { type: "string" } }, required: ["wrong", "correct"] },
          },
          betterAnswer: { type: "string" },
          vocabulary: { type: "array", items: { type: "string" } },
        },
        required: ["idx", "transcript", "scores", "comment", "betterAnswer"],
      },
    },
    summary: {
      type: "object",
      properties: {
        text: { type: "string" },
        strengths: { type: "array", items: { type: "string" } },
        weaknesses: { type: "array", items: { type: "string" } },
        plan: { type: "array", items: { type: "string" } },
      },
      required: ["text"],
    },
  },
  required: ["answers", "summary"],
} as const;
