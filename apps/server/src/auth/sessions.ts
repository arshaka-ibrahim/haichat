import { createHash, randomBytes } from 'node:crypto';
import type { User } from '@haichat/shared';
import { and, eq, gt, lte, ne } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { sessions, users } from '../db/schema.js';

export const SESSION_COOKIE = 'haichat_session';
export const SESSION_TTL_DAYS = 30;

const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

export function createSession({ db }: Db, userId: number, now = new Date()) {
  const token = randomBytes(32).toString('base64url');
  const expiresAt = new Date(now.getTime() + SESSION_TTL_DAYS * 86_400_000);
  db.insert(sessions)
    .values({
      tokenHash: hashToken(token),
      userId,
      createdAt: now.toISOString(),
      expiresAt: expiresAt.toISOString(),
    })
    .run();
  return { token, expiresAt };
}

export function findSessionUser({ db }: Db, token: string, now = new Date()): User | null {
  const row = db
    .select({ id: users.id, name: users.name, email: users.email, role: users.role })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(and(eq(sessions.tokenHash, hashToken(token)), gt(sessions.expiresAt, now.toISOString())))
    .get();
  return row ?? null;
}

export function deleteSession({ db }: Db, token: string) {
  db.delete(sessions)
    .where(eq(sessions.tokenHash, hashToken(token)))
    .run();
}

/** Keluarkan semua perangkat lain milik pengguna ini (setelah ganti kata sandi). */
export function deleteOtherSessions({ db }: Db, userId: number, keepToken: string) {
  db.delete(sessions)
    .where(and(eq(sessions.userId, userId), ne(sessions.tokenHash, hashToken(keepToken))))
    .run();
}

export function deleteExpiredSessions({ db }: Db, now = new Date()) {
  db.delete(sessions).where(lte(sessions.expiresAt, now.toISOString())).run();
}
