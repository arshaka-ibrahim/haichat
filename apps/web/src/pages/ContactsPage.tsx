import { ArrowLeft, Loader2, MessageSquare, Search } from 'lucide-react';
import { useDeferredValue, useState } from 'react';
import { Link } from 'wouter';
import { PageHeader } from '@/components/AppShell';
import { ContactForm } from '@/components/ContactForm';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { t } from '@/i18n';
import { errorMessage } from '@/lib/api';
import { useContact, useContacts, useContactTags } from '@/lib/contacts';
import { cn } from '@/lib/utils';
import { formatTime } from './inbox/ConversationList';

export function ContactsPage() {
  const [q, setQ] = useState('');
  const [tag, setTag] = useState('');
  const query = useDeferredValue(q.trim());
  const contacts = useContacts(query, tag);
  const tags = useContactTags();

  return (
    <div className="mx-auto grid w-full max-w-3xl gap-4 px-4 py-6">
      <PageHeader
        title={t('Kontak')}
        description={t('Pelanggan yang pernah chat. Beri nama, label, dan catatan untuk staf.')}
      />
      <div className="relative">
        <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          aria-label={t('Cari kontak')}
          className="pl-9"
          placeholder={t('Cari nama, nomor, atau catatan')}
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
      </div>
      {tags.data?.length ? (
        <fieldset className="flex gap-2 overflow-x-auto pb-1">
          <legend className="sr-only">{t('Saring per label')}</legend>
          {['', ...tags.data].map((label) => (
            <button
              key={label || 'semua'}
              type="button"
              aria-pressed={tag === label}
              onClick={() => setTag(label)}
              className={cn(
                'min-h-11 shrink-0 rounded-full border px-4 text-sm',
                tag === label ? 'border-primary bg-primary text-primary-foreground' : 'bg-card',
              )}
            >
              {label || t('Semua')}
            </button>
          ))}
        </fieldset>
      ) : null}

      {contacts.isPending ? (
        <Loader2 className="size-5 animate-spin text-muted-foreground" />
      ) : contacts.isError ? (
        <p className="text-sm text-destructive">{errorMessage(contacts.error)}</p>
      ) : contacts.data.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {query || tag
            ? t('Tidak ada kontak yang cocok.')
            : t('Belum ada kontak. Kontak muncul otomatis saat pelanggan chat.')}
        </p>
      ) : (
        <ul className="overflow-hidden rounded-xl border bg-card">
          {contacts.data.map((c) => (
            <li key={c.id} className="border-b last:border-0">
              <Link href={`/kontak/${c.id}`} className="grid min-h-14 gap-1 px-4 py-3 hover:bg-muted/50">
                <span className="flex items-baseline justify-between gap-2">
                  <span className="truncate font-medium">{c.displayName ?? c.handle}</span>
                  <span className="shrink-0 text-xs text-muted-foreground">{formatTime(c.lastMessageAt)}</span>
                </span>
                <span className="flex min-w-0 flex-wrap items-center gap-1 text-xs text-muted-foreground">
                  {c.displayName ? <span className="mr-1">{c.handle}</span> : null}
                  {c.tags.map((label) => (
                    <span key={label} className="rounded-full border px-2 py-0.5 text-[11px]">
                      {label}
                    </span>
                  ))}
                </span>
                {c.notes ? <span className="truncate text-sm text-muted-foreground">{c.notes}</span> : null}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function ContactDetailPage({ id }: { id: number }) {
  const contact = useContact(id);
  return (
    <div className="mx-auto grid w-full max-w-lg gap-4 px-4 py-6">
      <Button variant="ghost" asChild className="justify-self-start">
        <Link href="/kontak">
          <ArrowLeft /> {t('Kontak')}
        </Link>
      </Button>
      {contact.isPending ? (
        <Loader2 className="size-5 animate-spin text-muted-foreground" />
      ) : contact.isError ? (
        <p className="text-sm text-destructive">{errorMessage(contact.error)}</p>
      ) : (
        <>
          <PageHeader
            title={contact.data.displayName ?? contact.data.handle}
            description={contact.data.displayName ? contact.data.handle : undefined}
            actions={
              contact.data.conversationId ? (
                <Button variant="outline" asChild>
                  <Link href={`/inbox/${contact.data.conversationId}`}>
                    <MessageSquare /> {t('Buka chat')}
                  </Link>
                </Button>
              ) : null
            }
          />
          <Card>
            <CardContent className="pt-6">
              <ContactForm key={contact.data.id} contact={contact.data} />
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
