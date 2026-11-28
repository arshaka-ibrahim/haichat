import { index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

// Waktu disimpan sebagai teks ISO 8601 (UTC).

/** Pengaturan aplikasi (kunci-nilai, nilai berupa JSON). */
export const settings = sqliteTable('settings', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const users = sqliteTable('users', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  role: text('role', { enum: ['owner', 'admin', 'agent'] }).notNull(),
  createdAt: text('created_at').notNull(),
});

/** Sesi login. Yang disimpan hanya hash SHA-256 token, token aslinya ada di cookie pengguna. */
export const sessions = sqliteTable(
  'sessions',
  {
    tokenHash: text('token_hash').primaryKey(),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    createdAt: text('created_at').notNull(),
    expiresAt: text('expires_at').notNull(),
  },
  (t) => [index('sessions_user_id_idx').on(t.userId)],
);
