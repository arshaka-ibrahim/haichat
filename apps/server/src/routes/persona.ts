import {
  type PersonaState,
  type PersonaVersion,
  type PlaygroundResponse,
  personaSchema,
  playgroundRequestSchema,
} from '@haichat/shared';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Db } from '../db/client.js';
import { respond } from '../domain/respond.js';
import { buildSystemPrompt } from '../domain/system-prompt.js';
import { catalogTools, createCatalogExecutor } from '../engine/catalog-tools.js';
import { HttpError, parseBody, requireEditor } from '../http.js';
import type { LlmClientFactory } from '../llm/connections.js';
import { withLlm } from '../llm/runtime.js';
import { describeLlmError, LlmError } from '../llm/types.js';
import { getActivePersona, getPersonaState, restorePersona, savePersona } from '../persona/repo.js';
import { allProductNames } from '../products/repo.js';
import type { SecretBox } from '../secrets.js';
import { getSetting } from '../settings.js';

const DEFAULT_HANDOFF_MESSAGE = 'Baik, pertanyaannya saya teruskan ke admin ya. Mohon ditunggu sebentar.';

const previewSchema = z.object({ persona: personaSchema.optional() });

export function personaRoutes(app: FastifyInstance, db: Db, box: SecretBox, factory: LlmClientFactory) {
  const editor = { preHandler: requireEditor };

  app.get('/api/persona', editor, async (): Promise<PersonaState> => getPersonaState(db));

  app.put('/api/persona', editor, async (req): Promise<PersonaVersion> => {
    return savePersona(db, parseBody(personaSchema, req.body), req.user?.name ?? null);
  });

  app.post('/api/persona/restore/:id', editor, async (req): Promise<PersonaVersion> => {
    const id = z.coerce
      .number()
      .int()
      .positive()
      .safeParse((req.params as { id: string }).id);
    if (!id.success) throw new HttpError(404, 'Versi persona tidak ditemukan');
    return restorePersona(db, id.data, req.user?.name ?? null);
  });

  app.post('/api/persona/preview', editor, async (req) => {
    const { persona } = parseBody(previewSchema, req.body ?? {});
    return { prompt: buildSystemPrompt(persona ?? getActivePersona(db), getSetting(db, 'business'), new Date()) };
  });

  // Playground memakai model sungguhan (berbayar): dibatasi.
  app.post(
    '/api/playground',
    { ...editor, config: { rateLimit: { max: 30, timeWindow: '1 minute' } } },
    async (req): Promise<PlaygroundResponse> => {
      const body = parseBody(playgroundRequestSchema, req.body);
      if (body.messages.at(-1)?.from !== 'customer') throw new HttpError(400, 'Pesan terakhir harus dari pelanggan');
      const persona = body.persona ?? getActivePersona(db);
      const systemPrompt = buildSystemPrompt(persona, getSetting(db, 'business'), new Date());
      const history = body.messages.map((m) =>
        m.from === 'customer'
          ? { role: 'user' as const, content: m.text }
          : { role: 'assistant' as const, content: m.text },
      );
      try {
        const { result, usedFallback } = await withLlm(db, box, factory, (client) =>
          respond({
            client,
            systemPrompt,
            history,
            tools: catalogTools,
            executeTool: createCatalogExecutor(db),
            catalogNames: allProductNames(db),
            handedOffMessage: persona.messages.handedOff || DEFAULT_HANDOFF_MESSAGE,
          }),
        );
        return {
          outcome: result.outcome,
          bubbles: result.outcome === 'reply' ? result.bubbles : [{ text: result.reply, typingMs: 1_000 }],
          handoffReason: result.outcome === 'handoff' ? result.reason : null,
          attempts: result.attempts,
          trace: result.trace,
          model: result.model,
          usedFallback,
          usage: result.usage,
        };
      } catch (err) {
        if (err instanceof LlmError) throw new HttpError(502, describeLlmError(err));
        throw err;
      }
    },
  );
}
