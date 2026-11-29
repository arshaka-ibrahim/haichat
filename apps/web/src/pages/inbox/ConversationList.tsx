import { type ConversationSummary, conversationModeLabels, type InboxTab } from '@haichat/shared';
import { Bot, Loader2, MessagesSquare } from 'lucide-react';
import { useDeferredValue, useState } from 'react';
import { Link } from 'wouter';
import { Input } from '@/components/ui/input';
import { t } from '@/i18n';
import { errorMessage } from '@/lib/api';
import { activityText, useAiActivity, useConversations } from '@/lib/inbox';
import { cn } from '@/lib/utils';
import { SimulatorPanel } from './SimulatorPanel';

const tabs: { id: InboxTab; label: string }[] = [
  { id: 'semua', label: t('Semua') },
  { id: 'ai', label: 'AI' },
  { id: 'menunggu', label: t('Menunggu') },
  { id: 'saya', label: t('Saya') },
];

export function formatTime(iso: string | null) {
  if (!iso) return '';
  const d = new Date(iso);
  const sameDay = d.toDateString() === new Date().toDateString();
  return sameDay
    ? d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })
    : d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short' });
}

export const modeTone: Record<ConversationSummary['mode'], string> = {
  AI: 'bg-accent text-accent-foreground',
  MENUNGGU_STAF: 'bg-amber-500/15 text-amber-700 dark:text-amber-300',
  DITANGANI: 'bg-sky-500/15 text-sky-700 dark:text-sky-300',
  JEDA: 'bg-muted text-muted-foreground',
};

// Siapa yang terakhir menulis, supaya staf tahu chat sudah dibalas AI, staf, atau dari HP.
const previewPrefix: Record<string, string | undefined> = {
  ai: 'AI',
  staff: t('Staf'),
  phone: 'HP',
  system: t('Otomatis'),
};

function Item({ c, active }: { c: ConversationSummary; active: boolean }) {
  const activity = useAiActivity(c.id);
  const prefix = c.lastMessageSender ? previewPrefix[c.lastMessageSender] : undefined;
  const preview = prefix ? `${prefix}: ${c.lastMessagePreview ?? ''}` : c.lastMessagePreview;
  return (
    <Link
      href={`/inbox/${c.id}`}
      aria-current={active ? 'page' : undefined}
      className={cn('grid grid-cols-[minmax(0,1fr)] gap-1 border-b px-4 py-3 hover:bg-muted/50', active && 'bg-muted')}
    >
      <div className="flex items-baseline justify-between gap-2">
        <span className={cn('truncate', c.unreadCount ? 'font-semibold' : 'font-medium')}>
          {c.contactName ?? c.contactHandle}
        </span>
        <span className="shrink-0 text-xs text-muted-foreground">{formatTime(c.lastMessageAt)}</span>
      </div>
      <div className="flex items-center justify-between gap-2">
        {activity ? (
          <span className="flex min-w-0 items-center gap-1 truncate text-xs text-primary">
            <Bot className="size-3 shrink-0" /> {activityText(activity)}
          </span>
        ) : (
          <span className="truncate text-sm text-muted-foreground">{preview || '…'}</span>
        )}
        <span className="flex shrink-0 items-center gap-1">
          {c.pendingCount > 0 && c.mode !== 'AI' ? (
            <span
              className="rounded-full bg-amber-500 px-1.5 text-[11px] font-semibold text-white"
              title={t('Belum dijawab')}
            >
              {c.pendingCount}
            </span>
          ) : null}
          {c.unreadCount > 0 ? (
            <span className="rounded-full bg-primary px-1.5 text-[11px] font-semibold text-primary-foreground">
              {c.unreadCount}
            </span>
          ) : null}
        </span>
      </div>
      <span className="flex min-w-0 flex-wrap items-center gap-1">
        <span className={cn('rounded-full px-2 py-0.5 text-[11px] font-medium', modeTone[c.mode])}>
          {t(conversationModeLabels[c.mode])}
          {c.mode === 'DITANGANI' && c.assignedUserName ? ` · ${c.assignedUserName}` : ''}
        </span>
        {c.contactTags.slice(0, 3).map((t) => (
          <span key={t} className="rounded-full border px-2 py-0.5 text-[11px] text-muted-foreground">
            {t}
          </span>
        ))}
      </span>
    </Link>
  );
}

export function ConversationList({ activeId }: { activeId: number | null }) {
  const [tab, setTab] = useState<InboxTab>('semua');
  const [search, setSearch] = useState('');
  const q = useDeferredValue(search.trim());
  const list = useConversations(tab, q);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="grid gap-2 border-b p-3">
        <div className="flex items-center justify-between gap-2">
          <h1 className="text-lg font-semibold">{t('Inbox')}</h1>
          <SimulatorPanel />
        </div>
        <Input
          type="search"
          placeholder={t('Cari nama atau nomor')}
          aria-label={t('Cari chat')}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <div role="tablist" aria-label={t('Filter chat')} className="grid grid-cols-4 gap-1 rounded-lg bg-muted p-1">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => setTab(t.id)}
              className={cn(
                'min-h-9 rounded-md text-sm',
                tab === t.id ? 'bg-card font-medium shadow-xs' : 'text-muted-foreground',
              )}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {list.isPending ? (
          <div className="grid place-items-center py-12" role="status" aria-label={t('Memuat chat')}>
            <Loader2 className="size-5 animate-spin text-muted-foreground" />
          </div>
        ) : list.isError ? (
          <p className="p-4 text-sm text-destructive">{errorMessage(list.error)}</p>
        ) : list.data.length === 0 ? (
          <div className="grid justify-items-center gap-2 px-6 py-12 text-center text-sm text-muted-foreground">
            <MessagesSquare className="size-8" />
            {tab === 'semua' && !q
              ? t('Belum ada chat. Chat pelanggan dari WhatsApp akan muncul di sini.')
              : t('Tidak ada chat di sini.')}
          </div>
        ) : (
          list.data.map((c) => <Item key={c.id} c={c} active={c.id === activeId} />)
        )}
      </div>
    </div>
  );
}
