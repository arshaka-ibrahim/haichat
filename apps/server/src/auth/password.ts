import { argon2, randomBytes, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const argon2Async = promisify(argon2);

// Parameter minimum OWASP untuk argon2id: memori 19 MiB, 2 iterasi, 1 jalur.
const PARAMS = { memory: 19456, passes: 2, parallelism: 1, tagLength: 32 };

async function derive(password: string, salt: Buffer, p: typeof PARAMS) {
  return argon2Async('argon2id', { message: password, nonce: salt, ...p });
}

/** Hasil berformat PHC: $argon2id$v=19$m=..,t=..,p=..$salt$hash (base64 tanpa padding). */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const hash = await derive(password, salt, PARAMS);
  const b64 = (b: Buffer) => b.toString('base64').replace(/=+$/, '');
  return `$argon2id$v=19$m=${PARAMS.memory},t=${PARAMS.passes},p=${PARAMS.parallelism}$${b64(salt)}$${b64(hash)}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const match = /^\$argon2id\$v=19\$m=(\d+),t=(\d+),p=(\d+)\$([^$]+)\$([^$]+)$/.exec(stored);
  if (!match) return false;
  const [, m, t, p, saltB64, hashB64] = match as unknown as [string, string, string, string, string, string];
  const expected = Buffer.from(hashB64, 'base64');
  const actual = await derive(password, Buffer.from(saltB64, 'base64'), {
    memory: Number(m),
    passes: Number(t),
    parallelism: Number(p),
    tagLength: expected.length,
  });
  return timingSafeEqual(actual, expected);
}

/** Hash tiruan untuk menyamakan waktu respons saat email tidak terdaftar. */
export const dummyPasswordHash = hashPassword(randomBytes(16).toString('hex'));
