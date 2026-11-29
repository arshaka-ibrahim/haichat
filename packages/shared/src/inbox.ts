import { z } from 'zod';
import { alertKindSchema } from './notifications';
import { traceStepSchema, validationIssueSchema } from './persona';

export const conversationModeSchema = z.enum(['AI', 'MENUNGGU_STAF', 'DITANGANI', 'JEDA']);
export type ConversationMode = z.infer<typeof conversationModeSchema>;

export const conversationModeLabels: Record<ConversationMode, string> = {
  AI: 'AI',
  MENUNGGU_STAF: 'Menunggu staf',
  DITANGANI: 'Ditangani staf',
  JEDA: 'Dibalas dari HP',
};

export const inboxTabSchema = z.enum(['semua', 'ai', 'menunggu', 'saya']);
export type InboxTab = z.infer<typeof inboxTabSchema>;

export const conversationSummarySchema = z.object({
  id: z.number().int(),
  contactId: z.number().int(),
  /** Nama dari staf bila ada, kalau tidak nama profil WhatsApp. */
  contactName: z.string().nullable(),
  contactTags: z.array(z.string()),
  /** Nomor/ID chat untuk ditampilkan ke staf. */
  contactHandle: z.string(),
  mode: conversationModeSchema,
  assignedUserId: z.number().int().nullable(),
  assignedUserName: z.string().nullable(),
  handoffReason: z.string().nullable(),
  unreadCount: z.number().int(),
  /** Pesan pelanggan yang belum dijawab siapa pun. */
  pendingCount: z.number().int(),
  lastMessageAt: z.string().nullable(),
  lastMessagePreview: z.string().nullable(),
  lastMessageSender: z.string().nullable(),
});
export type ConversationSummary = z.infer<typeof conversationSummarySchema>;

export const messageSenderSchema = z.enum(['customer', 'ai', 'staff', 'phone', 'system']);
export type MessageSender = z.infer<typeof messageSenderSchema>;

export const aiTraceSchema = z.object({
  trace: z.array(traceStepSchema),
  attempts: z.array(z.object({ draft: z.string(), issues: z.array(validationIssueSchema) })),
  model: z.string().nullable(),
  usage: z.object({ promptTokens: z.number(), completionTokens: z.number() }).nullable(),
});
export type AiTrace = z.infer<typeof aiTraceSchema>;

export const inboxMessageSchema = z.object({
  id: z.number().int(),
  conversationId: z.number().int(),
  direction: z.enum(['in', 'out']),
  sender: messageSenderSchema,
  type: z.enum(['text', 'image', 'other']),
  text: z.string(),
  /** Alamat gambar (khusus staf yang login), null bila bukan gambar atau gambar gagal diunduh. */
  mediaUrl: z.string().nullable(),
  status: z.enum(['received', 'sending', 'sent', 'failed']),
  handled: z.boolean(),
  trace: aiTraceSchema.nullable(),
  createdAt: z.string(),
});
export type InboxMessage = z.infer<typeof inboxMessageSchema>;

export const aiActivitySchema = z.discriminatedUnion('stage', [
  z.object({ stage: z.literal('membaca') }),
  z.object({ stage: z.literal('menulis') }),
  z.object({ stage: z.literal('mengirim'), index: z.number().int(), total: z.number().int() }),
  z.object({ stage: z.literal('selesai') }),
  z.object({ stage: z.literal('diserahkan'), reason: z.string() }),
  z.object({ stage: z.literal('gagal'), reason: z.string() }),
]);
export type AiActivityEvent = z.infer<typeof aiActivitySchema>;

export const realtimeEventSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('message'), message: inboxMessageSchema }),
  z.object({ type: z.literal('conversation'), conversation: conversationSummarySchema }),
  z.object({ type: z.literal('activity'), conversationId: z.number().int(), activity: aiActivitySchema }),
  z.object({ type: z.literal('alert'), kind: alertKindSchema, conversation: conversationSummarySchema }),
]);
export type RealtimeEvent = z.infer<typeof realtimeEventSchema>;

export const staffReplySchema = z.object({ text: z.string().trim().min(1, 'Pesan kosong').max(4000) });

/** Gambar sebagai data URL (data:image/jpeg;base64,...). */
export const imageDataUrlSchema = z
  .string()
  .max(7_000_000, 'Gambar terlalu besar (maksimal sekitar 5 MB)')
  .regex(/^data:image\/(jpeg|png|webp);base64,/, 'Gambar harus JPG, PNG, atau WebP');

export const staffImageReplySchema = z.object({
  image: imageDataUrlSchema,
  caption: z.string().trim().max(1000).default(''),
});
export const returnToAiSchema = z.object({ ignorePending: z.boolean().default(false) });

export const simulatorInboundSchema = z
  .object({
    chatId: z.string().trim().min(3).max(100),
    name: z.string().trim().max(60).optional(),
    text: z.string().trim().max(2000).default(''),
    /** Gambar sebagai data URL (data:image/jpeg;base64,...), untuk mencoba pesan bergambar. */
    image: imageDataUrlSchema.optional(),
  })
  .refine((m) => m.text !== '' || m.image, { message: 'Tulis pesan atau pilih gambar' });
