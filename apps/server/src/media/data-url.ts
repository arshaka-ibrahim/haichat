/** "data:image/png;base64,AAAA" → jenis & isi. Bentuknya sudah dicek skema zod sebelum sampai sini. */
export function parseDataUrl(url: string): { mimeType: string; bytes: Uint8Array } {
  const comma = url.indexOf(',');
  const head = url.slice(0, comma);
  return {
    mimeType: head.slice(5, head.indexOf(';')),
    bytes: new Uint8Array(Buffer.from(url.slice(comma + 1), 'base64')),
  };
}
