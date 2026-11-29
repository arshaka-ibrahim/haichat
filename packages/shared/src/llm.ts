import { z } from 'zod';

export const llmPresetIds = [
  'openai',
  'gemini',
  'openrouter',
  'groq',
  'deepseek',
  'anthropic',
  'ollama',
  'lmstudio',
  'vllm',
  '9router',
  'custom',
] as const;
export const llmPresetSchema = z.enum(llmPresetIds);
export type LlmPresetId = z.infer<typeof llmPresetSchema>;

export interface LlmPreset {
  id: LlmPresetId;
  label: string;
  baseUrl: string;
  /** Model lokal biasanya tanpa API key. */
  needsApiKey: boolean;
  /** Halaman tempat pengguna membuat API key. */
  keyUrl?: string;
  hint?: string;
}

// URL diverifikasi dari dokumentasi resmi masing-masing penyedia (28 Nov 2026).
// Nama model sengaja tidak diisi: cepat berubah, jadi diambil dari daftar model penyedia atau diketik pengguna.
export const llmPresets: Record<LlmPresetId, LlmPreset> = {
  openai: {
    id: 'openai',
    label: 'OpenAI',
    baseUrl: 'https://api.openai.com/v1',
    needsApiKey: true,
    keyUrl: 'https://platform.openai.com/api-keys',
  },
  gemini: {
    id: 'gemini',
    label: 'Google Gemini',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    needsApiKey: true,
    keyUrl: 'https://aistudio.google.com/apikey',
  },
  openrouter: {
    id: 'openrouter',
    label: 'OpenRouter',
    baseUrl: 'https://openrouter.ai/api/v1',
    needsApiKey: true,
    keyUrl: 'https://openrouter.ai/keys',
    hint: 'Satu key untuk banyak model dari berbagai penyedia.',
  },
  groq: {
    id: 'groq',
    label: 'Groq',
    baseUrl: 'https://api.groq.com/openai/v1',
    needsApiKey: true,
    keyUrl: 'https://console.groq.com/keys',
  },
  deepseek: {
    id: 'deepseek',
    label: 'DeepSeek',
    baseUrl: 'https://api.deepseek.com',
    needsApiKey: true,
    keyUrl: 'https://platform.deepseek.com/api_keys',
  },
  anthropic: {
    id: 'anthropic',
    label: 'Anthropic',
    baseUrl: 'https://api.anthropic.com/v1',
    needsApiKey: true,
    keyUrl: 'https://console.anthropic.com/settings/keys',
    hint: 'Lewat endpoint kompatibel OpenAI milik Anthropic.',
  },
  ollama: {
    id: 'ollama',
    label: 'Ollama (lokal)',
    baseUrl: 'http://host.docker.internal:11434/v1',
    needsApiKey: false,
    hint: 'Di Docker, "localhost" berarti kontainer HaiChat sendiri. Pakai host.docker.internal atau IP server Ollama.',
  },
  lmstudio: {
    id: 'lmstudio',
    label: 'LM Studio (lokal)',
    baseUrl: 'http://host.docker.internal:1234/v1',
    needsApiKey: false,
    hint: 'Aktifkan server lokal di LM Studio. Di Docker pakai host.docker.internal atau IP komputernya.',
  },
  vllm: {
    id: 'vllm',
    label: 'vLLM',
    baseUrl: 'http://host.docker.internal:8000/v1',
    needsApiKey: false,
  },
  '9router': {
    id: '9router',
    label: '9Router (lokal)',
    baseUrl: 'http://host.docker.internal:20128/v1',
    needsApiKey: false,
    hint: 'Router model yang berjalan di komputer Anda. Bila 9Router di komputer lain, API key dari dasbor 9Router wajib diisi.',
  },
  custom: {
    id: 'custom',
    label: 'Kustom (kompatibel OpenAI)',
    baseUrl: '',
    needsApiKey: false,
    hint: 'Penyedia lain yang mendukung API Chat Completions ala OpenAI.',
  },
};

export const llmRoleSchema = z.enum(['primary', 'fallback']);
export type LlmRole = z.infer<typeof llmRoleSchema>;

const baseUrl = z
  .string()
  .trim()
  .url('URL API tidak valid')
  .refine((u) => /^https?:\/\//i.test(u), 'URL harus diawali http:// atau https://')
  .transform((u) => u.replace(/\/+$/, ''));

/** apiKey kosong/tidak dikirim = pakai key yang sudah tersimpan (key tidak pernah dikirim balik ke browser). */
export const llmConnectionInputSchema = z.object({
  preset: llmPresetSchema,
  baseUrl,
  apiKey: z.string().trim().max(500).optional(),
  model: z.string().trim().min(1, 'Model wajib diisi').max(200),
  /** Kirim gambar dari pelanggan ke model ini (hanya untuk model yang bisa membaca gambar). */
  vision: z.boolean().default(false),
});
export type LlmConnectionInput = z.infer<typeof llmConnectionInputSchema>;

export const llmConnectionSchema = z.object({
  role: llmRoleSchema,
  preset: llmPresetSchema,
  baseUrl: z.string(),
  model: z.string(),
  vision: z.boolean(),
  hasApiKey: z.boolean(),
  /** 4 karakter terakhir key, untuk dikenali pengguna. */
  apiKeyHint: z.string().nullable(),
  updatedAt: z.string(),
});
export type LlmConnection = z.infer<typeof llmConnectionSchema>;

export const llmSettingsSchema = z.object({
  primary: llmConnectionSchema.nullable(),
  fallback: llmConnectionSchema.nullable(),
});
export type LlmSettings = z.infer<typeof llmSettingsSchema>;

/** Untuk uji koneksi & daftar model sebelum disimpan. `role` dipakai untuk mengambil key tersimpan. */
export const llmProbeRequestSchema = llmConnectionInputSchema.extend({
  role: llmRoleSchema,
  model: z.string().trim().max(200),
});
export type LlmProbeRequest = z.infer<typeof llmProbeRequestSchema>;

export const llmTestStepSchema = z.object({
  id: z.enum(['chat', 'tools']),
  label: z.string(),
  ok: z.boolean(),
  message: z.string(),
  latencyMs: z.number().int().nullable(),
});
export type LlmTestStep = z.infer<typeof llmTestStepSchema>;

export const llmTestResultSchema = z.object({ ok: z.boolean(), steps: z.array(llmTestStepSchema) });
export type LlmTestResult = z.infer<typeof llmTestResultSchema>;

export const llmModelsResultSchema = z.object({ models: z.array(z.string()) });
