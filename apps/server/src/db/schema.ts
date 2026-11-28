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

export const categories = sqliteTable('categories', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull().unique(),
  createdAt: text('created_at').notNull(),
});

export const products = sqliteTable(
  'products',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    categoryId: integer('category_id').references(() => categories.id, { onDelete: 'set null' }),
    name: text('name').notNull(),
    description: text('description').notNull().default(''),
    status: text('status', { enum: ['active', 'draft', 'archived'] }).notNull(),
    /** Daftar opsi beserta nilainya (JSON), mis. [{"name":"Ukuran","values":["S","M"]}]. */
    options: text('options', { mode: 'json' }).$type<{ name: string; values: string[] }[]>().notNull(),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (t) => [index('products_category_id_idx').on(t.categoryId)],
);

export const variants = sqliteTable(
  'variants',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    productId: integer('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    position: integer('position').notNull(),
    optionValues: text('option_values', { mode: 'json' }).$type<Record<string, string>>().notNull(),
    sku: text('sku').unique(),
    /** Rupiah, integer. */
    price: integer('price').notNull(),
    /** null = stok tidak dilacak. */
    stock: integer('stock'),
    active: integer('active', { mode: 'boolean' }).notNull(),
  },
  (t) => [index('variants_product_id_idx').on(t.productId)],
);

/** Koneksi model AI: satu utama, satu cadangan (opsional). API key disimpan terenkripsi (lihat secrets.ts). */
export const llmConnections = sqliteTable('llm_connections', {
  role: text('role', { enum: ['primary', 'fallback'] }).primaryKey(),
  preset: text('preset').notNull(),
  baseUrl: text('base_url').notNull(),
  apiKeyEncrypted: text('api_key_encrypted'),
  model: text('model').notNull(),
  updatedAt: text('updated_at').notNull(),
});

/** Riwayat persona: setiap simpan menjadi versi baru, versi terbaru yang dipakai. */
export const personaVersions = sqliteTable('persona_versions', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  data: text('data', { mode: 'json' }).$type<import('@haichat/shared').Persona>().notNull(),
  createdAt: text('created_at').notNull(),
  createdBy: text('created_by'),
});
