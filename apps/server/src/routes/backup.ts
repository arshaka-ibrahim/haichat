import type { BackupStatus, BackupSummary } from '@haichat/shared';
import type { FastifyInstance } from 'fastify';
import {
  BackupError,
  cancelRestore,
  createBackupArchive,
  listAutoBackups,
  pendingRestore,
  stageRestore,
} from '../backup/backup.js';
import { bundledMigrations, type Db } from '../db/client.js';
import { HttpError, requireOwner } from '../http.js';

const MAX_BACKUP_BYTES = 200 * 1024 * 1024;

/**
 * Backup & pemulihan, hanya pemilik: isinya mencakup kunci enkripsi dan sesi WhatsApp.
 * `restart` dipanggil setelah pemilik meminta server dimulai ulang untuk menerapkan pemulihan.
 */
export function backupRoutes(app: FastifyInstance, db: Db, dataDir: string, restart: () => void) {
  const owner = { preHandler: requireOwner };
  const persistent = () => {
    if (dataDir === ':memory:') throw new HttpError(400, 'Backup tidak tersedia untuk database sementara');
  };

  app.addContentTypeParser(
    ['application/zip', 'application/octet-stream'],
    { parseAs: 'buffer', bodyLimit: MAX_BACKUP_BYTES },
    (_req, body, done) => done(null, body),
  );

  app.get('/api/backup/status', owner, async (): Promise<BackupStatus> => {
    persistent();
    return { pendingRestore: pendingRestore(dataDir), stored: listAutoBackups(dataDir) };
  });

  app.get('/api/backup/download', owner, async (req, reply) => {
    persistent();
    const includeWhatsapp = (req.query as { wa?: string }).wa === '1';
    const { bytes, fileName } = createBackupArchive({ sqlite: db.sqlite, dataDir, includeWhatsapp });
    return reply
      .header('content-type', 'application/zip')
      .header('content-disposition', `attachment; filename="${fileName}"`)
      .header('cache-control', 'no-store')
      .send(Buffer.from(bytes));
  });

  app.post('/api/backup/restore', { ...owner, bodyLimit: MAX_BACKUP_BYTES }, async (req): Promise<BackupSummary> => {
    persistent();
    if (!Buffer.isBuffer(req.body)) throw new HttpError(400, 'Kirim file backup (.zip)');
    try {
      return stageRestore(dataDir, new Uint8Array(req.body), bundledMigrations());
    } catch (err) {
      if (err instanceof BackupError) throw new HttpError(400, err.message);
      throw err;
    }
  });

  app.delete('/api/backup/restore', owner, async () => {
    persistent();
    cancelRestore(dataDir);
    return { ok: true };
  });

  app.post('/api/backup/restart', owner, async (_req, reply) => {
    persistent();
    if (!pendingRestore(dataDir)) throw new HttpError(400, 'Tidak ada pemulihan yang menunggu');
    // Jawab dulu, baru server berhenti; Docker (--restart unless-stopped) menyalakannya lagi.
    let done = false;
    reply.raw.once('finish', () => {
      if (done) return;
      done = true;
      restart();
    });
    return { ok: true };
  });
}
