import { z } from 'zod';

export const toneSchema = z.enum(['santai', 'netral', 'formal']);
export const emojiSchema = z.enum(['tidak', 'sedikit', 'sering']);
export const replyLengthSchema = z.enum(['singkat', 'sedang', 'lengkap']);

export const toneLabels: Record<z.infer<typeof toneSchema>, string> = {
  santai: 'Santai & akrab',
  netral: 'Ramah & sopan',
  formal: 'Formal',
};
export const emojiLabels: Record<z.infer<typeof emojiSchema>, string> = {
  tidak: 'Tanpa emoji',
  sedikit: 'Sesekali',
  sering: 'Sering',
};
export const replyLengthLabels: Record<z.infer<typeof replyLengthSchema>, string> = {
  singkat: 'Singkat (1-2 kalimat)',
  sedang: 'Sedang',
  lengkap: 'Lengkap',
};

const text = (max: number) => z.string().trim().max(max, `Maksimal ${max} karakter`);

export const MAX_PERSONA_EXAMPLES = 5;

export const personaSchema = z.object({
  aiName: text(40).min(1, 'Nama AI wajib diisi'),
  role: text(80).min(1, 'Peran wajib diisi'),
  businessDescription: text(1000),
  greetingWord: text(20),
  tone: toneSchema,
  emoji: emojiSchema,
  replyLength: replyLengthSchema,
  tasks: text(1500),
  allowed: text(1500),
  forbidden: text(1500),
  handoffWhen: text(1500),
  messages: z.object({
    greeting: text(500),
    handedOff: text(500),
    /** Dipakai saat diteruskan karena komplain atau refund. Persona lama belum punya kolom ini. */
    complaint: text(500).default(''),
    outsideHours: text(500),
  }),
  examples: z
    .array(z.object({ customer: text(500).min(1), ai: text(800).min(1) }))
    .max(MAX_PERSONA_EXAMPLES, `Maksimal ${MAX_PERSONA_EXAMPLES} contoh`),
});
export type Persona = z.infer<typeof personaSchema>;

export const personaVersionSchema = z.object({
  id: z.number().int(),
  persona: personaSchema,
  createdAt: z.string(),
  createdBy: z.string().nullable(),
});
export type PersonaVersion = z.infer<typeof personaVersionSchema>;

export const personaStateSchema = z.object({
  current: personaVersionSchema.nullable(),
  history: z.array(personaVersionSchema.omit({ persona: true }).extend({ aiName: z.string() })),
});
export type PersonaState = z.infer<typeof personaStateSchema>;

export const personaTemplateIds = ['umum', 'fashion', 'makanan', 'jasa'] as const;
export type PersonaTemplateId = (typeof personaTemplateIds)[number];

const baseTemplate: Persona = {
  aiName: 'Sari',
  role: 'customer service',
  businessDescription: '',
  greetingWord: 'Kak',
  tone: 'netral',
  emoji: 'sedikit',
  replyLength: 'singkat',
  tasks:
    '- Menjawab pertanyaan produk, harga, dan stok\n- Membantu pelanggan memilih produk yang cocok\n- Mengarahkan pelanggan untuk memesan',
  allowed:
    '- Merekomendasikan produk lain bila yang dicari habis\n- Menanyakan kebutuhan pelanggan (ukuran, warna, jumlah)',
  forbidden: '- Membahas topik di luar toko\n- Membandingkan dengan toko lain',
  handoffWhen:
    '- Pelanggan komplain atau marah\n- Pelanggan minta refund atau tukar barang\n- Pelanggan ingin bicara dengan orang\n- Pesanan dalam jumlah besar (grosir)',
  messages: {
    greeting: 'Halo Kak, selamat datang! Ada yang bisa dibantu?',
    handedOff: 'Baik Kak, pertanyaannya saya teruskan ke admin ya. Mohon ditunggu sebentar.',
    complaint:
      'Mohon maaf atas ketidaknyamanannya, Kak. Keluhan Kakak sudah saya teruskan ke admin dan akan segera ditindaklanjuti.',
    outsideHours:
      'Terima kasih sudah menghubungi kami. Saat ini di luar jam kerja, pesan Kakak akan dibalas besok pagi ya.',
  },
  examples: [],
};

/** Template awal per jenis usaha. Semua bisa diubah; isinya hanya titik awal. */
export const personaTemplates: Record<PersonaTemplateId, { label: string; persona: Persona }> = {
  umum: { label: 'Toko umum', persona: baseTemplate },
  fashion: {
    label: 'Fashion & pakaian',
    persona: {
      ...baseTemplate,
      tone: 'santai',
      allowed: `${baseTemplate.allowed}\n- Menanyakan tinggi/berat badan atau usia anak untuk saran ukuran`,
      examples: [
        {
          customer: 'Kak kaos ukuran L masih ada?',
          ai: 'Masih ada Kak 😊 Kaos ukuran L harganya Rp45.000. Mau warna apa Kak?',
        },
      ],
    },
  },
  makanan: {
    label: 'Makanan & minuman',
    persona: {
      ...baseTemplate,
      tone: 'santai',
      tasks: `${baseTemplate.tasks}\n- Menjelaskan varian rasa dan isi paket`,
      handoffWhen: `${baseTemplate.handoffWhen}\n- Pertanyaan alergi atau kandungan bahan yang tidak tertulis di deskripsi produk`,
    },
  },
  jasa: {
    label: 'Jasa & layanan',
    persona: {
      ...baseTemplate,
      tone: 'formal',
      emoji: 'tidak',
      replyLength: 'sedang',
      greetingWord: 'Bapak/Ibu',
      tasks:
        '- Menjelaskan layanan dan tarif\n- Membantu pelanggan memilih paket layanan\n- Mencatat kebutuhan pelanggan untuk diteruskan ke staf',
      messages: {
        ...baseTemplate.messages,
        greeting: 'Selamat datang, terima kasih telah menghubungi kami. Ada yang bisa kami bantu?',
        handedOff: 'Baik, permintaan Bapak/Ibu kami teruskan ke staf kami. Mohon ditunggu.',
        complaint:
          'Mohon maaf atas ketidaknyamanan yang Bapak/Ibu alami. Keluhan ini sudah kami teruskan ke staf kami dan akan segera ditindaklanjuti.',
      },
    },
  },
};

// ---------- Playground ----------

export const playgroundMessageSchema = z.object({
  from: z.enum(['customer', 'ai']),
  text: z.string().trim().min(1).max(2000),
});
export type PlaygroundMessage = z.infer<typeof playgroundMessageSchema>;

export const playgroundRequestSchema = z.object({
  messages: z.array(playgroundMessageSchema).min(1).max(40),
  /** Persona yang sedang diedit (belum disimpan). Kosong = persona tersimpan. */
  persona: personaSchema.optional(),
});
export type PlaygroundRequest = z.infer<typeof playgroundRequestSchema>;

export const traceStepSchema = z.object({
  tool: z.string(),
  arguments: z.string(),
  summary: z.string(),
});
export type TraceStep = z.infer<typeof traceStepSchema>;

export const validationIssueSchema = z.object({
  kind: z.enum(['harga', 'persen', 'promo', 'produk', 'stok']),
  detail: z.string(),
});

export const playgroundResponseSchema = z.object({
  outcome: z.enum(['reply', 'handoff']),
  /** Balasan dipecah seperti yang akan dikirim ke WhatsApp. */
  bubbles: z.array(z.object({ text: z.string(), typingMs: z.number().int() })),
  /** Foto produk yang akan dikirim setelah bubble (nama berkas media). */
  images: z.array(z.string()),
  handoffReason: z.string().nullable(),
  /** Draf yang ditolak pemeriksa sebelum balasan akhir. */
  attempts: z.array(z.object({ draft: z.string(), issues: z.array(validationIssueSchema) })),
  trace: z.array(traceStepSchema),
  model: z.string().nullable(),
  usedFallback: z.boolean(),
  usage: z.object({ promptTokens: z.number(), completionTokens: z.number() }).nullable(),
});
export type PlaygroundResponse = z.infer<typeof playgroundResponseSchema>;

export const promptPreviewSchema = z.object({ prompt: z.string() });
