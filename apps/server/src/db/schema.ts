import { sql } from 'drizzle-orm';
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
  /** Kolom tambahan untuk produk di kategori ini (JSON). */
  fields: text('fields', { mode: 'json' })
    .$type<import('@haichat/shared').CategoryField[]>()
    .notNull()
    .default(sql`'[]'`),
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
    /** Nilai kolom tambahan dari kategori, mis. {"bahan":"Katun"}. */
    attributes: text('attributes', { mode: 'json' }).$type<Record<string, string>>().notNull().default(sql`'{}'`),
    /** Nama berkas foto di DATA_DIR/media, foto pertama = foto utama. */
    images: text('images', { mode: 'json' }).$type<string[]>().notNull().default(sql`'[]'`),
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
    /** Rupiah, integer. null = harga tanya admin. */
    price: integer('price'),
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
  /** Model ini diizinkan menerima gambar dari pelanggan. */
  vision: integer('vision', { mode: 'boolean' }).notNull().default(false),
  updatedAt: text('updated_at').notNull(),
});

/** Riwayat persona: setiap simpan menjadi versi baru, versi terbaru yang dipakai. */
export const personaVersions = sqliteTable('persona_versions', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  data: text('data', { mode: 'json' }).$type<import('@haichat/shared').Persona>().notNull(),
  createdAt: text('created_at').notNull(),
  createdBy: text('created_by'),
});

export const contacts = sqliteTable('contacts', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  /** ID chat di kanal, mis. JID WhatsApp. */
  chatId: text('chat_id').notNull().unique(),
  /** Nama profil WhatsApp; diperbarui otomatis dari pesan masuk. */
  name: text('name'),
  /** Nama yang diisi staf; tidak ditimpa nama profil. */
  customName: text('custom_name'),
  /** Catatan internal staf. Tidak pernah dikirim ke model AI. */
  notes: text('notes').notNull().default(''),
  tags: text('tags', { mode: 'json' }).$type<string[]>().notNull().default(sql`'[]'`),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at'),
});

export const conversationModes = ['AI', 'MENUNGGU_STAF', 'DITANGANI', 'JEDA'] as const;

export const conversations = sqliteTable(
  'conversations',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    contactId: integer('contact_id')
      .notNull()
      .unique()
      .references(() => contacts.id, { onDelete: 'cascade' }),
    mode: text('mode', { enum: conversationModes }).notNull(),
    /** Staf yang menangani (mode DITANGANI). */
    assignedUserId: integer('assigned_user_id').references(() => users.id, { onDelete: 'set null' }),
    handoffReason: text('handoff_reason'),
    /** Sejak kapan chat menunggu staf (mode MENUNGGU_STAF), untuk pengingat. */
    waitingSince: text('waiting_since'),
    /** Pengingat sudah dikirim untuk masa tunggu ini. */
    remindedAt: text('reminded_at'),
    lastMessageAt: text('last_message_at'),
    lastInboundAt: text('last_inbound_at'),
    unreadCount: integer('unread_count').notNull().default(0),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (t) => [index('conversations_last_message_idx').on(t.lastMessageAt)],
);

export const messages = sqliteTable(
  'messages',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    conversationId: integer('conversation_id')
      .notNull()
      .references(() => conversations.id, { onDelete: 'cascade' }),
    direction: text('direction', { enum: ['in', 'out'] }).notNull(),
    /** customer = pelanggan, ai, staff = dari inbox, phone = balasan manual dari HP, system = pesan baku. */
    sender: text('sender', { enum: ['customer', 'ai', 'staff', 'phone', 'system'] }).notNull(),
    /** ID pesan di kanal. Untuk pesan keluar diisi SEBELUM dikirim supaya gemanya dikenali. */
    channelMessageId: text('channel_message_id').unique(),
    type: text('type', { enum: ['text', 'image', 'other'] }).notNull(),
    text: text('text').notNull(),
    status: text('status', { enum: ['received', 'sending', 'sent', 'failed'] }).notNull(),
    /** Pesan pelanggan yang sudah ditangani (dijawab AI, staf, atau diserahkan). Kosong = belum terjawab. */
    handledAt: text('handled_at'),
    /** Jejak AI (tool, data, alasan) untuk balasan AI. */
    trace: text('trace', { mode: 'json' }).$type<unknown>(),
    /** Nama berkas gambar di DATA_DIR/media (pesan bergambar). */
    mediaName: text('media_name'),
    createdAt: text('created_at').notNull(),
  },
  (t) => [
    index('messages_conversation_idx').on(t.conversationId, t.id),
    index('messages_unhandled_idx').on(t.conversationId, t.handledAt),
  ],
);

/** Tanya-jawab yang diisi pemilik; AI mencarinya lewat tool cari_faq. */
export const faqs = sqliteTable('faqs', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  question: text('question').notNull(),
  answer: text('answer').notNull(),
  active: integer('active', { mode: 'boolean' }).notNull(),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const quickReplies = sqliteTable('quick_replies', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  shortcut: text('shortcut').notNull().unique(),
  text: text('text').notNull(),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

/** Riwayat perpindahan mode chat, untuk analitik (alasan handoff, chat yang selesai oleh AI). */
export const modeChanges = sqliteTable(
  'mode_changes',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    conversationId: integer('conversation_id')
      .notNull()
      .references(() => conversations.id, { onDelete: 'cascade' }),
    fromMode: text('from_mode', { enum: conversationModes }).notNull(),
    toMode: text('to_mode', { enum: conversationModes }).notNull(),
    event: text('event', { enum: ['ai_handoff', 'staff_takeover', 'staff_return', 'phone_reply'] }).notNull(),
    reason: text('reason'),
    userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
    createdAt: text('created_at').notNull(),
  },
  (t) => [index('mode_changes_created_idx').on(t.createdAt)],
);

export const orderStatuses = ['BARU', 'DIKONFIRMASI', 'DIBAYAR', 'DIKIRIM', 'SELESAI', 'DIBATALKAN'] as const;

export const orders = sqliteTable(
  'orders',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    status: text('status', { enum: orderStatuses }).notNull(),
    conversationId: integer('conversation_id').references(() => conversations.id, { onDelete: 'set null' }),
    customerName: text('customer_name').notNull(),
    phone: text('phone').notNull().default(''),
    address: text('address').notNull().default(''),
    note: text('note').notNull().default(''),
    /** Rupiah, integer. */
    subtotal: integer('subtotal').notNull(),
    shippingFee: integer('shipping_fee'),
    createdBy: text('created_by', { enum: ['staff', 'ai'] }).notNull(),
    history: text('history', { mode: 'json' })
      .$type<{ status: (typeof orderStatuses)[number]; at: string; by: string }[]>()
      .notNull(),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (t) => [index('orders_status_idx').on(t.status), index('orders_conversation_idx').on(t.conversationId)],
);

/** Isi pesanan. Nama, varian, dan harga disalin saat dibuat. */
export const orderItems = sqliteTable(
  'order_items',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    orderId: integer('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    variantId: integer('variant_id').references(() => variants.id, { onDelete: 'set null' }),
    productName: text('product_name').notNull(),
    variantLabel: text('variant_label').notNull(),
    price: integer('price').notNull(),
    quantity: integer('quantity').notNull(),
  },
  (t) => [index('order_items_order_idx').on(t.orderId)],
);

/** Keranjang yang sedang disusun AI untuk satu chat; dikosongkan setelah menjadi pesanan. */
export const carts = sqliteTable('carts', {
  conversationId: integer('conversation_id')
    .primaryKey()
    .references(() => conversations.id, { onDelete: 'cascade' }),
  items: text('items', { mode: 'json' }).$type<{ variantId: number; quantity: number }[]>().notNull(),
  updatedAt: text('updated_at').notNull(),
});
