// RESERVED: Gemini examiner — not connected yet.
//
// Plan for connecting (one request per exam, so the free quota lasts):
//   - env: GEMINI_API_KEY, GEMINI_MODEL (e.g. a Flash model), FEEDBACK_LANG=uz
//   - send SYSTEM_PROMPT + describeTask(item) for every answer, each followed by its audio
//     (inline base64 MP3 while the whole request stays under ~20 MB)
//   - ask for JSON matching RESPONSE_SCHEMA (structured output), parse it and return AiRawResult
//   - on HTTP 429 (quota) throw an Error with a clear message; the exam keeps its recordings
//     and can be re-scored later from the admin panel.
import "server-only";
import type { AiProvider } from "../index";

export const geminiProvider: AiProvider = {
  name: "gemini",
  notReady: () => (process.env.GEMINI_API_KEY ? "Gemini provayderi hali ulanmagan (kod tayyorlanmagan)" : "GEMINI_API_KEY ko‘rsatilmagan"),
  async assess() {
    throw new Error("Gemini baholash hali ulanmagan");
  },
};
