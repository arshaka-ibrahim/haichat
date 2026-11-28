import { randomInt, timingSafeEqual } from 'node:crypto';

// Tanpa 0/O/1/I supaya tidak tertukar saat dibaca dari log.
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generateSetupCode(): string {
  let code = '';
  for (let i = 0; i < 8; i++) {
    if (i === 4) code += '-';
    code += ALPHABET[randomInt(ALPHABET.length)];
  }
  return code;
}

export function setupCodeMatches(expected: string, given: string): boolean {
  const a = Buffer.from(expected);
  const b = Buffer.from(given);
  return a.length === b.length && timingSafeEqual(a, b);
}
