// Converts a browser recording (webm/opus, mp4…) to MP3 so Telegram shows it as a playable audio track.
// If conversion is not possible, the original recording is kept.
const RATE = 22050;
const KBPS = 64;

export async function toMp3(input: Blob, ctx: AudioContext): Promise<Blob | null> {
  try {
    const decoded = await ctx.decodeAudioData(await input.arrayBuffer());
    const len = Math.max(1, Math.ceil(decoded.duration * RATE));
    const off = new OfflineAudioContext(1, len, RATE);
    const src = off.createBufferSource();
    src.buffer = decoded;
    src.connect(off.destination);
    src.start();
    const mono = (await off.startRendering()).getChannelData(0);
    const pcm = new Int16Array(mono.length);
    for (let i = 0; i < mono.length; i++) {
      const v = Math.max(-1, Math.min(1, mono[i]));
      pcm[i] = v < 0 ? v * 0x8000 : v * 0x7fff;
    }
    const { Mp3Encoder } = await import("@breezystack/lamejs");
    const enc = new Mp3Encoder(1, RATE, KBPS);
    const parts: BlobPart[] = [];
    const BLOCK = 1152 * 8;
    for (let i = 0; i < pcm.length; i += BLOCK) {
      const out = enc.encodeBuffer(pcm.subarray(i, i + BLOCK));
      if (out.length) parts.push(new Uint8Array(out));
      if (i % (BLOCK * 40) === 0) await new Promise((r) => setTimeout(r)); // keep the page responsive
    }
    const end = enc.flush();
    if (end.length) parts.push(new Uint8Array(end));
    return new Blob(parts, { type: "audio/mpeg" });
  } catch (e) {
    console.warn("MP3 conversion failed, keeping original recording", e);
    return null;
  }
}
