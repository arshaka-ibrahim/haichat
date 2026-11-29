import type { Analytics, AnalyticsRange } from '@haichat/shared';
import { gte } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { modeChanges } from '../db/schema.js';
import { computeAnalytics, type MessageMeta } from '../domain/analytics.js';
import { getSetting } from '../settings.js';

/** Ambil metadata pesan (tanpa isi) dan riwayat mode untuk rentang ini, lalu hitung analitiknya. */
export function getAnalytics(d: Db, days: AnalyticsRange, now = new Date()): Analytics {
  // Ambil sedikit lebih lebar dari rentang; batas hari lokal disaring di computeAnalytics.
  const since = new Date(now.getTime() - (days + 2) * 86_400_000).toISOString();
  const rows = d.sqlite
    .prepare(
      `select id, conversation_id as conversationId, direction, sender, created_at as createdAt,
              json_extract(trace, '$.usage.promptTokens') as promptTokens,
              json_extract(trace, '$.usage.completionTokens') as completionTokens,
              json_extract(trace, '$.model') as model
       from messages where created_at >= ? order by conversation_id, id`,
    )
    .all(since) as (Omit<MessageMeta, 'usage'> & {
    promptTokens: number | null;
    completionTokens: number | null;
  })[];
  const messages: MessageMeta[] = rows.map(({ promptTokens, completionTokens, ...m }) => ({
    ...m,
    usage: promptTokens === null ? null : { promptTokens, completionTokens: completionTokens ?? 0 },
  }));
  const changes = d.db
    .select({
      conversationId: modeChanges.conversationId,
      toMode: modeChanges.toMode,
      reason: modeChanges.reason,
      createdAt: modeChanges.createdAt,
    })
    .from(modeChanges)
    .where(gte(modeChanges.createdAt, since))
    .all();
  return computeAnalytics({
    messages,
    modeChanges: changes,
    days,
    now,
    timeZone: getSetting(d, 'business')?.timezone ?? 'Asia/Jakarta',
    pricing: getSetting(d, 'analytics.pricing'),
  });
}
