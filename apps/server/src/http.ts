import type { User } from '@haichat/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { z } from 'zod';

declare module 'fastify' {
  interface FastifyRequest {
    user: User | null;
  }
}

export class HttpError extends Error {
  constructor(
    readonly statusCode: number,
    message: string,
  ) {
    super(message);
  }
}

/** Validasi body dengan skema zod bersama; pesan error pertama dikirim ke pengguna apa adanya. */
export function parseBody<T extends z.ZodType>(schema: T, body: unknown): z.infer<T> {
  const result = schema.safeParse(body);
  if (!result.success) {
    throw new HttpError(400, result.error.issues[0]?.message ?? 'Data tidak valid');
  }
  return result.data;
}

export async function requireUser(req: FastifyRequest, _reply: FastifyReply) {
  if (!req.user) throw new HttpError(401, 'Silakan masuk terlebih dahulu');
}

/** Pemilik & admin boleh mengubah data; agen hanya membaca. */
export async function requireEditor(req: FastifyRequest, _reply: FastifyReply) {
  if (!req.user) throw new HttpError(401, 'Silakan masuk terlebih dahulu');
  if (req.user.role === 'agent') throw new HttpError(403, 'Peran Anda hanya boleh melihat data ini');
}

export async function requireOwner(req: FastifyRequest, _reply: FastifyReply) {
  if (!req.user) throw new HttpError(401, 'Silakan masuk terlebih dahulu');
  if (req.user.role !== 'owner') throw new HttpError(403, 'Hanya pemilik yang boleh mengubah ini');
}
