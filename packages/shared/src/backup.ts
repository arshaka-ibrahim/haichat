import { z } from 'zod';

export interface BackupManifest {
  app: 'haichat';
  format: number;
  appVersion: string;
  /** Jumlah migrasi database yang sudah diterapkan saat backup dibuat. */
  migrations: number;
  createdAt: string;
  includesSecretKey: boolean;
  includesWhatsapp: boolean;
}

export const backupSummarySchema = z.object({
  createdAt: z.string(),
  appVersion: z.string(),
  includesSecretKey: z.boolean(),
  includesWhatsapp: z.boolean(),
});
export type BackupSummary = z.infer<typeof backupSummarySchema>;

export const backupStatusSchema = z.object({
  pendingRestore: backupSummarySchema.nullable(),
  /** Salinan otomatis & data sebelum pemulihan di DATA_DIR/backups. */
  stored: z.array(z.object({ name: z.string(), size: z.number().nullable(), createdAt: z.string() })),
});
export type BackupStatus = z.infer<typeof backupStatusSchema>;
