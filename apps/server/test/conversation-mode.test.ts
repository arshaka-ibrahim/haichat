import { describe, expect, it } from 'vitest';
import { aiMayReply, type ModeState, nextMode } from '../src/domain/conversation-mode.js';

const ai: ModeState = { mode: 'AI', assignedUserId: null, handoffReason: null };
const handled: ModeState = { mode: 'DITANGANI', assignedUserId: 5, handoffReason: 'komplain' };

describe('mode chat', () => {
  it('AI menyerahkan → menunggu staf, dengan alasan', () => {
    expect(nextMode(ai, { type: 'ai_handoff', reason: 'komplain' })).toEqual({
      mode: 'MENUNGGU_STAF',
      assignedUserId: null,
      handoffReason: 'komplain',
    });
  });

  it('handoff dari AI tidak menggeser staf yang sudah memegang chat', () => {
    expect(nextMode(handled, { type: 'ai_handoff', reason: 'lain' })).toEqual(handled);
  });

  it('balasan dari HP menghentikan AI, tetapi tidak merebut chat dari staf inbox', () => {
    expect(nextMode(ai, { type: 'phone_reply' }).mode).toBe('JEDA');
    expect(nextMode(handled, { type: 'phone_reply' })).toEqual(handled);
  });

  it('dikembalikan ke AI menghapus penanggung jawab dan alasan', () => {
    expect(nextMode(handled, { type: 'staff_return' })).toEqual(ai);
  });

  it('hanya mode AI yang dijawab otomatis', () => {
    expect((['AI', 'MENUNGGU_STAF', 'DITANGANI', 'JEDA'] as const).filter(aiMayReply)).toEqual(['AI']);
  });
});
