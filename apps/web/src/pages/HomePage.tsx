import type { SetupStatus, User } from '@haichat/shared';
import { Bot, MessagesSquare, Package, Smartphone, Sparkles } from 'lucide-react';
import { Link } from 'wouter';
import { PageHeader } from '@/components/AppShell';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { t } from '@/i18n';

const items = [
  { icon: <Package />, title: t('Produk'), text: t('Kategori, varian, harga, dan stok.'), href: '/produk' },
  {
    icon: <Bot />,
    title: t('Model AI'),
    text: t('Hubungkan model AI pilihan Anda dan uji koneksinya.'),
    href: '/model-ai',
  },
  {
    icon: <Sparkles />,
    title: t('Persona AI'),
    text: t('Atur gaya bicara AI dan langsung uji di playground.'),
    href: '/persona',
  },
  { icon: <Smartphone />, title: t('WhatsApp'), text: t('Tautkan nomor lewat kode QR.'), href: '/whatsapp' },
  { icon: <MessagesSquare />, title: t('Inbox'), text: t('Pantau chat dan ambil alih dari AI.'), href: '/inbox' },
];

export function HomePage({ user, status }: { user: User; status: SetupStatus }) {
  return (
    <div className="mx-auto grid w-full max-w-3xl gap-6 px-4 py-6">
      <PageHeader
        title={t('Halo, {nama}', { nama: user.name })}
        description={t('Panel {nama}. Mulai dengan mengisi daftar produk.', {
          nama: status.business?.name ?? 'HaiChat',
        })}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        {items.map((item) =>
          item.href ? (
            <Link
              key={item.title}
              href={item.href}
              className="rounded-xl focus-visible:ring-[3px] focus-visible:ring-ring/50"
            >
              <ItemCard item={item} />
            </Link>
          ) : (
            <ItemCard key={item.title} item={item} />
          ),
        )}
      </div>
    </div>
  );
}

function ItemCard({ item }: { item: (typeof items)[number] }) {
  return (
    <Card className={item.href ? 'py-5 transition-colors hover:border-primary/50' : 'py-5 opacity-60'}>
      <CardHeader className="flex-row items-start gap-3">
        <div className="grid size-11 shrink-0 place-items-center rounded-lg bg-accent text-accent-foreground [&_svg]:size-5">
          {item.icon}
        </div>
        <div className="grid gap-1">
          <CardTitle className="text-base">{item.title}</CardTitle>
          <CardDescription>{item.href ? item.text : `${item.text} (segera)`}</CardDescription>
        </div>
      </CardHeader>
    </Card>
  );
}
