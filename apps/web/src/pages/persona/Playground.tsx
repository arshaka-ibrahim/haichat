import type { Persona, PlaygroundMessage, PlaygroundResponse, TraceStep } from '@haichat/shared';
import { Database, Loader2, RotateCcw, Send, ShieldCheck, UserRound } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'wouter';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { t } from '@/i18n';
import { ApiRequestError, errorMessage } from '@/lib/api';
import { usePlayground } from '@/lib/persona';
import { cn } from '@/lib/utils';

export interface Bubble extends PlaygroundMessage {
  /** Balasan AI dipecah seperti yang akan terkirim di WhatsApp. */
  parts?: string[];
  images?: string[];
  trace?: TraceStep[];
  attempts?: PlaygroundResponse['attempts'];
  handoffReason?: string | null;
  meta?: string;
}

const suggestions = ['Kak, kaos polos ukuran XL ada?', 'Celana jogger harganya berapa?', 'Ada diskon nggak kak?'];

/**
 * Uji persona yang sedang diedit tanpa WhatsApp. Jawaban memakai model & data produk sungguhan.
 * Percakapan disimpan di komponen induk supaya tidak hilang saat persona disimpan. */
export function Playground({
  persona,
  dirty,
  conversation,
}: {
  persona: Persona;
  dirty: boolean;
  conversation: [Bubble[], React.Dispatch<React.SetStateAction<Bubble[]>>];
}) {
  const [bubbles, setBubbles] = conversation;
  const [text, setText] = useState('');
  const [error, setError] = useState<{ message: string; needsModel: boolean }>();
  const play = usePlayground();
  const endRef = useRef<HTMLDivElement>(null);

  // biome-ignore lint/correctness/useExhaustiveDependencies: sengaja dipicu tiap ada pesan baru atau status menulis.
  useEffect(() => {
    endRef.current?.scrollIntoView?.({ block: 'end' });
  }, [bubbles, play.isPending]);

  function send(message: string) {
    const trimmed = message.trim();
    if (!trimmed || play.isPending) return;
    const next: Bubble[] = [...bubbles, { from: 'customer', text: trimmed }];
    setBubbles(next);
    setText('');
    setError(undefined);
    play.mutate(
      { messages: next.map(({ from, text }) => ({ from, text })), persona },
      {
        onSuccess: (r) =>
          setBubbles((b) => [
            ...b,
            {
              from: 'ai',
              text: r.bubbles.map((x) => x.text).join('\n\n'),
              parts: r.bubbles.map((x) => x.text),
              images: r.images,
              trace: r.trace,
              attempts: r.attempts,
              handoffReason: r.handoffReason,
              meta: `${r.model ?? t('tanpa model')}${r.usedFallback ? ` (${t('cadangan')})` : ''}${r.usage ? ` · ${r.usage.promptTokens + r.usage.completionTokens} token` : ''}`,
            },
          ]),
        onError: (err) =>
          setError({ message: errorMessage(err), needsModel: err instanceof ApiRequestError && err.status === 409 }),
      },
    );
  }

  return (
    <section aria-label={t('Playground')} className="flex h-full min-h-[28rem] flex-col rounded-xl border bg-card">
      <header className="flex items-center justify-between gap-2 border-b px-4 py-3">
        <div>
          <h2 className="font-semibold">{t('Coba persona')}</h2>
          <p className="text-xs text-muted-foreground">
            {dirty ? t('Memakai isian yang belum disimpan.') : t('Memakai persona tersimpan.')}{' '}
            {t('Jawaban memakai data produk Anda.')}
          </p>
        </div>
        <Button
          variant="ghost"
          size="icon"
          aria-label={t('Mulai ulang percakapan')}
          onClick={() => {
            setBubbles([]);
            setError(undefined);
          }}
        >
          <RotateCcw />
        </Button>
      </header>

      <div className="flex-1 space-y-3 overflow-y-auto p-4" aria-live="polite">
        {bubbles.length === 0 ? (
          <div className="grid gap-2 text-sm text-muted-foreground">
            <p>{t('Tulis pesan seperti pelanggan, atau coba:')}</p>
            {suggestions.map((s) => (
              <button
                key={s}
                type="button"
                className="min-h-11 rounded-lg border px-3 py-2 text-left hover:bg-muted"
                onClick={() => send(s)}
              >
                {s}
              </button>
            ))}
          </div>
        ) : null}
        {bubbles.map((b, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: percakapan hanya bertambah di akhir.
          <div key={i} className={cn('flex flex-col gap-1', b.from === 'customer' ? 'items-end' : 'items-start')}>
            {(b.parts ?? [b.text]).map((part, k) => (
              <p
                // biome-ignore lint/suspicious/noArrayIndexKey: bubble satu balasan tidak berubah urutan.
                key={k}
                className={cn(
                  'max-w-[85%] whitespace-pre-wrap rounded-2xl px-3 py-2 text-sm',
                  b.from === 'customer' ? 'rounded-br-sm bg-primary text-primary-foreground' : 'rounded-bl-sm bg-muted',
                )}
              >
                {part}
              </p>
            ))}
            {b.images?.map((name) => (
              <img
                key={name}
                src={`/api/media/${name}`}
                alt={t('Foto produk yang dikirim AI')}
                className="max-h-56 max-w-[70%] rounded-2xl rounded-bl-sm border object-cover"
              />
            ))}
            {b.handoffReason ? (
              <p className="flex max-w-[85%] items-start gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs">
                <UserRound className="mt-0.5 size-3.5 shrink-0" />
                <span>
                  {t('Chat diteruskan ke admin, AI berhenti di chat ini. Alasan: {alasan}', {
                    alasan: b.handoffReason,
                  })}
                </span>
              </p>
            ) : null}
            {b.attempts?.length ? (
              <details className="max-w-[85%] text-xs text-muted-foreground">
                <summary className="cursor-pointer select-none">
                  <ShieldCheck className="mr-1 inline size-3 text-primary" />
                  {t('Pemeriksa menolak {jumlah} draf', { jumlah: b.attempts.length })}
                </summary>
                <ul className="mt-1 grid gap-2 pl-4">
                  {b.attempts.map((a, j) => (
                    // biome-ignore lint/suspicious/noArrayIndexKey: urutan draf tetap.
                    <li key={j}>
                      <p className="line-through">{a.draft}</p>
                      <p className="text-destructive">{a.issues.map((x) => x.detail).join('; ')}</p>
                    </li>
                  ))}
                </ul>
              </details>
            ) : null}
            {b.from === 'ai' ? (
              <details className="max-w-[85%] text-xs text-muted-foreground">
                <summary className="cursor-pointer select-none">
                  <Database className="mr-1 inline size-3" />
                  {b.trace?.length
                    ? t('Data yang dipakai ({jumlah})', { jumlah: b.trace.length })
                    : t('Tanpa data produk')}{' '}
                  · {b.meta}
                </summary>
                <ul className="mt-1 grid gap-1 pl-4">
                  {b.trace?.map((step, j) => (
                    // biome-ignore lint/suspicious/noArrayIndexKey: urutan jejak tetap.
                    <li key={j}>
                      <code>{step.tool}</code> {step.arguments} → {step.summary}
                    </li>
                  ))}
                </ul>
              </details>
            ) : null}
          </div>
        ))}
        {play.isPending ? (
          <p className="flex items-center gap-2 text-xs text-muted-foreground" role="status">
            <Loader2 className="size-3 animate-spin" /> {t('AI sedang menulis…')}
          </p>
        ) : null}
        {error ? (
          <div role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm">
            {error.message}{' '}
            {error.needsModel ? (
              <Link href="/model-ai" className="underline">
                {t('Buka Model AI')}
              </Link>
            ) : null}
          </div>
        ) : null}
        <div ref={endRef} />
      </div>

      <form
        className="flex gap-2 border-t p-3"
        onSubmit={(e) => {
          e.preventDefault();
          send(text);
        }}
      >
        <Input
          aria-label={t('Pesan pelanggan')}
          placeholder={t('Tulis pesan sebagai pelanggan…')}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <Button type="submit" size="icon" aria-label={t('Kirim')} disabled={!text.trim() || play.isPending}>
          <Send />
        </Button>
      </form>
    </section>
  );
}
