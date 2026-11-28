// Membuat balasan terasa seperti diketik manusia: dipecah 1-3 bubble dengan jeda baca & mengetik.

export interface HumanizerOptions {
  maxBubbles?: number;
  charsPerSecond?: number;
  maxTypingMs?: number;
  minTypingMs?: number;
  /** Angka acak 0-1; bisa diganti di tes supaya hasilnya pasti. */
  random?: () => number;
}

export interface Bubble {
  text: string;
  /** Jeda "mengetik" sebelum bubble dikirim. */
  typingMs: number;
}

const LONG_PARAGRAPH = 160;

/** Pecah per paragraf; paragraf tunggal yang panjang dipecah di akhir kalimat. Maksimal `max` bubble. */
export function splitBubbles(text: string, max = 3): string[] {
  let parts = text
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length === 1 && (parts[0]?.length ?? 0) > LONG_PARAGRAPH) {
    const sentences = parts[0]?.match(/[^.!?]+[.!?]+(\s|$)|[^.!?]+$/g)?.map((s) => s.trim()) ?? [];
    if (sentences.length > 1) {
      const half = Math.ceil(sentences.length / 2);
      parts = [sentences.slice(0, half).join(' '), sentences.slice(half).join(' ')];
    }
  }
  if (parts.length > max) parts = [...parts.slice(0, max - 1), parts.slice(max - 1).join('\n\n')];
  return parts;
}

export function humanize(text: string, opts: HumanizerOptions = {}): { readMs: number; bubbles: Bubble[] } {
  const cps = opts.charsPerSecond ?? 40;
  const maxTyping = opts.maxTypingMs ?? 8_000;
  const minTyping = opts.minTypingMs ?? 1_000;
  const random = opts.random ?? Math.random;
  return {
    // Jeda "membaca" pesan pelanggan sebelum mulai mengetik: 1-3 detik.
    readMs: Math.round(1_000 + random() * 2_000),
    bubbles: splitBubbles(text, opts.maxBubbles ?? 3).map((t) => ({
      text: t,
      typingMs: Math.round(Math.min(maxTyping, Math.max(minTyping, (t.length / cps) * 1_000))),
    })),
  };
}
