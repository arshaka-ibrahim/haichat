import type { WizardStepId } from '@haichat/shared';
import { Bot, MessageCircle, PartyPopper, ShieldAlert, Store, UserRound } from 'lucide-react';
import type { ReactNode } from 'react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

interface StepContent {
  icon: ReactNode;
  description: string;
  body: ReactNode;
}

function Field({
  id,
  label,
  placeholder,
  type = 'text',
}: {
  id: string;
  label: string;
  placeholder: string;
  type?: string;
}) {
  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} type={type} placeholder={placeholder} />
    </div>
  );
}

// Isi tiap langkah masih tampilan saja. Formulir & penyimpanan dibuat di Fase 1.
export const stepContent: Record<WizardStepId, StepContent> = {
  welcome: {
    icon: <MessageCircle />,
    description: 'Siapkan CS AI untuk WhatsApp usaha Anda dalam beberapa langkah.',
    body: (
      <ul className="grid gap-3 text-sm text-muted-foreground">
        <li>1. Buat akun pemilik untuk masuk ke panel.</li>
        <li>2. Isi info dasar usaha Anda.</li>
        <li>3. Hubungkan model AI (cukup URL API dan key).</li>
        <li>4. Tautkan nomor WhatsApp lewat kode QR.</li>
      </ul>
    ),
  },
  owner: {
    icon: <UserRound />,
    description: 'Akun ini dipakai untuk masuk ke panel HaiChat.',
    body: (
      <div className="grid gap-4">
        <Field id="owner-name" label="Nama" placeholder="Nama Anda" />
        <Field id="owner-email" label="Email" placeholder="nama@contoh.id" type="email" />
        <Field id="owner-password" label="Kata sandi" placeholder="Minimal 12 karakter" type="password" />
      </div>
    ),
  },
  business: {
    icon: <Store />,
    description: 'AI hanya menjawab dari data yang Anda isi di sini dan di daftar produk.',
    body: (
      <div className="grid gap-4">
        <Field id="biz-name" label="Nama usaha" placeholder="Contoh: Toko Sinar Contoh" />
        <Field id="biz-desc" label="Jenis usaha" placeholder="Contoh: toko pakaian anak" />
        <Field id="biz-tz" label="Zona waktu" placeholder="Asia/Jakarta" />
      </div>
    ),
  },
  ai: {
    icon: <Bot />,
    description: 'Pilih penyedia model AI. Biaya pemakaian ditagih oleh penyedia ke akun Anda.',
    body: (
      <div className="grid gap-4">
        <Field id="ai-url" label="URL API" placeholder="https://..." type="url" />
        <Field id="ai-key" label="API key" placeholder="Disimpan terenkripsi" type="password" />
        <Field id="ai-model" label="Model" placeholder="Nama model" />
      </div>
    ),
  },
  whatsapp: {
    icon: <ShieldAlert />,
    description: 'HaiChat memakai koneksi WhatsApp tidak resmi. Pahami risikonya sebelum lanjut.',
    body: (
      <div className="grid gap-4">
        <div className="rounded-lg border border-destructive/40 bg-destructive/10 p-4 text-sm">
          Nomor Anda bisa diblokir WhatsApp. Gunakan nomor khusus, bukan nomor utama usaha, dan jangan mengirim pesan
          massal.
        </div>
        <label className="flex min-h-11 items-center gap-3 text-sm">
          <input type="checkbox" className="size-5 accent-primary" />
          Saya paham risikonya
        </label>
        <div className="grid aspect-square w-full max-w-56 place-items-center justify-self-center rounded-lg border border-dashed text-sm text-muted-foreground">
          Kode QR muncul di sini
        </div>
      </div>
    ),
  },
  done: {
    icon: <PartyPopper />,
    description: 'Pengaturan awal selesai. Selanjutnya isi produk dan atur persona AI.',
    body: <p className="text-sm text-muted-foreground">Langkah ini akan membuka inbox setelah fitur tersedia.</p>,
  },
};
