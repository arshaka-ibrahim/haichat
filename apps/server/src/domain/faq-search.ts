// Pencarian FAQ sederhana berbasis kata: cukup untuk puluhan FAQ satu toko, tanpa layanan embedding tambahan.

const STOPWORDS = new Set([
  'apa',
  'apakah',
  'yang',
  'bisa',
  'ada',
  'kak',
  'kakak',
  'min',
  'admin',
  'dong',
  'deh',
  'sih',
  'nih',
  'berapa',
  'gimana',
  'bagaimana',
  'untuk',
  'buat',
  'dengan',
  'sama',
  'dan',
  'atau',
  'tidak',
  'nggak',
  'gak',
  'saya',
  'aku',
  'mau',
  'kalau',
  'kalo',
  'ini',
  'itu',
  'juga',
  'boleh',
  'tanya',
  'mohon',
  'info',
  'halo',
  'hai',
]);

export function tokens(text: string): string[] {
  return [
    ...new Set(
      text
        .toLowerCase()
        .split(/[^a-z0-9]+/)
        .filter((w) => w.length >= 3 && !STOPWORDS.has(w)),
    ),
  ];
}

export interface FaqLike {
  id: number;
  question: string;
  answer: string;
}

/** FAQ paling relevan (maksimal `limit`). Kata yang cocok di pertanyaan FAQ bernilai lebih dari di jawaban. */
export function searchFaqs<T extends FaqLike>(faqs: T[], query: string, limit = 3): T[] {
  const q = tokens(query);
  if (!q.length) return [];
  return faqs
    .map((f) => {
      const qWords = new Set(tokens(f.question));
      const aWords = new Set(tokens(f.answer));
      // Juga cocok bila 4 huruf awalnya sama, supaya "ongkos" menemukan "ongkir" dan "bayar" menemukan "bayarnya".
      const hit = (set: Set<string>, w: string) =>
        set.has(w) || (w.length >= 4 && [...set].some((x) => x.length >= 4 && x.slice(0, 4) === w.slice(0, 4)));
      const score = q.reduce((s, w) => s + (hit(qWords, w) ? 2 : hit(aWords, w) ? 1 : 0), 0);
      return { f, score };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((x) => x.f);
}
