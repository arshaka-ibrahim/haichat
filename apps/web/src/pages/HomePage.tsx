import type { SetupStatus, User } from '@haichat/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Bot, LogOut, MessagesSquare, Package, Smartphone } from 'lucide-react';
import { toast } from 'sonner';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { api, errorMessage } from '@/lib/api';
import { queryKeys } from '@/lib/queries';

const upcoming = [
  { icon: <Package />, title: 'Produk', text: 'Kategori, varian, harga, dan stok.' },
  { icon: <Bot />, title: 'Model AI & persona', text: 'Hubungkan model AI dan atur gaya bicaranya.' },
  { icon: <Smartphone />, title: 'WhatsApp', text: 'Tautkan nomor lewat kode QR.' },
  { icon: <MessagesSquare />, title: 'Inbox', text: 'Pantau chat dan ambil alih dari AI.' },
];

// Sementara sampai menu panel dibuat di bagian Fase 1 berikutnya.
export function HomePage({ user, status }: { user: User; status: SetupStatus }) {
  const queryClient = useQueryClient();
  const logout = useMutation({
    mutationFn: () => api('/api/auth/logout', z.object({ ok: z.boolean() }), { method: 'POST' }),
    onSuccess: () => queryClient.setQueryData(queryKeys.me, { user: null }),
    onError: (err) => toast.error(errorMessage(err)),
  });

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-3xl flex-col gap-6 px-4 py-8">
      <header className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <img src="/icon.svg" alt="" className="size-10" />
          <div>
            <h1 className="text-lg font-semibold">{status.business?.name ?? 'HaiChat'}</h1>
            <p className="text-xs text-muted-foreground">Masuk sebagai {user.name}</p>
          </div>
        </div>
        <Button variant="ghost" onClick={() => logout.mutate()} disabled={logout.isPending}>
          <LogOut /> Keluar
        </Button>
      </header>
      <p className="text-sm text-muted-foreground">Pengaturan awal selesai. Menu berikut sedang dibangun:</p>
      <div className="grid gap-4 sm:grid-cols-2">
        {upcoming.map((item) => (
          <Card key={item.title} className="py-5">
            <CardHeader className="flex-row items-start gap-3">
              <div className="grid size-11 shrink-0 place-items-center rounded-lg bg-accent text-accent-foreground [&_svg]:size-5">
                {item.icon}
              </div>
              <div className="grid gap-1">
                <CardTitle className="text-base">{item.title}</CardTitle>
                <CardDescription>{item.text}</CardDescription>
              </div>
            </CardHeader>
          </Card>
        ))}
      </div>
    </div>
  );
}
