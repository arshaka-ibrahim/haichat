import { hoursSummary, type Persona } from '@haichat/shared';
import type { Db } from '../db/client.js';
import { type EngineResult, respond } from '../domain/respond.js';
import { buildSystemPrompt } from '../domain/system-prompt.js';
import type { LlmClientFactory } from '../llm/connections.js';
import { withLlm } from '../llm/runtime.js';
import type { ChatMessage } from '../llm/types.js';
import { getActivePersona } from '../persona/repo.js';
import { allProductNames } from '../products/repo.js';
import type { SecretBox } from '../secrets.js';
import { getSetting } from '../settings.js';
import { getStoreInfo } from '../store/repo.js';
import { catalogTools, createCatalogExecutor } from './catalog-tools.js';
import { createOrderExecutor, dbCart, memoryCart, ORDER_RULES, ORDER_TOOL_NAMES, orderTools } from './order-tools.js';

export const DEFAULT_HANDOFF_MESSAGE = 'Baik, pertanyaannya saya teruskan ke admin ya. Mohon ditunggu sebentar.';
export const DEFAULT_COMPLAINT_MESSAGE =
  'Mohon maaf atas ketidaknyamanannya. Keluhan Anda sudah kami teruskan ke admin dan akan segera ditindaklanjuti.';

/**
 * Merakit engine dari pengaturan yang tersimpan (persona, info bisnis, katalog, model) lalu menjawab.
 * Dipakai playground dan pemroses WhatsApp, supaya perilaku di keduanya sama persis.
 */
export async function answerWithEngine(
  deps: { db: Db; box: SecretBox; factory: LlmClientFactory; onOrderCreated?: (conversationId: number) => void },
  /** conversationId kosong = playground (pesanan tidak benar-benar dibuat). */
  input: { history: ChatMessage[]; persona?: Persona; conversationId?: number },
): Promise<{ result: EngineResult; usedFallback: boolean }> {
  const { db } = deps;
  const persona = input.persona ?? getActivePersona(db);
  const store = getStoreInfo(db);
  // Di luar jam kerja (mode AI tetap menjawab): model tahu toko tutup, dan bila diteruskan ke admin, pelanggan
  // diberi tahu admin membalas pada jam kerja.
  const closed = store.hours.enabled && !store.openNow;
  const ordersOn = getSetting(db, 'orders')?.enabled ?? false;
  const conversationId = input.conversationId ?? null;
  const catalog = createCatalogExecutor(db);
  const orderExecutor = ordersOn
    ? createOrderExecutor(db, {
        cart: conversationId === null ? memoryCart() : dbCart(db, conversationId),
        conversationId,
        onOrderCreated: () => {
          if (conversationId !== null) deps.onOrderCreated?.(conversationId);
        },
      })
    : null;
  const systemPrompt = [
    buildSystemPrompt(persona, getSetting(db, 'business'), new Date()),
    closed
      ? `STATUS TOKO: sedang TUTUP (${hoursSummary(store.hours)}). Staf tidak tersedia sampai jam kerja berikutnya.`
      : '',
    ordersOn ? ORDER_RULES : '',
  ]
    .filter(Boolean)
    .join('\n\n');
  const handedOffMessage = closed
    ? persona.messages.outsideHours || DEFAULT_OUTSIDE_HOURS_MESSAGE
    : persona.messages.handedOff || DEFAULT_HANDOFF_MESSAGE;
  return withLlm(db, deps.box, deps.factory, (client) =>
    respond({
      client,
      systemPrompt,
      history: input.history,
      tools: ordersOn ? [...catalogTools, ...orderTools] : catalogTools,
      executeTool: (name, args) =>
        orderExecutor && ORDER_TOOL_NAMES.has(name) ? orderExecutor(name, args) : catalog(name, args),
      catalogNames: allProductNames(db),
      handedOffMessage,
      askPriceMessage: closed ? undefined : (products) => askPriceMessage(products, persona.greetingWord),
      // Di luar jam kerja tetap pesan luar jam kerja, supaya pelanggan tahu kapan dibalas.
      complaintMessage: closed ? undefined : persona.messages.complaint || DEFAULT_COMPLAINT_MESSAGE,
    }),
  );
}

/** "Fudgy Brownies ada, Kak. Harganya dikonfirmasi admin dulu ya, mohon ditunggu sebentar." */
export function askPriceMessage(products: string[], greetingWord: string): string {
  const what = products.length === 1 ? products[0] : products.length ? products.join(' dan ') : 'Produknya';
  const verb = products.length > 1 ? 'tersedia' : 'ada';
  const greet = greetingWord.trim() ? `, ${greetingWord.trim()}` : '';
  return `${what} ${verb}${greet}. Harganya dikonfirmasi admin dulu ya, mohon ditunggu sebentar.`;
}

export const DEFAULT_OUTSIDE_HOURS_MESSAGE =
  'Terima kasih sudah menghubungi kami. Saat ini di luar jam kerja, pesan Anda akan dibalas pada jam kerja berikutnya.';

/**
 * Mode "pesan saja" di luar jam kerja: tanpa memanggil model, pelanggan menerima pesan baku dan chat menunggu staf.
 * Pesan berikutnya tidak dibalas lagi (chat sudah MENUNGGU_STAF), jadi pelanggan tidak menerima pesan berulang.
 */
export function outsideHoursResult(db: Db, now = new Date()): EngineResult | null {
  const store = getStoreInfo(db, now);
  if (store.openNow || store.hours.outsideHours !== 'message') return null;
  return {
    outcome: 'handoff',
    reply: getActivePersona(db).messages.outsideHours || DEFAULT_OUTSIDE_HOURS_MESSAGE,
    reason: 'Pesan masuk di luar jam kerja',
    trace: [],
    attempts: [],
    usage: null,
    model: null,
  };
}
