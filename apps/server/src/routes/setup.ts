import {
  businessInfoSchema,
  type MeResponse,
  ownerSetupRequestSchema,
  type SetupStatus,
  whatsappRiskRequestSchema,
} from '@haichat/shared';
import { count } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { hashPassword } from '../auth/password.js';
import { createSession } from '../auth/sessions.js';
import { setupCodeMatches } from '../auth/setup-code.js';
import type { Db } from '../db/client.js';
import { users } from '../db/schema.js';
import { HttpError, parseBody, requireOwner } from '../http.js';
import { getSetting, setSetting } from '../settings.js';
import { authRateLimit, setSessionCookie } from './auth.js';

export function hasOwner({ db }: Db): boolean {
  const row = db.select({ n: count() }).from(users).get();
  return (row?.n ?? 0) > 0;
}

export function setupStatus(db: Db): SetupStatus {
  return {
    hasOwner: hasOwner(db),
    business: getSetting(db, 'business'),
    whatsappRiskAcknowledged: getSetting(db, 'whatsapp.riskAcknowledgedAt') !== null,
    completed: getSetting(db, 'setup.completedAt') !== null,
  };
}

/** `getSetupCode` mengembalikan null bila akun pemilik sudah ada. */
export function setupRoutes(
  app: FastifyInstance,
  db: Db,
  getSetupCode: () => string | null,
  onOwnerCreated: () => void,
) {
  app.get('/api/setup/status', async (): Promise<SetupStatus> => setupStatus(db));

  app.post('/api/setup/owner', { config: { rateLimit: authRateLimit } }, async (req, reply): Promise<MeResponse> => {
    const body = parseBody(ownerSetupRequestSchema, req.body);
    const code = getSetupCode();
    if (!code || hasOwner(db)) throw new HttpError(409, 'Akun pemilik sudah dibuat. Silakan masuk.');
    if (!setupCodeMatches(code, body.setupCode)) throw new HttpError(403, 'Kode setup salah. Lihat log server.');

    const passwordHash = await hashPassword(body.password);
    // Cek ulang di dalam transaksi: dua permintaan bersamaan tidak boleh sama-sama membuat pemilik.
    const user = db.sqlite.transaction(() => {
      if (hasOwner(db)) return null;
      return db.db
        .insert(users)
        .values({
          name: body.name,
          email: body.email,
          passwordHash,
          role: 'owner',
          createdAt: new Date().toISOString(),
        })
        .returning({ id: users.id, name: users.name, email: users.email, role: users.role })
        .get();
    })();
    if (!user) throw new HttpError(409, 'Akun pemilik sudah dibuat. Silakan masuk.');
    onOwnerCreated();

    const session = createSession(db, user.id);
    setSessionCookie(reply, session.token, session.expiresAt);
    return { user };
  });

  app.put('/api/setup/business', { preHandler: requireOwner }, async (req): Promise<SetupStatus> => {
    setSetting(db, 'business', parseBody(businessInfoSchema, req.body));
    return setupStatus(db);
  });

  app.put('/api/setup/whatsapp-risk', { preHandler: requireOwner }, async (req): Promise<SetupStatus> => {
    parseBody(whatsappRiskRequestSchema, req.body);
    if (getSetting(db, 'whatsapp.riskAcknowledgedAt') === null) {
      setSetting(db, 'whatsapp.riskAcknowledgedAt', new Date().toISOString());
    }
    return setupStatus(db);
  });

  app.post('/api/setup/complete', { preHandler: requireOwner }, async (): Promise<SetupStatus> => {
    const status = setupStatus(db);
    if (!status.business) throw new HttpError(409, 'Isi info bisnis terlebih dahulu');
    if (!status.whatsappRiskAcknowledged)
      throw new HttpError(409, 'Setujui pernyataan risiko WhatsApp terlebih dahulu');
    if (!status.completed) setSetting(db, 'setup.completedAt', new Date().toISOString());
    return setupStatus(db);
  });
}
