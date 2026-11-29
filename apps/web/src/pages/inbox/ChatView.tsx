import {
  conversationModeLabels,
  fillQuickReply,
  formatOrderNumber,
  formatRupiah,
  type InboxMessage,
  matchQuickReplies,
  type QuickReply,
  quickReplyQuery,
  type User,
} from '@haichat/shared';
import {
  AlertCircle,
  ArrowLeft,
  Bot,
  Check,
  CheckCheck,
  Clock,
  Hand,
  ImagePlus,
  Loader2,
  Plus,
  Send,
  ShieldCheck,
  ShoppingBag,
  Undo2,
  UserRound,
  X,
  Zap,
} from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Link } from 'wouter';
import { ContactForm } from '@/components/ContactForm';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { t } from '@/i18n';
import { errorMessage } from '@/lib/api';
import { useContact, useQuickReplies } from '@/lib/contacts';
import {
  activityText,
  useAiActivity,
  useConversation,
  useMarkRead,
  useMessages,
  useReturnToAi,
  useStaffImageReply,
  useStaffReply,
  useTakeOver,
} from '@/lib/inbox';
import { useOrderSettings, useOrders } from '@/lib/orders';
import { cn } from '@/lib/utils';
import { OrderForm } from '../orders/OrderForm';
import { StatusBadge } from '../orders/OrdersPage';
import { formatTime, modeTone } from './ConversationList';

const senderLabel: Record<InboxMessage['sender'], string | null> = {
  customer: null,
  ai: 'AI',
  staff: t('Staf'),
  phone: t('Dari HP'),
  system: t('Pesan otomatis'),
};

function StatusIcon({ status }: { status: InboxMessage['status'] }) {
  if (status === 'sending') return <Clock className="size-3" aria-label={t('Mengirim')} />;
  if (status === 'failed') return <AlertCircle className="size-3 text-destructive" aria-label={t('Gagal terkirim')} />;
  if (status === 'sent') return <CheckCheck className="size-3" aria-label={t('Terkirim')} />;
  return <Check className="size-3" aria-label={t('Diterima')} />;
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
        {m.mediaUrl ? (
          <a href={m.mediaUrl} target="_blank" rel="noreferrer" className="mb-1 block">
            <img
              src={m.mediaUrl}
              alt={m.text ? t('Gambar: {keterangan}', { keterangan: m.text }) : t('Gambar dari pelanggan')}
              loading="lazy"
              className="max-h-64 w-auto max-w-full rounded-lg object-contain"
            />
          </a>
        ) : null}
        {m.text || !m.mediaUrl ? (
          <p className="whitespace-pre-wrap break-words">
            {m.text || (m.type === 'image' ? t('[gambar tidak bisa diunduh]') : t('[pesan jenis lain]'))}
          </p>
        ) : null}
        <p className="mt-0.5 flex items-center justify-end gap-1 text-[11px] text-muted-foreground">
          {formatTime(m.createdAt)}
          {mine ? <StatusIcon status={m.status} /> : null}
        </p>
      </div>
      {m.trace ? (
        <details className="max-w-[85%] text-xs text-muted-foreground md:max-w-[70%]">
          <summary className="cursor-pointer select-none">
            <ShieldCheck className="mr-1 inline size-3" />
            {t('Jejak AI: {jumlah} pencarian data', { jumlah: m.trace.trace.length })}
            {m.trace.attempts.length ? t(', {jumlah} draf ditolak', { jumlah: m.trace.attempts.length }) : ''}
            {m.trace.model ? ` · ${m.trace.model}` : ''}
          </summary>
          <ul className="mt-1 grid gap-1 pl-4">
            {m.trace.trace.map((step, i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: urutan jejak tetap.
              <li key={i}>
                <code>{step.tool}</code> {step.arguments} → {step.summary}
              </li>
            ))}
            {m.trace.attempts.map((a, i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: urutan draf tetap.
              <li key={`a${i}`} className="text-destructive">
                {t('Ditolak: “{draf}” ({alasan})', { draf: a.draft, alasan: a.issues.map((x) => x.detail).join('; ') })}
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
  const replyImage = useStaffImageReply();
  const [image, setImage] = useState<string>();
  const [text, setText] = useState('');
  const [confirmReturn, setConfirmReturn] = useState(false);
  const [panel, setPanel] = useState<'contact' | 'order' | null>(null);
  const ordersOn = useOrderSettings().data?.enabled;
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
      <div className="grid h-full place-items-center" role="status" aria-label={t('Memuat chat')}>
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
    if (image) {
      // Teks yang sedang diketik ikut sebagai keterangan gambar.
      replyImage.mutate(
        { id, image, caption: t },
        {
          onSuccess: () => {
            setImage(undefined);
            setText('');
          },
        },
      );
      return;
    }
    if (!t) return;
    reply.mutate({ id, text: t }, { onSuccess: () => setText('') });
  }

  return (
    <div className="flex h-full min-h-0">
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center gap-2 border-b px-3 py-2">
          <Button variant="ghost" size="icon" asChild className="md:hidden">
            <Link href="/inbox" aria-label={t('Kembali ke daftar chat')}>
              <ArrowLeft />
            </Link>
          </Button>
          <div className="min-w-0 flex-1">
            <p className="truncate font-semibold">{c.contactName ?? c.contactHandle}</p>
            <p className="truncate text-xs text-muted-foreground">
              {c.contactName ? `${c.contactHandle} · ` : ''}
              <span className={cn('rounded-full px-1.5 py-0.5 font-medium', modeTone[c.mode])}>
                {t(conversationModeLabels[c.mode])}
                {c.mode === 'DITANGANI' && c.assignedUserName ? ` · ${c.assignedUserName}` : ''}
              </span>
            </p>
          </div>
          <Button
            variant="ghost"
            size="icon"
            aria-label={t('Info kontak')}
            aria-pressed={panel === 'contact'}
            onClick={() => setPanel((v) => (v === 'contact' ? null : 'contact'))}
          >
            <UserRound />
          </Button>
          {ordersOn ? (
            <Button
              variant="ghost"
              size="icon"
              aria-label={t('Pesanan')}
              aria-pressed={panel === 'order'}
              onClick={() => setPanel((v) => (v === 'order' ? null : 'order'))}
            >
              <ShoppingBag />
            </Button>
          ) : null}
          {c.mode === 'AI' ? (
            <Button variant="outline" onClick={() => takeOver.mutate({ id })} disabled={takeOver.isPending}>
              <Hand /> <span className="hidden sm:inline">{t('Ambil alih')}</span>
            </Button>
          ) : (
            <Button
              variant="outline"
              onClick={() =>
                pending > 0 ? setConfirmReturn(true) : giveBack.mutate({ id, body: { ignorePending: false } })
              }
              disabled={giveBack.isPending}
            >
              <Undo2 /> <span className="hidden sm:inline">{t('Kembalikan ke AI')}</span>
            </Button>
          )}
        </header>

        {c.handoffReason && c.mode !== 'AI' ? (
          <p className="border-b bg-amber-500/10 px-4 py-2 text-xs">
            {t('Diteruskan AI karena: {alasan}', { alasan: c.handoffReason })}
          </p>
        ) : null}

        {confirmReturn ? (
          <div
            className="grid gap-2 border-b bg-muted/50 px-4 py-3 text-sm"
            role="dialog"
            aria-label={t('Kembalikan ke AI')}
          >
            <p>{t('Ada {jumlah} pesan pelanggan yang belum dijawab. Apa yang dilakukan AI?', { jumlah: pending })}</p>
            <div className="flex flex-wrap gap-2">
              <Button
                onClick={() => {
                  giveBack.mutate({ id, body: { ignorePending: false } });
                  setConfirmReturn(false);
                }}
              >
                {t('Jawab pesan itu')}
              </Button>
              <Button
                variant="outline"
                onClick={() => {
                  giveBack.mutate({ id, body: { ignorePending: true } });
                  setConfirmReturn(false);
                }}
              >
                {t('Abaikan, tunggu pesan baru')}
              </Button>
              <Button variant="ghost" onClick={() => setConfirmReturn(false)}>
                {t('Batal')}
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
          <Composer
            text={text}
            setText={setText}
            customerName={c.contactName}
            pending={reply.isPending || replyImage.isPending}
            image={image}
            setImage={setImage}
            onSubmit={sendReply}
          />
        ) : (
          <div className="flex items-center justify-between gap-2 border-t p-3 text-sm text-muted-foreground">
            <span>
              {c.mode === 'AI'
                ? t('AI sedang menangani chat ini.')
                : c.mode === 'DITANGANI'
                  ? t('Ditangani {nama}.', { nama: c.assignedUserName ?? t('staf lain') })
                  : t('Ambil alih untuk membalas.')}
            </span>
            <Button onClick={() => takeOver.mutate({ id })} disabled={takeOver.isPending}>
              <Hand /> {t('Balas')}
            </Button>
          </div>
        )}
      </div>
      {panel === 'contact' ? <ContactPanel contactId={c.contactId} onClose={() => setPanel(null)} /> : null}
      {panel === 'order' ? (
        <OrderPanel conversationId={c.id} customerName={c.contactName} onClose={() => setPanel(null)} />
      ) : null}
    </div>
  );
}

/** HP: lembar dari bawah. Tablet: laci dari kanan. Layar lebar: kolom tetap di kanan chat. */
/** HP: lembar dari bawah. Tablet: laci dari kanan. Layar lebar: kolom tetap di kanan chat. */
function SidePanel({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-30 isolate flex flex-col justify-end bg-black/40 md:flex-row xl:static xl:z-auto xl:w-80 xl:shrink-0 xl:border-l xl:bg-transparent">
      <button
        type="button"
        tabIndex={-1}
        aria-label={t('Tutup panel')}
        className="absolute inset-0 -z-10 xl:hidden"
        onClick={onClose}
      />
      <section
        aria-label={title}
        className="max-h-[85dvh] overflow-y-auto rounded-t-2xl bg-card p-4 md:h-full md:max-h-none md:w-96 md:rounded-none xl:w-full"
      >
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 className="font-semibold">{title}</h2>
          <Button variant="ghost" size="icon" aria-label={t('Tutup')} onClick={onClose}>
            <X />
          </Button>
        </div>
        {children}
      </section>
    </div>
  );
}

function ContactPanel({ contactId, onClose }: { contactId: number; onClose: () => void }) {
  const contact = useContact(contactId);
  return (
    <SidePanel title={t('Info kontak')} onClose={onClose}>
      {contact.isPending ? (
        <Loader2 className="size-5 animate-spin text-muted-foreground" />
      ) : contact.isError ? (
        <p className="text-sm text-destructive">{errorMessage(contact.error)}</p>
      ) : (
        <div className="grid gap-4">
          <p className="text-sm text-muted-foreground">{contact.data.handle}</p>
          <ContactForm key={contact.data.id} contact={contact.data} />
          <Link href={`/kontak/${contact.data.id}`} className="text-sm text-primary underline-offset-4 hover:underline">
            {t('Buka di halaman Kontak')}
          </Link>
        </div>
      )}
    </SidePanel>
  );
}

/** Pesanan untuk chat ini: daftar yang sudah ada, dan formulir pesanan baru. */
function OrderPanel({
  conversationId,
  customerName,
  onClose,
}: {
  conversationId: number;
  customerName: string | null;
  onClose: () => void;
}) {
  const orders = useOrders(null, conversationId);
  const [creating, setCreating] = useState(false);
  return (
    <SidePanel title={t('Pesanan')} onClose={onClose}>
      <div className="grid gap-4">
        {orders.data?.length ? (
          <ul className="grid gap-2">
            {orders.data.map((o) => (
              <li key={o.id}>
                <Link
                  href={`/pesanan/${o.id}`}
                  className="flex items-center justify-between gap-2 rounded-lg border p-3 text-sm hover:bg-muted/50"
                >
                  <span>{formatOrderNumber(o.id)}</span>
                  <StatusBadge status={o.status} />
                  <span className="tabular-nums">{formatRupiah(o.total ?? o.subtotal)}</span>
                </Link>
              </li>
            ))}
          </ul>
        ) : null}
        {creating ? (
          <OrderForm
            conversationId={conversationId}
            defaultName={customerName ?? ''}
            onCreated={() => setCreating(false)}
            onCancel={() => setCreating(false)}
          />
        ) : (
          <Button onClick={() => setCreating(true)} className="justify-self-start">
            <Plus /> {t('Buat pesanan')}
          </Button>
        )}
      </div>
    </SidePanel>
  );
}

/** Kolom balasan staf. Ketik "/" untuk memilih balasan cepat. */
function Composer({
  text,
  setText,
  customerName,
  pending,
  image,
  setImage,
  onSubmit,
}: {
  text: string;
  setText: (t: string) => void;
  customerName: string | null;
  pending: boolean;
  image: string | undefined;
  setImage: (v: string | undefined) => void;
  onSubmit: (e: React.FormEvent) => void;
}) {
  const listId = useId();
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const replies = useQuickReplies();
  const [active, setActive] = useState(0);
  const [dismissed, setDismissed] = useState(false);
  const query = quickReplyQuery(text);
  const open = query !== null && !dismissed;
  const matches: QuickReply[] = open ? matchQuickReplies(replies.data ?? [], query) : [];
  const current = Math.min(active, Math.max(matches.length - 1, 0));
  const hasList = open && matches.length > 0;

  function change(value: string) {
    setText(value);
    setActive(0);
    setDismissed(false);
  }

  function pick(r: QuickReply) {
    setText(fillQuickReply(r.text, { name: customerName }));
    setDismissed(true);
    inputRef.current?.focus();
  }

  return (
    <form onSubmit={onSubmit} className="relative flex items-end gap-2 border-t p-3">
      {image ? (
        <div className="absolute bottom-full left-3 mb-2 rounded-xl border bg-popover p-2 shadow-lg">
          <img
            src={image}
            alt={t('Gambar yang akan dikirim')}
            className="max-h-40 max-w-60 rounded-md object-contain"
          />
          <button
            type="button"
            aria-label={t('Batalkan gambar')}
            className="absolute -top-3 -right-3 grid size-9 place-items-center rounded-full border bg-card"
            onClick={() => setImage(undefined)}
          >
            <X className="size-4" />
          </button>
        </div>
      ) : null}
      {open ? (
        <div className="absolute inset-x-3 bottom-full mb-2 overflow-hidden rounded-xl border bg-popover shadow-lg">
          {replies.isPending ? (
            <p className="p-3 text-sm text-muted-foreground">{t('Memuat balasan cepat…')}</p>
          ) : matches.length === 0 ? (
            <p className="p-3 text-sm text-muted-foreground">
              {replies.data?.length
                ? t('Tidak ada balasan cepat yang cocok.')
                : t('Belum ada balasan cepat. Pemilik atau admin bisa menambahkannya di menu Balasan cepat.')}
            </p>
          ) : (
            <div
              id={listId}
              role="listbox"
              aria-label={t('Pilihan balasan cepat')}
              className="max-h-64 overflow-y-auto"
            >
              {matches.map((r, i) => (
                <div
                  key={r.id}
                  id={`${listId}-${r.id}`}
                  role="option"
                  tabIndex={-1}
                  aria-selected={i === current}
                  className={cn('grid min-h-11 cursor-pointer gap-0.5 px-3 py-2', i === current && 'bg-muted')}
                  onMouseDown={(e) => {
                    // Cegah textarea kehilangan fokus sebelum pilihan diterapkan.
                    e.preventDefault();
                    pick(r);
                  }}
                  onMouseEnter={() => setActive(i)}
                >
                  <code className="text-sm font-medium">/{r.shortcut}</code>
                  <span className="truncate text-xs text-muted-foreground">{r.text}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : null}
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label={t('Balasan cepat')}
        onClick={() => {
          change('/');
          inputRef.current?.focus();
        }}
      >
        <Zap />
      </Button>
      <label className="grid size-11 shrink-0 cursor-pointer place-items-center rounded-md hover:bg-accent">
        <ImagePlus className="size-4" />
        <span className="sr-only">{t('Lampirkan gambar')}</span>
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="sr-only"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (!file) return;
            if (file.size > 5 * 1024 * 1024) {
              toast.error(t('Gambar maksimal 5 MB'));
              return;
            }
            const reader = new FileReader();
            reader.onload = () => setImage(String(reader.result));
            reader.readAsDataURL(file);
            inputRef.current?.focus();
          }}
        />
      </label>
      <Textarea
        ref={inputRef}
        aria-label={t('Balasan staf')}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={hasList}
        aria-controls={hasList ? listId : undefined}
        aria-activedescendant={hasList && matches[current] ? `${listId}-${matches[current].id}` : undefined}
        rows={1}
        className="max-h-32 min-h-11"
        placeholder={image ? t('Keterangan gambar (opsional)') : t('Tulis balasan, atau / untuk balasan cepat')}
        value={text}
        onChange={(e) => change(e.target.value)}
        onKeyDown={(e) => {
          if (hasList) {
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault();
              const step = e.key === 'ArrowDown' ? 1 : -1;
              setActive((current + step + matches.length) % matches.length);
              return;
            }
            if (e.key === 'Enter' || e.key === 'Tab') {
              e.preventDefault();
              pick(matches[current] as QuickReply);
              return;
            }
          }
          if (open && e.key === 'Escape') {
            e.preventDefault();
            setDismissed(true);
            return;
          }
          if (e.key === 'Enter' && !e.shiftKey) onSubmit(e);
        }}
      />
      <Button type="submit" size="icon" aria-label={t('Kirim balasan')} disabled={pending || (!text.trim() && !image)}>
        {pending ? <Loader2 className="animate-spin" /> : <Send />}
      </Button>
    </form>
  );
}
