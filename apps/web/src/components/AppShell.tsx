import type { SetupStatus, User } from '@haichat/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  BarChart3,
  Bell,
  Bot,
  ClipboardList,
  DatabaseBackup,
  Home,
  LogOut,
  Menu,
  MessagesSquare,
  Package,
  Smartphone,
  Sparkles,
  Store,
  UserCog,
  Users,
  Zap,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { toast } from 'sonner';
import { Link, useLocation } from 'wouter';
import { z } from 'zod';
import { LanguageSelect } from '@/components/LanguageSelect';
import { Button } from '@/components/ui/button';
import { t } from '@/i18n';
import { api, errorMessage } from '@/lib/api';
import { useRealtime } from '@/lib/inbox';
import { queryKeys } from '@/lib/queries';
import { cn } from '@/lib/utils';

const nav = [
  { href: '/', label: t('Beranda'), icon: <Home />, ready: true },
  { href: '/inbox', label: t('Inbox'), icon: <MessagesSquare />, ready: true },
  { href: '/kontak', label: t('Kontak'), icon: <Users />, ready: true },
  { href: '/pesanan', label: t('Pesanan'), icon: <ClipboardList />, ready: true },
  { href: '/analitik', label: t('Analitik'), icon: <BarChart3 />, ready: true, editorOnly: true },
  { href: '/produk', label: t('Produk'), icon: <Package />, ready: true },
  { href: '/persona', label: t('Persona'), icon: <Sparkles />, ready: true, editorOnly: true },
  { href: '/info-toko', label: t('Info toko'), icon: <Store />, ready: true, editorOnly: true },
  { href: '/balasan-cepat', label: t('Balasan cepat'), icon: <Zap />, ready: true, editorOnly: true },
  { href: '/notifikasi', label: t('Notifikasi'), icon: <Bell />, ready: true },
  { href: '/model-ai', label: t('Model AI'), icon: <Bot />, ready: true, ownerOnly: true },
  { href: '/whatsapp', label: t('WhatsApp'), icon: <Smartphone />, ready: true, ownerOnly: true },
  { href: '/backup', label: t('Backup'), icon: <DatabaseBackup />, ready: true, ownerOnly: true },
  { href: '/akun', label: t('Akun & usaha'), icon: <UserCog />, ready: true },
];

// HP: menu bawah hanya untuk halaman yang sering dibuka; sisanya di halaman Lainnya.
const mobilePrimary = ['/', '/inbox', '/produk', '/persona'];
const moreItem = { href: '/lainnya', label: t('Lainnya'), icon: <Menu />, ready: true };

function isActive(href: string, location: string) {
  return href === '/' ? location === '/' : location.startsWith(href);
}

/** Desktop: menu di samping. HP: menu di bawah layar supaya terjangkau jempol. */
export function AppShell({ user, status, children }: { user: User; status: SetupStatus; children: ReactNode }) {
  const [location] = useLocation();
  useRealtime(user.id);
  const queryClient = useQueryClient();
  const logout = useMutation({
    mutationFn: () => api('/api/auth/logout', z.object({ ok: z.boolean() }), { method: 'POST' }),
    onSuccess: () => queryClient.setQueryData(queryKeys.me, { user: null }),
    onError: (err) => toast.error(errorMessage(err)),
  });
  const visible = nav.filter(
    (item) => (!item.ownerOnly || user.role === 'owner') && (!item.editorOnly || user.role !== 'agent'),
  );

  return (
    <div className="min-h-dvh md:grid md:grid-cols-[15rem_1fr]">
      <aside className="hidden border-r bg-card md:flex md:flex-col md:gap-6 md:p-4">
        <div className="flex items-center gap-3 px-2">
          <img src="/icon.svg" alt="" className="size-9" />
          <div className="min-w-0">
            <p className="truncate font-semibold">{status.business?.name ?? 'HaiChat'}</p>
            <p className="truncate text-xs text-muted-foreground">{user.name}</p>
          </div>
        </div>
        <nav aria-label={t('Menu utama')} className="grid gap-1">
          {visible.map((item) =>
            item.ready ? (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  'flex min-h-11 items-center gap-3 rounded-md px-3 text-sm [&_svg]:size-4',
                  isActive(item.href, location) ? 'bg-accent font-medium text-accent-foreground' : 'hover:bg-muted',
                )}
              >
                {item.icon}
                {item.label}
              </Link>
            ) : (
              <span
                key={item.href}
                className="flex min-h-11 items-center gap-3 px-3 text-sm text-muted-foreground/70 [&_svg]:size-4"
              >
                {item.icon}
                {item.label}
                <span className="ml-auto text-[10px] uppercase">segera</span>
              </span>
            ),
          )}
        </nav>
        <LanguageSelect className="mt-auto px-1" />
        <Button variant="ghost" className="justify-start" onClick={() => logout.mutate()} disabled={logout.isPending}>
          <LogOut /> {t('Keluar')}
        </Button>
      </aside>

      <div className="min-w-0 pb-16 md:pb-0">{children}</div>

      <nav
        aria-label={t('Menu utama')}
        className="fixed inset-x-0 bottom-0 z-10 grid auto-cols-fr grid-flow-col border-t bg-card pb-[env(safe-area-inset-bottom)] md:hidden"
      >
        {[...visible.filter((i) => i.ready && mobilePrimary.includes(i.href)), moreItem].map((item) => (
          <Link
            key={item.href}
            href={item.href}
            className={cn(
              'flex min-h-14 flex-col items-center justify-center gap-0.5 text-xs [&_svg]:size-5',
              isActive(item.href, location) ? 'text-primary' : 'text-muted-foreground',
            )}
          >
            {item.icon}
            {item.label}
          </Link>
        ))}
      </nav>
    </div>
  );
}

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-xl font-semibold">{title}</h1>
        {description ? <p className="text-sm text-muted-foreground">{description}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
    </header>
  );
}
