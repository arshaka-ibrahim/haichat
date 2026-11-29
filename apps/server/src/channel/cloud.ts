import { type CloudInbound, describeGraphError, parseCloudWebhook, toWaId } from './cloud-map.js';
import type { ChannelController, ChannelStatus, InboundMessage } from './types.js';

export interface CloudConfig {
  phoneNumberId: string;
  apiVersion: string;
  accessToken: string;
}

export interface CloudChannelOptions {
  /** Dibaca setiap kali dipakai, supaya pengaturan baru langsung berlaku. null = belum diatur. */
  config: () => CloudConfig | null;
  onMessage: (m: InboundMessage) => Promise<void> | void;
  onStatus?: (s: ChannelStatus) => void;
  fetch?: typeof fetch;
  baseUrl?: string;
}

/**
 * WhatsApp Cloud API resmi (ADR 0009). Pesan masuk datang lewat webhook (dipanggil rute HTTP), pesan keluar lewat
 * Graph API. Tidak ada QR: "tersambung" berarti token & phone number ID berhasil diperiksa ke Meta.
 */
export class CloudChannel implements ChannelController {
  private current: ChannelStatus = { state: 'disconnected' };
  private lastInbound: Date | null = null;
  private readonly doFetch: typeof fetch;
  private readonly base: string;

  constructor(private readonly opts: CloudChannelOptions) {
    this.doFetch = opts.fetch ?? fetch;
    this.base = opts.baseUrl ?? 'https://graph.facebook.com';
  }

  hasSession(): boolean {
    return this.opts.config() !== null;
  }

  status(): ChannelStatus {
    return this.current;
  }

  lastInboundAt(): Date | null {
    return this.lastInbound;
  }

  async start(): Promise<void> {
    const cfg = this.requireConfig();
    this.setStatus({ state: 'connecting' });
    try {
      const info = (await this.graph(cfg, `/${cfg.phoneNumberId}?fields=display_phone_number,verified_name`)) as {
        display_phone_number?: string;
      };
      this.setStatus({ state: 'connected', phone: info.display_phone_number?.replace(/[^\d]/g, '') });
    } catch (err) {
      this.setStatus({ state: 'disconnected' });
      throw err;
    }
  }

  async stop(): Promise<void> {
    this.setStatus({ state: 'disconnected' });
  }

  /** Cloud API tidak punya sesi perangkat; memutus = berhenti memakai kanal ini. Pengaturan dihapus oleh pemanggil. */
  async logout(): Promise<void> {
    await this.stop();
  }

  /** Dipanggil rute webhook setelah tanda tangan diperiksa. */
  async receive(body: unknown): Promise<number> {
    const messages = parseCloudWebhook(body);
    for (const m of messages) {
      this.lastInbound = new Date();
      await this.opts.onMessage(this.toInbound(m));
    }
    return messages.length;
  }

  async sendText(chatId: string, text: string): Promise<void> {
    const cfg = this.requireConfig();
    await this.graph(cfg, `/${cfg.phoneNumberId}/messages`, {
      messaging_product: 'whatsapp',
      to: toWaId(chatId),
      type: 'text',
      text: { body: text, preview_url: false },
    });
  }

  async sendImage(chatId: string, image: { bytes: Uint8Array; mimeType: string; caption: string }): Promise<void> {
    const cfg = this.requireConfig();
    const form = new FormData();
    form.append('messaging_product', 'whatsapp');
    form.append('type', image.mimeType);
    form.append(
      'file',
      new Blob([Buffer.from(image.bytes)], { type: image.mimeType }),
      `foto.${image.mimeType.split('/')[1]}`,
    );
    const uploaded = (await this.graph(cfg, `/${cfg.phoneNumberId}/media`, form)) as { id?: string };
    if (!uploaded.id) throw new Error('Meta tidak mengembalikan id gambar');
    await this.graph(cfg, `/${cfg.phoneNumberId}/messages`, {
      messaging_product: 'whatsapp',
      to: toWaId(chatId),
      type: 'image',
      image: { id: uploaded.id, ...(image.caption ? { caption: image.caption } : {}) },
    });
  }

  async markRead(_chatId: string, messageIds: string[]): Promise<void> {
    const cfg = this.opts.config();
    if (!cfg) return;
    for (const id of messageIds) {
      await this.graph(cfg, `/${cfg.phoneNumberId}/messages`, {
        messaging_product: 'whatsapp',
        status: 'read',
        message_id: id,
      });
    }
  }

  /** Cloud API tidak punya indikator mengetik yang terpisah dari tanda baca. */
  async setTyping(): Promise<void> {}

  private toInbound(m: CloudInbound): InboundMessage {
    const { mediaId, mimeType, ...rest } = m;
    return {
      ...rest,
      fromMe: false,
      ...(mediaId ? { media: { mimeType: mimeType ?? 'image/jpeg', download: () => this.download(mediaId) } } : {}),
    };
  }

  private async download(mediaId: string): Promise<Uint8Array> {
    const cfg = this.requireConfig();
    const meta = (await this.graph(cfg, `/${mediaId}`)) as { url?: string };
    if (!meta.url) throw new Error('Meta tidak memberi alamat gambar');
    const res = await this.doFetch(meta.url, { headers: { authorization: `Bearer ${cfg.accessToken}` } });
    if (!res.ok) throw new Error(`Gambar gagal diunduh (HTTP ${res.status})`);
    return new Uint8Array(await res.arrayBuffer());
  }

  private async graph(cfg: CloudConfig, path: string, body?: unknown): Promise<unknown> {
    const isForm = body instanceof FormData;
    const res = await this.doFetch(`${this.base}/${cfg.apiVersion}${path}`, {
      method: body === undefined ? 'GET' : 'POST',
      headers: {
        authorization: `Bearer ${cfg.accessToken}`,
        ...(body !== undefined && !isForm ? { 'content-type': 'application/json' } : {}),
      },
      body: body === undefined ? undefined : isForm ? body : JSON.stringify(body),
      signal: AbortSignal.timeout(30_000),
    });
    const json = await res.json().catch(() => null);
    if (!res.ok) throw new Error(describeGraphError(res.status, json));
    return json;
  }

  private requireConfig(): CloudConfig {
    const cfg = this.opts.config();
    if (!cfg) throw new Error('WhatsApp Cloud API belum diatur');
    return cfg;
  }

  private setStatus(s: ChannelStatus) {
    this.current = s;
    this.opts.onStatus?.(s);
  }
}
