// Kontrak LLM yang dipakai engine. Engine & domain hanya mengenal tipe ini, bukan format penyedia tertentu.

export interface ToolCall {
  id: string;
  name: string;
  /** JSON mentah dari model; divalidasi oleh pemanggil tool. */
  arguments: string;
}

/** Bagian pesan pelanggan: teks, atau gambar (hanya dikirim ke model yang diaktifkan membaca gambar). */
export type ContentPart = { type: 'text'; text: string } | { type: 'image'; mimeType: string; base64: string };

export type ChatMessage =
  | { role: 'system'; content: string }
  | { role: 'user'; content: string | ContentPart[] }
  | { role: 'assistant'; content: string | null; toolCalls?: ToolCall[] }
  | { role: 'tool'; toolCallId: string; content: string };

/** Teks dari isi pesan; gambar ditulis sebagai penanda. */
export function textOf(content: string | ContentPart[] | null): string {
  if (content === null) return '';
  if (typeof content === 'string') return content;
  return content.map((p) => (p.type === 'text' ? p.text : '[gambar]')).join('\n');
}

/** Ganti gambar dengan penanda teks, untuk model yang tidak membaca gambar. */
export function withoutImages(messages: ChatMessage[]): ChatMessage[] {
  return messages.map((m) =>
    m.role === 'user' && typeof m.content !== 'string' ? { ...m, content: textOf(m.content) } : m,
  );
}

export const hasImages = (messages: ChatMessage[]) =>
  messages.some((m) => m.role === 'user' && typeof m.content !== 'string' && m.content.some((p) => p.type === 'image'));

export interface ToolDefinition {
  name: string;
  description: string;
  /** JSON Schema untuk argumen. */
  parameters: Record<string, unknown>;
}

export interface ChatRequest {
  messages: ChatMessage[];
  tools?: ToolDefinition[];
  temperature?: number;
  maxTokens?: number;
  signal?: AbortSignal;
}

export interface ChatResponse {
  content: string | null;
  toolCalls: ToolCall[];
  usage: { promptTokens: number; completionTokens: number } | null;
  model: string;
}

export interface LlmClient {
  chat(req: ChatRequest): Promise<ChatResponse>;
  listModels(): Promise<string[]>;
}

export type LlmErrorKind =
  | 'auth'
  | 'not_found'
  | 'rate_limit'
  | 'timeout'
  | 'network'
  | 'server'
  | 'bad_request'
  | 'bad_response';

export class LlmError extends Error {
  constructor(
    readonly kind: LlmErrorKind,
    message: string,
    readonly status?: number,
  ) {
    super(message);
  }
}

/** Pesan untuk pengguna awam, tanpa membocorkan isi permintaan. */
export function describeLlmError(err: unknown): string {
  if (!(err instanceof LlmError)) return 'Terjadi kesalahan tak terduga saat menghubungi model AI';
  switch (err.kind) {
    case 'auth':
      return 'API key ditolak penyedia. Periksa kembali key-nya, atau saldo/kuota akun penyedia.';
    case 'not_found':
      return 'Alamat API atau nama model tidak ditemukan. Periksa URL API dan nama model.';
    case 'rate_limit':
      return 'Penyedia membatasi permintaan (rate limit) atau kuota habis. Coba lagi nanti atau cek akun penyedia.';
    case 'timeout':
      return 'Model AI tidak menjawab dalam batas waktu.';
    case 'network':
      return 'Server HaiChat tidak bisa terhubung ke alamat API. Periksa URL, internet server, atau apakah server model lokal menyala.';
    case 'server':
      return `Server penyedia sedang bermasalah (HTTP ${err.status ?? '?'}). Coba lagi nanti.`;
    case 'bad_request':
      return `Penyedia menolak permintaan: ${err.message}`;
    case 'bad_response':
      return 'Jawaban penyedia tidak sesuai format OpenAI. Pastikan URL mengarah ke API yang kompatibel OpenAI.';
  }
}
