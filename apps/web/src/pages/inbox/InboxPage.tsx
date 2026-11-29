import type { User } from '@haichat/shared';
import { MessagesSquare } from 'lucide-react';
import { t } from '@/i18n';
import { cn } from '@/lib/utils';
import { ChatView } from './ChatView';
import { ConversationList } from './ConversationList';

/** Desktop: daftar + chat berdampingan. HP: daftar, lalu chat layar penuh (/inbox/:id). */
export function InboxPage({ user, conversationId }: { user: User; conversationId: number | null }) {
  return (
    <div className="grid h-[calc(100dvh-4rem)] grid-cols-[minmax(0,1fr)] md:h-dvh md:grid-cols-[18rem_minmax(0,1fr)] lg:grid-cols-[22rem_minmax(0,1fr)]">
      <div className={cn('min-h-0 border-r', conversationId !== null && 'hidden md:block')}>
        <ConversationList activeId={conversationId} />
      </div>
      <div className={cn('min-h-0', conversationId === null && 'hidden md:block')}>
        {conversationId !== null ? (
          <ChatView key={conversationId} id={conversationId} user={user} />
        ) : (
          <div className="grid h-full place-items-center text-sm text-muted-foreground">
            <div className="grid justify-items-center gap-2">
              <MessagesSquare className="size-8" />
              {t('Pilih chat di sebelah kiri.')}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
