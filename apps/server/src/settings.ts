import type {
  BusinessInfo,
  NotificationSettings,
  OrderSettings,
  StoreDetails,
  TokenPricing,
  WhatsappProvider,
  WorkingHours,
} from '@haichat/shared';
import { eq } from 'drizzle-orm';
import type { Db } from './db/client.js';
import { settings } from './db/schema.js';
import type { StoredCloudConfig } from './routes/whatsapp-cloud.js';

/** Daftar kunci pengaturan beserta tipenya, supaya nilai yang dibaca selalu bertipe jelas. */
export interface SettingValues {
  business: BusinessInfo;
  'whatsapp.riskAcknowledgedAt': string;
  'setup.completedAt': string;
  'store.details': StoreDetails;
  'store.hours': WorkingHours;
  notifications: NotificationSettings;
  'analytics.pricing': TokenPricing;
  orders: OrderSettings;
  'whatsapp.provider': WhatsappProvider;
  'whatsapp.cloud': StoredCloudConfig;
}

export function getSetting<K extends keyof SettingValues>({ db }: Db, key: K): SettingValues[K] | null {
  const row = db.select({ value: settings.value }).from(settings).where(eq(settings.key, key)).get();
  return row ? (JSON.parse(row.value) as SettingValues[K]) : null;
}

export function setSetting<K extends keyof SettingValues>({ db }: Db, key: K, value: SettingValues[K]) {
  const row = { key, value: JSON.stringify(value), updatedAt: new Date().toISOString() };
  db.insert(settings)
    .values(row)
    .onConflictDoUpdate({ target: settings.key, set: { value: row.value, updatedAt: row.updatedAt } })
    .run();
}
