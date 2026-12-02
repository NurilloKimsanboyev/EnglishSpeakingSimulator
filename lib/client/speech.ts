// Reads instructions and questions aloud, like the examiner in the real test.
let voice: SpeechSynthesisVoice | null = null;

function pickVoice() {
  const vs = speechSynthesis.getVoices();
  voice =
    vs.find((v) => /en-GB/i.test(v.lang) && /google|natural|online|daniel|serena/i.test(v.name)) ||
    vs.find((v) => /en-GB/i.test(v.lang)) ||
    vs.find((v) => /^en/i.test(v.lang)) ||
    null;
}

export function initSpeech() {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
  pickVoice();
  speechSynthesis.onvoiceschanged = pickVoice;
}

/** Resolves when speaking ends (or after a safety timeout). `onAbort` registers a cancel hook. */
export function say(text: string, enabled: boolean, onAbort: (fn: () => void) => void): Promise<void> {
  if (!enabled || !("speechSynthesis" in window)) return new Promise((r) => setTimeout(r, 1200));
  return new Promise((resolve, reject) => {
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    if (voice) u.voice = voice;
    u.lang = voice?.lang || "en-GB";
    u.rate = 0.95;
    let done = false;
    const fin = () => {
      if (done) return;
      done = true;
      clearTimeout(to);
      resolve();
    };
    const to = setTimeout(fin, 2500 + text.length * 85);
    u.onend = fin;
    u.onerror = fin;
    speechSynthesis.speak(u);
    onAbort(() => {
      done = true;
      clearTimeout(to);
      speechSynthesis.cancel();
      reject(new Error("abort"));
    });
  });
}
