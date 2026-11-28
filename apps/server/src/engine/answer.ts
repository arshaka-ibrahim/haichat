import type { Persona } from '@haichat/shared';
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
import { catalogTools, createCatalogExecutor } from './catalog-tools.js';

export const DEFAULT_HANDOFF_MESSAGE = 'Baik, pertanyaannya saya teruskan ke admin ya. Mohon ditunggu sebentar.';

/**
 * Merakit engine dari pengaturan yang tersimpan (persona, info bisnis, katalog, model) lalu menjawab.
 * Dipakai playground dan pemroses WhatsApp, supaya perilaku di keduanya sama persis.
 */
export async function answerWithEngine(
  deps: { db: Db; box: SecretBox; factory: LlmClientFactory },
  input: { history: ChatMessage[]; persona?: Persona },
): Promise<{ result: EngineResult; usedFallback: boolean }> {
  const { db } = deps;
  const persona = input.persona ?? getActivePersona(db);
  const systemPrompt = buildSystemPrompt(persona, getSetting(db, 'business'), new Date());
  return withLlm(db, deps.box, deps.factory, (client) =>
    respond({
      client,
      systemPrompt,
      history: input.history,
      tools: catalogTools,
      executeTool: createCatalogExecutor(db),
      catalogNames: allProductNames(db),
      handedOffMessage: persona.messages.handedOff || DEFAULT_HANDOFF_MESSAGE,
    }),
  );
}
