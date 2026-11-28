import { sqliteTable, text } from 'drizzle-orm/sqlite-core';

// Pengaturan aplikasi (kunci-nilai). Tabel lain menyusul di Fase 1.
export const settings = sqliteTable('settings', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
  updatedAt: text('updated_at').notNull(),
});
