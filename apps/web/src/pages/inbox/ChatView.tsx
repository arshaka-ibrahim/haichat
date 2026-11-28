import { conversationModeLabels, type InboxMessage, type User } from '@haichat/shared';
import {
  AlertCircle,
  ArrowLeft,
  Bot,
  Check,
  CheckCheck,
  Clock,
  Hand,
  Loader2,
  Send,
  ShieldCheck,
  Undo2,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'wouter';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { errorMessage } from '@/lib/api';
import {
  activityText,
  useAiActivity,
  useConversation,
  useMarkRead,
  useMessages,
  useReturnToAi,
  useStaffReply,
  useTakeOver,
} from '@/lib/inbox';
import { cn } from '@/lib/utils';
import { formatTime, modeTone } from './ConversationList';

const senderLabel: Record<InboxMessage['sender'], string | null> = {
  customer: null,
  ai: 'AI',
  staff: 'Staf',
  phone: 'Dari HP',
  system: 'Pesan otomatis',
};

function StatusIcon({ status }: { status: InboxMessage['status'] }) {
  if (status === 'sending') return <Clock className="size-3" aria-label="Mengirim" />;
  if (status === 'failed') return <AlertCircle className="size-3 text-destructive" aria-label="Gagal terkirim" />;
  if (status === 'sent') return <CheckCheck className="size-3" aria-label="Terkirim" />;
  return <Check className="size-3" aria-label="Diterima" />;
}

function Bubble({ m }: { m: InboxMessage }) {
  const mine = m.direction === 'out';
  const label = senderLabel[m.sender];
  return (
    <div className={cn('flex flex-col gap-1', mine ? 'items-end' : 'items-start')}>
      <div
        className={cn(
          'max-w-[85%] rounded-2xl px-3 py-2 text-sm md:max-w-[70%]',
          mine ? 'rounded-br-sm bg-primary/15' : 'rounded-bl-sm bg-muted',
          m.sender === 'system' && 'border border-dashed',
        )}
      >
        {label ? <p className="mb-0.5 text-[11px] font-medium text-muted-foreground">{label}</p> : null}
        <p className="whitespace-pre-wrap break-words">
          {m.text || (m.type === 'image' ? '[gambar]' : '[pesan jenis lain]')}
        </p>
        <p className="mt-0.5 flex items-center justify-end gap-1 text-[11px] text-muted-foreground">
          {formatTime(m.createdAt)}
          {mine ? <StatusIcon status={m.status} /> : null}
        </p>
      </div>
      {m.trace ? (
        <details className="max-w-[85%] text-xs text-muted-foreground md:max-w-[70%]">
          <summary className="cursor-pointer select-none">
            <ShieldCheck className="mr-1 inline size-3" />
            Jejak AI: {m.trace.trace.length} pencarian data
            {m.trace.attempts.length ? `, ${m.trace.attempts.length} draf ditolak` : ''}
            {m.trace.model ? ` · ${m.trace.model}` : ''}
          </summary>
          <ul className="mt-1 grid gap-1 pl-4">
            {m.trace.trace.map((t, i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: urutan jejak tetap.
              <li key={i}>
                <code>{t.tool}</code> {t.arguments} → {t.summary}
              </li>
            ))}
            {m.trace.attempts.map((a, i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: urutan draf tetap.
              <li key={`a${i}`} className="text-destructive">
                Ditolak: “{a.draft}” ({a.issues.map((x) => x.detail).join('; ')})
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </div>
  );
}

export function ChatView({ id, user }: { id: number; user: User }) {
  const conv = useConversation(id);
  const messages = useMessages(id);
  const activity = useAiActivity(id);
  const takeOver = useTakeOver();
  const giveBack = useReturnToAi();
  const markRead = useMarkRead();
  const reply = useStaffReply();
  const [text, setText] = useState('');
  const [confirmReturn, setConfirmReturn] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  const markReadMutate = markRead.mutate;

  const count = messages.data?.length ?? 0;
  // biome-ignore lint/correctness/useExhaustiveDependencies: gulir ke bawah tiap jumlah pesan atau aktivitas berubah.
  useEffect(() => {
    endRef.current?.scrollIntoView?.({ block: 'end' });
  }, [count, activity]);

  const unread = conv.data?.unreadCount ?? 0;
  useEffect(() => {
    if (unread > 0) markReadMutate({ id });
  }, [id, unread, markReadMutate]);

  if (conv.isPending || messages.isPending) {
    return (
      <div className="grid h-full place-items-center" role="status" aria-label="Memuat chat">
        <Loader2 className="size-5 animate-spin text-muted-foreground" />
      </div>
    );
  }
  if (conv.isError || messages.isError) {
    return <p className="p-4 text-sm text-destructive">{errorMessage(conv.error ?? messages.error)}</p>;
  }

  const c = conv.data;
  const mine = c.mode === 'DITANGANI' && c.assignedUserId === user.id;
  const pending = c.pendingCount;

  function sendReply(e: React.FormEvent) {
    e.preventDefault();
    const t = text.trim();
    if (!t) return;
    reply.mutate({ id, text: t }, { onSuccess: () => setText('') });
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="flex items-center gap-2 border-b px-3 py-2">
        <Button variant="ghost" size="icon" asChild className="md:hidden">
          <Link href="/inbox" aria-label="Kembali ke daftar chat">
            <ArrowLeft />
          </Link>
        </Button>
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold">{c.contactName ?? c.contactHandle}</p>
          <p className="truncate text-xs text-muted-foreground">
            {c.contactName ? `${c.contactHandle} · ` : ''}
            <span className={cn('rounded-full px-1.5 py-0.5 font-medium', modeTone[c.mode])}>
              {conversationModeLabels[c.mode]}
              {c.mode === 'DITANGANI' && c.assignedUserName ? ` · ${c.assignedUserName}` : ''}
            </span>
          </p>
        </div>
        {c.mode === 'AI' ? (
          <Button variant="outline" onClick={() => takeOver.mutate({ id })} disabled={takeOver.isPending}>
            <Hand /> <span className="hidden sm:inline">Ambil alih</span>
          </Button>
        ) : (
          <Button
            variant="outline"
            onClick={() =>
              pending > 0 ? setConfirmReturn(true) : giveBack.mutate({ id, body: { ignorePending: false } })
            }
            disabled={giveBack.isPending}
          >
            <Undo2 /> <span className="hidden sm:inline">Kembalikan ke AI</span>
          </Button>
        )}
      </header>

      {c.handoffReason && c.mode !== 'AI' ? (
        <p className="border-b bg-amber-500/10 px-4 py-2 text-xs">Diteruskan AI karena: {c.handoffReason}</p>
      ) : null}

      {confirmReturn ? (
        <div className="grid gap-2 border-b bg-muted/50 px-4 py-3 text-sm" role="dialog" aria-label="Kembalikan ke AI">
          <p>Ada {pending} pesan pelanggan yang belum dijawab. Apa yang dilakukan AI?</p>
          <div className="flex flex-wrap gap-2">
            <Button
              onClick={() => {
                giveBack.mutate({ id, body: { ignorePending: false } });
                setConfirmReturn(false);
              }}
            >
              Jawab pesan itu
            </Button>
            <Button
              variant="outline"
              onClick={() => {
                giveBack.mutate({ id, body: { ignorePending: true } });
                setConfirmReturn(false);
              }}
            >
              Abaikan, tunggu pesan baru
            </Button>
            <Button variant="ghost" onClick={() => setConfirmReturn(false)}>
              Batal
            </Button>
          </div>
        </div>
      ) : null}

      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4" aria-live="polite">
        {messages.data.map((m) => (
          <Bubble key={m.id} m={m} />
        ))}
        {activity ? (
          <p className="flex items-center gap-1.5 text-xs text-primary" role="status">
            <Bot className="size-3.5" /> {activityText(activity)}
          </p>
        ) : null}
        <div ref={endRef} />
      </div>

      {mine ? (
        <form onSubmit={sendReply} className="flex items-end gap-2 border-t p-3">
          <Textarea
            aria-label="Balasan staf"
            rows={1}
            className="max-h-32 min-h-11"
            placeholder="Tulis balasan…"
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) sendReply(e);
            }}
          />
          <Button type="submit" size="icon" aria-label="Kirim balasan" disabled={reply.isPending || !text.trim()}>
            {reply.isPending ? <Loader2 className="animate-spin" /> : <Send />}
          </Button>
        </form>
      ) : (
        <div className="flex items-center justify-between gap-2 border-t p-3 text-sm text-muted-foreground">
          <span>
            {c.mode === 'AI'
              ? 'AI sedang menangani chat ini.'
              : c.mode === 'DITANGANI'
                ? `Ditangani ${c.assignedUserName ?? 'staf lain'}.`
                : 'Ambil alih untuk membalas.'}
          </span>
          <Button onClick={() => takeOver.mutate({ id })} disabled={takeOver.isPending}>
            <Hand /> Balas
          </Button>
        </div>
      )}
    </div>
  );
}
