// Mode chat & perpindahannya (ARCHITECTURE §3.1). Murni, supaya aturan "siapa yang membalas" mudah diuji.

export type ConversationMode = 'AI' | 'MENUNGGU_STAF' | 'DITANGANI' | 'JEDA';

export type ModeEvent =
  | { type: 'ai_handoff'; reason: string }
  | { type: 'staff_takeover'; userId: number }
  | { type: 'staff_return' }
  | { type: 'phone_reply' };

export interface ModeState {
  mode: ConversationMode;
  assignedUserId: number | null;
  handoffReason: string | null;
}

export function nextMode(state: ModeState, event: ModeEvent): ModeState {
  switch (event.type) {
    case 'ai_handoff':
      // Hanya bila AI memang sedang memegang chat; staf yang sudah mengambil alih tidak tergeser.
      return state.mode === 'AI' ? { mode: 'MENUNGGU_STAF', assignedUserId: null, handoffReason: event.reason } : state;
    case 'staff_takeover':
      return { mode: 'DITANGANI', assignedUserId: event.userId, handoffReason: state.handoffReason };
    case 'staff_return':
      return { mode: 'AI', assignedUserId: null, handoffReason: null };
    case 'phone_reply':
      // Ada orang membalas langsung dari HP: AI berhenti. Chat yang sedang dipegang staf di inbox tetap DITANGANI.
      return state.mode === 'DITANGANI'
        ? state
        : { mode: 'JEDA', assignedUserId: null, handoffReason: state.handoffReason };
  }
}

/** Hanya mode AI yang dijawab otomatis. */
export function aiMayReply(mode: ConversationMode): boolean {
  return mode === 'AI';
}

/** ID pesan keluar dibuat sendiri (sebelum dikirim) supaya gemanya dari WhatsApp bisa dikenali. */
export function newOutgoingMessageId(random: (bytes: number) => string): string {
  return `HC${random(10).toUpperCase()}`;
}
