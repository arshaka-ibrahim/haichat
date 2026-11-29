import { changePasswordSchema, loginRequestSchema, type MeResponse } from '@haichat/shared';
import { eq } from 'drizzle-orm';
import type { FastifyInstance, FastifyReply } from 'fastify';
import { dummyPasswordHash, hashPassword, verifyPassword } from '../auth/password.js';
import {
  createSession,
  deleteOtherSessions,
  deleteSession,
  findSessionUser,
  SESSION_COOKIE,
} from '../auth/sessions.js';
import type { Db } from '../db/client.js';
import { users } from '../db/schema.js';
import { HttpError, parseBody, requireUser } from '../http.js';

export const authRateLimit = { max: 10, timeWindow: '1 minute' };

export function setSessionCookie(reply: FastifyReply, token: string, expiresAt: Date) {
  reply.setCookie(SESSION_COOKIE, token, {
    path: '/',
    httpOnly: true,
    sameSite: 'lax',
    // Secure hanya bila diakses lewat HTTPS; instalasi baru sering dibuka lewat http://IP:3000.
    secure: 'auto',
    expires: expiresAt,
  });
}

export function authRoutes(app: FastifyInstance, db: Db) {
  app.addHook('onRequest', async (req) => {
    const token = req.cookies[SESSION_COOKIE];
    req.user = token ? findSessionUser(db, token) : null;
  });

  app.get('/api/auth/me', async (req): Promise<MeResponse> => ({ user: req.user }));

  app.post('/api/auth/login', { config: { rateLimit: authRateLimit } }, async (req, reply): Promise<MeResponse> => {
    const body = parseBody(loginRequestSchema, req.body);
    const row = db.db.select().from(users).where(eq(users.email, body.email)).get();
    // Tetap menghitung hash walau email tidak ada, supaya waktu respons tidak membocorkan email terdaftar.
    const ok = await verifyPassword(body.password, row?.passwordHash ?? (await dummyPasswordHash));
    if (!row || !ok) throw new HttpError(401, 'Email atau kata sandi salah');

    const session = createSession(db, row.id);
    setSessionCookie(reply, session.token, session.expiresAt);
    return { user: { id: row.id, name: row.name, email: row.email, role: row.role } };
  });

  app.post('/api/auth/password', { preHandler: requireUser, config: { rateLimit: authRateLimit } }, async (req) => {
    const body = parseBody(changePasswordSchema, req.body);
    const userId = req.user?.id as number;
    const row = db.db.select().from(users).where(eq(users.id, userId)).get();
    if (!row || !(await verifyPassword(body.currentPassword, row.passwordHash))) {
      throw new HttpError(400, 'Kata sandi lama salah');
    }
    db.db
      .update(users)
      .set({ passwordHash: await hashPassword(body.newPassword) })
      .where(eq(users.id, userId))
      .run();
    // Perangkat lain yang mungkin memakai kata sandi lama dikeluarkan; perangkat ini tetap masuk.
    deleteOtherSessions(db, userId, req.cookies[SESSION_COOKIE] as string);
    return { ok: true };
  });

  app.post('/api/auth/logout', async (req, reply) => {
    const token = req.cookies[SESSION_COOKIE];
    if (token) deleteSession(db, token);
    reply.clearCookie(SESSION_COOKIE, { path: '/' });
    return { ok: true };
  });
}
