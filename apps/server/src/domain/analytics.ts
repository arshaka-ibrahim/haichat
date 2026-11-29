import type { Analytics, AnalyticsRange, TokenPricing } from '@haichat/shared';

// Hitungan analitik dari metadata pesan & riwayat mode. Murni (tanpa DB), isi chat tidak pernah dibaca.

export interface MessageMeta {
  id: number;
  conversationId: number;
  direction: 'in' | 'out';
  sender: 'customer' | 'ai' | 'staff' | 'phone' | 'system';
  createdAt: string;
  usage: { promptTokens: number; completionTokens: number } | null;
  model: string | null;
}

export interface ModeChangeMeta {
  conversationId: number;
  toMode: 'AI' | 'MENUNGGU_STAF' | 'DITANGANI' | 'JEDA';
  reason: string | null;
  createdAt: string;
}

/** Tanggal lokal YYYY-MM-DD di zona waktu toko. */
export function localDate(iso: string | Date, timeZone: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(
    typeof iso === 'string' ? new Date(iso) : iso,
  );
}

/** Daftar tanggal lokal dari `days - 1` hari lalu sampai hari ini. */
export function dateRange(now: Date, days: number, timeZone: string): string[] {
  const today = localDate(now, timeZone);
  const [y, m, d] = today.split('-').map(Number) as [number, number, number];
  return Array.from({ length: days }, (_, i) => {
    const t = new Date(Date.UTC(y, m - 1, d - (days - 1 - i)));
    return t.toISOString().slice(0, 10);
  });
}

function median(values: number[]): number | null {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? (s[mid] as number) : ((s[mid - 1] as number) + (s[mid] as number)) / 2;
}

export function computeAnalytics(input: {
  messages: MessageMeta[];
  modeChanges: ModeChangeMeta[];
  days: AnalyticsRange;
  now: Date;
  timeZone: string;
  pricing: TokenPricing | null;
}): Analytics {
  const { days, timeZone } = input;
  const dates = dateRange(input.now, days, timeZone);
  const inRange = new Set(dates);
  const within = (iso: string) => inRange.has(localDate(iso, timeZone));

  const msgs = [...input.messages].sort((a, b) => a.conversationId - b.conversationId || a.id - b.id);
  const inWindow = msgs.filter((m) => within(m.createdAt));
  const changes = input.modeChanges.filter((c) => within(c.createdAt));

  // Chat aktif = ada pesan pelanggan di rentang ini, dihitung per hari untuk grafik.
  const active = new Set<number>();
  const perDay = new Map<string, Set<number>>(dates.map((d) => [d, new Set()]));
  for (const m of inWindow) {
    if (m.sender !== 'customer') continue;
    active.add(m.conversationId);
    perDay.get(localDate(m.createdAt, timeZone))?.add(m.conversationId);
  }

  // Ditangani manusia: diserahkan/diambil alih/jeda, atau ada balasan staf/HP di rentang ini.
  const human = new Set<number>();
  for (const c of changes) if (c.toMode !== 'AI') human.add(c.conversationId);
  for (const m of inWindow) if (m.sender === 'staff' || m.sender === 'phone') human.add(m.conversationId);

  const handoffList = changes.filter((c) => c.toMode === 'MENUNGGU_STAF');
  const reasonCount = new Map<string, number>();
  for (const h of handoffList) {
    const r = h.reason ?? 'Tanpa alasan';
    reasonCount.set(r, (reasonCount.get(r) ?? 0) + 1);
  }
  const handoffsPerDay = new Map<string, number>();
  for (const h of handoffList) {
    const d = localDate(h.createdAt, timeZone);
    handoffsPerDay.set(d, (handoffsPerDay.get(d) ?? 0) + 1);
  }

  // Waktu tanggap per "giliran": bubble pertama pelanggan setelah balasan terakhir → balasan AI/staf/HP pertama.
  // Pesan baku sistem (handoff, pesan tunggu) tidak dihitung sebagai jawaban.
  const aiTimes: number[] = [];
  const staffTimes: number[] = [];
  let turnStart: MessageMeta | null = null;
  let prevConv = -1;
  for (const m of msgs) {
    if (m.conversationId !== prevConv) {
      turnStart = null;
      prevConv = m.conversationId;
    }
    if (m.sender === 'customer') {
      turnStart ??= m;
    } else if (turnStart && m.sender !== 'system') {
      if (within(turnStart.createdAt)) {
        const sec = (Date.parse(m.createdAt) - Date.parse(turnStart.createdAt)) / 1000;
        (m.sender === 'ai' ? aiTimes : staffTimes).push(Math.max(0, sec));
      }
      turnStart = null;
    }
  }

  const byModel = new Map<string, { prompt: number; completion: number }>();
  for (const m of inWindow) {
    if (!m.usage) continue;
    const key = m.model ?? 'tidak diketahui';
    const t = byModel.get(key) ?? { prompt: 0, completion: 0 };
    t.prompt += m.usage.promptTokens;
    t.completion += m.usage.completionTokens;
    byModel.set(key, t);
  }
  const prompt = [...byModel.values()].reduce((a, t) => a + t.prompt, 0);
  const completion = [...byModel.values()].reduce((a, t) => a + t.completion, 0);
  const pricing = input.pricing;
  const priced = pricing && (pricing.inputPerMillion > 0 || pricing.outputPerMillion > 0);

  return {
    days,
    from: dates[0] as string,
    to: dates.at(-1) as string,
    conversations: active.size,
    customerMessages: inWindow.filter((m) => m.sender === 'customer').length,
    resolvedByAi: [...active].filter((id) => !human.has(id)).length,
    handoffs: handoffList.length,
    handoffReasons: [...reasonCount]
      .map(([reason, count]) => ({ reason, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 8),
    responseAiSec: median(aiTimes),
    responseStaffSec: median(staffTimes),
    tokens: { prompt, completion },
    tokensByModel: [...byModel].map(([model, t]) => ({ model, ...t })).sort((a, b) => b.prompt - a.prompt),
    costEstimate: priced
      ? Math.round((prompt * pricing.inputPerMillion + completion * pricing.outputPerMillion) / 1_000_000)
      : null,
    pricing,
    daily: dates.map((date) => ({
      date,
      conversations: perDay.get(date)?.size ?? 0,
      handoffs: handoffsPerDay.get(date) ?? 0,
    })),
  };
}
