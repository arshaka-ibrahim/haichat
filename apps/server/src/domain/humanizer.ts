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

// Potongan tanpa huruf atau angka (emoji saja, tanda baca) tidak dikirim sebagai bubble sendiri.
const hasWords = (t: string) => /[\p{L}\p{N}]/u.test(t);

function mergeWordless(parts: string[], joiner: string): string[] {
  const out: string[] = [];
  for (const part of parts) {
    const prev = out.length - 1;
    if (prev >= 0 && !hasWords(part)) out[prev] = `${out[prev]}${joiner}${part}`;
    else if (prev >= 0 && !hasWords(out[prev] ?? '')) out[prev] = `${out[prev]}${joiner}${part}`;
    else out.push(part);
  }
  return out;
}

/**
 * Pecah kalimat tanpa membuang teks. Akhir kalimat = . ! ? (boleh berulang) yang diikuti spasi.
 * Titik di dalam angka ("Rp140.000", "1.5") tidak diikuti spasi, jadi bukan akhir kalimat.
 */
export function splitSentences(text: string): string[] {
  const out: string[] = [];
  let from = 0;
  for (const m of text.matchAll(/[.!?]+(?=\s)/g)) {
    const to = m.index + m[0].length;
    out.push(text.slice(from, to).trim());
    from = to;
  }
  out.push(text.slice(from).trim());
  return mergeWordless(out.filter(Boolean), ' ');
}

/** Pecah per paragraf; paragraf tunggal yang panjang dipecah di akhir kalimat. Maksimal `max` bubble. */
export function splitBubbles(text: string, max = 3): string[] {
  let parts = mergeWordless(
    text
      .split(/\n\s*\n/)
      .map((p) => p.trim())
      .filter(Boolean),
    '\n\n',
  );
  if (parts.length === 1 && (parts[0]?.length ?? 0) > LONG_PARAGRAPH) {
    const sentences = splitSentences(parts[0] ?? '');
    if (sentences.length > 1) {
      // Bagi dua sekitar tengah panjang teks, bukan tengah jumlah kalimat.
      const total = sentences.reduce((n, x) => n + x.length, 0);
      let acc = 0;
      let cut = 1;
      for (let i = 0; i < sentences.length - 1; i++) {
        acc += sentences[i]?.length ?? 0;
        cut = i + 1;
        if (acc >= total / 2) break;
      }
      parts = [sentences.slice(0, cut).join(' '), sentences.slice(cut).join(' ')];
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
