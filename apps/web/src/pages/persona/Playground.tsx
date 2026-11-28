import type { Persona, PlaygroundMessage, TraceStep } from '@haichat/shared';
import { Database, Loader2, RotateCcw, Send } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'wouter';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ApiRequestError, errorMessage } from '@/lib/api';
import { usePlayground } from '@/lib/persona';
import { cn } from '@/lib/utils';

export interface Bubble extends PlaygroundMessage {
  trace?: TraceStep[];
  meta?: string;
}

const suggestions = ['Kak, kaos polos ukuran XL ada?', 'Celana jogger harganya berapa?', 'Ada diskon nggak kak?'];

/** Uji persona yang sedang diedit tanpa WhatsApp. Jawaban memakai model & data produk sungguhan. */
/** Percakapan disimpan di komponen induk supaya tidak hilang saat persona disimpan. */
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
              text: r.reply,
              trace: r.trace,
              meta: `${r.model}${r.usedFallback ? ' (cadangan)' : ''}${r.usage ? ` · ${r.usage.promptTokens + r.usage.completionTokens} token` : ''}`,
            },
          ]),
        onError: (err) =>
          setError({ message: errorMessage(err), needsModel: err instanceof ApiRequestError && err.status === 409 }),
      },
    );
  }

  return (
    <section aria-label="Playground" className="flex h-full min-h-[28rem] flex-col rounded-xl border bg-card">
      <header className="flex items-center justify-between gap-2 border-b px-4 py-3">
        <div>
          <h2 className="font-semibold">Coba persona</h2>
          <p className="text-xs text-muted-foreground">
            {dirty ? 'Memakai isian yang belum disimpan.' : 'Memakai persona tersimpan.'} Jawaban memakai data produk
            Anda.
          </p>
        </div>
        <Button
          variant="ghost"
          size="icon"
          aria-label="Mulai ulang percakapan"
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
            <p>Tulis pesan seperti pelanggan, atau coba:</p>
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
            <p
              className={cn(
                'max-w-[85%] whitespace-pre-wrap rounded-2xl px-3 py-2 text-sm',
                b.from === 'customer' ? 'rounded-br-sm bg-primary text-primary-foreground' : 'rounded-bl-sm bg-muted',
              )}
            >
              {b.text}
            </p>
            {b.from === 'ai' ? (
              <details className="max-w-[85%] text-xs text-muted-foreground">
                <summary className="cursor-pointer select-none">
                  <Database className="mr-1 inline size-3" />
                  {b.trace?.length ? `Data yang dipakai (${b.trace.length})` : 'Tanpa data produk'} · {b.meta}
                </summary>
                <ul className="mt-1 grid gap-1 pl-4">
                  {b.trace?.map((t, j) => (
                    // biome-ignore lint/suspicious/noArrayIndexKey: urutan jejak tetap.
                    <li key={j}>
                      <code>{t.tool}</code> {t.arguments} → {t.summary}
                    </li>
                  ))}
                </ul>
              </details>
            ) : null}
          </div>
        ))}
        {play.isPending ? (
          <p className="flex items-center gap-2 text-xs text-muted-foreground" role="status">
            <Loader2 className="size-3 animate-spin" /> AI sedang menulis…
          </p>
        ) : null}
        {error ? (
          <div role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm">
            {error.message}{' '}
            {error.needsModel ? (
              <Link href="/model-ai" className="underline">
                Buka Model AI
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
          aria-label="Pesan pelanggan"
          placeholder="Tulis pesan sebagai pelanggan…"
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <Button type="submit" size="icon" aria-label="Kirim" disabled={!text.trim() || play.isPending}>
          <Send />
        </Button>
      </form>
    </section>
  );
}
