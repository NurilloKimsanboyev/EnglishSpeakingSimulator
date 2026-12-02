// TEST provider: produces made-up scores so the result page and Telegram messages can be checked
// before a real AI is connected. Never use it for real candidates (AI_PROVIDER=mock).
import "server-only";
import type { AiProvider } from "../index";

export const mockProvider: AiProvider = {
  name: "mock",
  notReady: () => null,
  async assess(exam) {
    const r = (a: number, b: number) => Math.round((a + Math.random() * (b - a)) * 2) / 2;
    return {
      model: "mock",
      answers: exam.items
        .filter((i) => i.audioUrl)
        .map((i) => ({
          idx: i.idx,
          transcript: "(sinov rejimi: bu yerda javobning matni bo‘ladi)",
          scores: { task: r(2, 4.5), fluency: r(2, 4.5), lexis: r(2, 4.5), grammar: r(2, 4.5), pronunciation: r(2, 4.5) },
          level: "B2",
          comment: "Sinov rejimi: bu baho haqiqiy emas. AI ulanganda shu joyda javob tahlili chiqadi.",
          strengths: ["Savolga to‘g‘ridan-to‘g‘ri javob berildi"],
          improvements: ["Fikrni misol bilan kengaytiring"],
          errors: [{ wrong: "there is many people", correct: "there are many people", why: "Ko‘plikdagi ot bilan 'are' ishlatiladi" }],
          betterAnswer: "This is where a stronger model answer will appear once a real AI examiner is connected.",
          vocabulary: ["to a large extent", "on the other hand"],
        })),
      summary: {
        text: "Sinov rejimi: umumiy xulosa AI ulangandan keyin shu yerda chiqadi.",
        strengths: ["—"],
        weaknesses: ["—"],
        plan: ["—"],
      },
    };
  },
};
