import type { User } from '@haichat/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  BarChart3,
  Bell,
  Bot,
  ChevronRight,
  ClipboardList,
  DatabaseBackup,
  LogOut,
  Smartphone,
  Store,
  UserCog,
  Users,
  Zap,
} from 'lucide-react';
import { toast } from 'sonner';
import { Link } from 'wouter';
import { z } from 'zod';
import { PageHeader } from '@/components/AppShell';
import { LanguageSelect } from '@/components/LanguageSelect';
import { t } from '@/i18n';
import { api, errorMessage } from '@/lib/api';
import { queryKeys } from '@/lib/queries';

/** Menu tambahan di HP (desktop sudah menampilkan semua menu di samping). */
export function MorePage({ user }: { user: User }) {
  const qc = useQueryClient();
  const logout = useMutation({
    mutationFn: () => api('/api/auth/logout', z.object({ ok: z.boolean() }), { method: 'POST' }),
    onSuccess: () => qc.setQueryData(queryKeys.me, { user: null }),
    onError: (err) => toast.error(errorMessage(err)),
  });
  const links = [
    { href: '/pesanan', label: t('Pesanan'), icon: <ClipboardList /> },
    { href: '/kontak', label: t('Kontak'), icon: <Users /> },
    { href: '/notifikasi', label: t('Notifikasi'), icon: <Bell /> },
    { href: '/akun', label: t('Akun & usaha'), icon: <UserCog /> },
    ...(user.role !== 'agent'
      ? [
          { href: '/analitik', label: t('Analitik'), icon: <BarChart3 /> },
          { href: '/info-toko', label: t('Info toko & FAQ'), icon: <Store /> },
          { href: '/balasan-cepat', label: t('Balasan cepat'), icon: <Zap /> },
        ]
      : []),
    ...(user.role === 'owner'
      ? [
          { href: '/model-ai', label: t('Model AI'), icon: <Bot /> },
          { href: '/whatsapp', label: t('WhatsApp'), icon: <Smartphone /> },
          { href: '/backup', label: t('Backup & pulihkan'), icon: <DatabaseBackup /> },
        ]
      : []),
  ];

  return (
    <div className="mx-auto grid w-full max-w-lg gap-4 px-4 py-6">
      <PageHeader title={t('Lainnya')} description={t('Masuk sebagai {nama}', { nama: user.name })} />
      <ul className="overflow-hidden rounded-xl border bg-card">
        {links.map((l) => (
          <li key={l.href} className="border-b last:border-0">
            <Link href={l.href} className="flex min-h-14 items-center gap-3 px-4 [&_svg]:size-5">
              {l.icon}
              <span className="flex-1">{l.label}</span>
              <ChevronRight className="text-muted-foreground" />
            </Link>
          </li>
        ))}
        <li>
          <button
            type="button"
            onClick={() => logout.mutate()}
            disabled={logout.isPending}
            className="flex min-h-14 w-full items-center gap-3 px-4 text-left text-destructive [&_svg]:size-5"
          >
            <LogOut /> {t('Keluar')}
          </button>
        </li>
      </ul>
      <LanguageSelect className="rounded-xl border bg-card px-4" />
    </div>
  );
}
