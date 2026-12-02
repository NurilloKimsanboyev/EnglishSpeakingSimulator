// Builds one exam variant from the bank. Questions already used on this device are skipped until the bank runs out.
import type { Bank, Mode, Part, Picture } from "../types";
import { store } from "./api";

export interface Times {
  p11_prep: number;
  p11_speak: number;
  p12_prep: number;
  p12_first: number;
  p12_speak: number;
  p2_prep: number;
  p2_speak: number;
  p3_prep: number;
  p3_speak: number;
}
export const DEFAULT_TIMES: Times = { p11_prep: 5, p11_speak: 30, p12_prep: 10, p12_first: 45, p12_speak: 30, p2_prep: 60, p2_speak: 120, p3_prep: 60, p3_speak: 120 };

export type StepView =
  | { kind: "question"; text: string; pictures?: [Picture, Picture] }
  | { kind: "part2"; picture: Picture; questions: string[] }
  | { kind: "part3"; topic: string; for: string[]; against: string[] };

export interface Step {
  part: Part;
  n: number;
  intro: boolean;
  say: string;
  prep: number;
  speak: number;
  view: StepView;
  meta: { question: string; questions?: string[]; pictures?: string[]; for?: string[]; against?: string[] };
}

export const INSTRUCTIONS: Record<Part, string> = {
  p11: "Part 1.1. In this part, I am going to ask you three short questions about yourself and your interests. You will have thirty seconds to reply to each question. Begin speaking when you hear this sound.",
  p12: "Part 1.2. In this part, you are going to look at two pictures and answer three questions. You will have forty-five seconds to answer the first question and thirty seconds for each of the other two.",
  p2: "Part 2. In this part, I am going to show you a picture and ask you three questions. You will have one minute to think about your answers before you start speaking. You will have two minutes to answer all three questions.",
  p3: "Part 3. In this part, you are going to speak on a topic for two minutes. You need to talk about both sides of the topic, giving your own opinion. You will have one minute to prepare.",
};

function pick(key: string, len: number, n: number): number[] {
  const used = store.get<Record<string, number[]>>("mls_used", {});
  let pool = used[key] ?? [];
  let avail = [...Array(len).keys()].filter((i) => !pool.includes(i));
  if (avail.length < n) {
    pool = [];
    avail = [...Array(len).keys()];
  }
  const out: number[] = [];
  while (out.length < n) out.push(avail.splice(Math.floor(Math.random() * avail.length), 1)[0]);
  used[key] = [...pool, ...out];
  store.set("mls_used", used);
  return out;
}

export function buildSteps(bank: Bank, mode: Mode, T: Times): Step[] {
  const S: Step[] = [];
  const want = (p: Part) => mode === "full" || mode === p;
  if (want("p11")) {
    pick("p11", bank.p11.length, 3).forEach((qi, i) => {
      const q = bank.p11[qi];
      S.push({ part: "p11", n: i + 1, intro: i === 0, say: q, prep: T.p11_prep, speak: T.p11_speak, view: { kind: "question", text: q }, meta: { question: q } });
    });
  }
  if (want("p12")) {
    const s = bank.p12[pick("p12", bank.p12.length, 1)[0]];
    s.questions.forEach((q, i) =>
      S.push({
        part: "p12", n: i + 1, intro: i === 0, say: q, prep: T.p12_prep, speak: i === 0 ? T.p12_first : T.p12_speak,
        view: { kind: "question", text: q, pictures: [s.a, s.b] },
        meta: { question: q, pictures: [s.a.caption, s.b.caption] },
      }),
    );
  }
  if (want("p2")) {
    const s = bank.p2[pick("p2", bank.p2.length, 1)[0]];
    S.push({
      part: "p2", n: 1, intro: true, say: s.questions.join(" "), prep: T.p2_prep, speak: T.p2_speak,
      view: { kind: "part2", picture: s, questions: s.questions },
      meta: { question: s.questions.join(" "), questions: s.questions, pictures: [s.caption] },
    });
  }
  if (want("p3")) {
    const s = bank.p3[pick("p3", bank.p3.length, 1)[0]];
    S.push({
      part: "p3", n: 1, intro: true, say: s.topic, prep: T.p3_prep, speak: T.p3_speak,
      view: { kind: "part3", topic: s.topic, for: s.for, against: s.against },
      meta: { question: s.topic, for: s.for, against: s.against },
    });
  }
  return S;
}
