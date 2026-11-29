import { type Persona, type PersonaState, type PersonaVersion, personaTemplates } from '@haichat/shared';
import { desc, eq } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { personaVersions } from '../db/schema.js';
import { HttpError } from '../http.js';
import { getSetting } from '../settings.js';

const HISTORY_LIMIT = 20;

function toVersion(row: typeof personaVersions.$inferSelect): PersonaVersion {
  // Versi yang disimpan sebelum ada pesan komplain belum punya kolom itu.
  const persona = { ...row.data, messages: { ...row.data.messages, complaint: row.data.messages.complaint ?? '' } };
  return { id: row.id, persona, createdAt: row.createdAt, createdBy: row.createdBy };
}

export function getPersonaState({ db }: Db): PersonaState {
  const rows = db.select().from(personaVersions).orderBy(desc(personaVersions.id)).limit(HISTORY_LIMIT).all();
  const first = rows[0];
  return {
    current: first ? toVersion(first) : null,
    history: rows.map((r) => ({ id: r.id, createdAt: r.createdAt, createdBy: r.createdBy, aiName: r.data.aiName })),
  };
}

/** Persona yang berlaku: versi terbaru, atau template umum (dengan deskripsi dari info bisnis) bila belum pernah disimpan. */
export function getActivePersona(d: Db): Persona {
  const current = getPersonaState(d).current;
  if (current) return current.persona;
  const business = getSetting(d, 'business');
  return { ...personaTemplates.umum.persona, businessDescription: business?.type ?? '' };
}

/** Simpan sebagai versi baru. Bila isinya sama dengan versi terbaru, tidak membuat versi baru. */
export function savePersona(d: Db, persona: Persona, createdBy: string | null): PersonaVersion {
  const current = getPersonaState(d).current;
  if (current && JSON.stringify(current.persona) === JSON.stringify(persona)) return current;
  const row = d.db
    .insert(personaVersions)
    .values({ data: persona, createdAt: new Date().toISOString(), createdBy })
    .returning()
    .get();
  return toVersion(row);
}

/** Memulihkan versi lama = menyimpannya lagi sebagai versi terbaru, supaya riwayat tidak hilang. */
export function restorePersona(d: Db, id: number, createdBy: string | null): PersonaVersion {
  const row = d.db.select().from(personaVersions).where(eq(personaVersions.id, id)).get();
  if (!row) throw new HttpError(404, 'Versi persona tidak ditemukan');
  return savePersona(d, row.data, createdBy);
}
