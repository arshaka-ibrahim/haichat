import { EventEmitter } from 'node:events';
import type { AlertKind } from '@haichat/shared';
import type { ConversationRow, MessageRow } from '../conversations/repo.js';

/** Tahap kerja AI yang ditampilkan di inbox (ARCHITECTURE §3.3). */
export type AiActivity =
  | { stage: 'membaca' }
  | { stage: 'menulis' }
  | { stage: 'mengirim'; index: number; total: number }
  | { stage: 'selesai' }
  | { stage: 'diserahkan'; reason: string }
  | { stage: 'gagal'; reason: string };

export interface AppEvents {
  message: [MessageRow];
  conversation: [ConversationRow];
  activity: [{ conversationId: number; activity: AiActivity }];
  /** Hal yang perlu perhatian staf; dipakai untuk notifikasi. */
  alert: [{ kind: AlertKind; conversationId: number }];
}

/** Bus event di dalam proses. WebSocket inbox (bagian 6c) berlangganan ke sini. */
export class EventBus extends EventEmitter<AppEvents> {}
