import {
  type Faq,
  type FaqInput,
  faqInputSchema,
  type StoreDetails,
  storeDetailsSchema,
  type WorkingHours,
  weekdayLabels,
  weekdays,
  workingHoursSchema,
} from '@haichat/shared';
import { Loader2, Pencil, Plus, Save, Trash2 } from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { PageHeader } from '@/components/AppShell';
import { FormField } from '@/components/FormField';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { errorMessage } from '@/lib/api';
import { useDeleteFaq, useFaqs, useSaveDetails, useSaveFaq, useSaveHours, useStoreInfo } from '@/lib/store';
import { cn } from '@/lib/utils';

export function StoreInfoPage() {
  const store = useStoreInfo();
  return (
    <div className="mx-auto grid w-full max-w-3xl gap-4 px-4 py-6">
      <PageHeader
        title="Info toko"
        description="AI menjawab alamat, pembayaran, pengiriman, jam buka, dan FAQ hanya dari data di sini."
      />
      {store.isPending ? (
        <div className="grid place-items-center py-12" role="status" aria-label="Memuat">
          <Loader2 className="size-6 animate-spin text-muted-foreground" />
        </div>
      ) : store.isError ? (
        <p className="text-sm text-destructive">{errorMessage(store.error)}</p>
      ) : (
        <>
          <DetailsCard key={JSON.stringify(store.data.details)} initial={store.data.details} />
          <HoursCard key={JSON.stringify(store.data.hours)} initial={store.data.hours} openNow={store.data.openNow} />
          <FaqCard />
        </>
      )}
    </div>
  );
}

function Area({
  id,
  label,
  hint,
  value,
  onChange,
  placeholder,
}: {
  id: string;
  label: string;
  hint?: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
}) {
  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>{label}</Label>
      <Textarea id={id} rows={3} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
      {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

function SaveBar({ pending, error, children }: { pending: boolean; error?: string; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-end gap-2">
      {error ? (
        <p role="alert" className="mr-auto text-sm text-destructive">
          {error}
        </p>
      ) : null}
      {children}
      <Button type="submit" disabled={pending}>
        {pending ? <Loader2 className="animate-spin" /> : <Save />} Simpan
      </Button>
    </div>
  );
}

function DetailsCard({ initial }: { initial: StoreDetails }) {
  const [d, setD] = useState(initial);
  const [error, setError] = useState<string>();
  const save = useSaveDetails();
  const set = (k: keyof StoreDetails) => (v: string) => {
    setD((x) => ({ ...x, [k]: v }));
    setError(undefined);
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Detail toko</CardTitle>
        <p className="text-sm text-muted-foreground">
          Kosongkan bagian yang tidak ingin dijawab AI; AI akan meneruskannya ke admin.
        </p>
      </CardHeader>
      <CardContent>
        <form
          noValidate
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            const parsed = storeDetailsSchema.safeParse(d);
            if (!parsed.success) return setError(parsed.error.issues[0]?.message);
            save.mutate(parsed.data);
          }}
        >
          <Area
            id="address"
            label="Alamat"
            value={d.address}
            onChange={set('address')}
            placeholder="Jl. Contoh No. 1, Kota Fiktif"
          />
          <FormField
            id="maps"
            label="Link peta (opsional)"
            type="url"
            placeholder="https://maps.google.com/…"
            value={d.mapsUrl}
            onChange={(e) => set('mapsUrl')(e.target.value)}
          />
          <FormField
            id="contact"
            label="Kontak lain (opsional)"
            placeholder="Mis. Instagram @toko.contoh"
            value={d.contact}
            onChange={(e) => set('contact')(e.target.value)}
          />
          <Area
            id="payment"
            label="Cara pembayaran"
            value={d.payment}
            onChange={set('payment')}
            placeholder="Transfer bank, QRIS, COD dalam kota"
          />
          <Area
            id="shipping"
            label="Pengiriman"
            value={d.shipping}
            onChange={set('shipping')}
            placeholder="Kurir yang dipakai, jam pengiriman, estimasi"
            hint="Bila ongkir ditulis di sini, AI boleh menyebutkannya."
          />
          <Area
            id="notes"
            label="Catatan lain"
            value={d.notes}
            onChange={set('notes')}
            placeholder="Info lain yang sering ditanyakan"
          />
          <SaveBar pending={save.isPending} error={error} />
        </form>
      </CardContent>
    </Card>
  );
}

function HoursCard({ initial, openNow }: { initial: WorkingHours; openNow: boolean }) {
  const [h, setH] = useState(initial);
  const [error, setError] = useState<string>();
  const save = useSaveHours();

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between gap-2">
          <CardTitle className="text-base">Jam kerja</CardTitle>
          {initial.enabled ? (
            <span
              className={cn(
                'rounded-full px-2 py-0.5 text-xs font-medium',
                openNow ? 'bg-accent text-accent-foreground' : 'bg-muted text-muted-foreground',
              )}
            >
              {openNow ? 'Sedang buka' : 'Sedang tutup'}
            </span>
          ) : null}
        </div>
      </CardHeader>
      <CardContent>
        <form
          noValidate
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            const parsed = workingHoursSchema.safeParse(h);
            if (!parsed.success) return setError(parsed.error.issues[0]?.message);
            save.mutate(parsed.data);
          }}
        >
          <label className="flex min-h-11 items-center gap-3 text-sm">
            <input
              type="checkbox"
              className="size-5 accent-primary"
              checked={h.enabled}
              onChange={(e) => setH({ ...h, enabled: e.target.checked })}
            />
            Atur jam kerja (bila tidak, toko dianggap selalu buka)
          </label>
          {h.enabled ? (
            <>
              <div className="grid gap-2">
                {weekdays.map((day) => {
                  const v = h.days[day] ?? { open: false, from: '08:00', to: '17:00' };
                  const setDay = (patch: Partial<typeof v>) => {
                    setH({ ...h, days: { ...h.days, [day]: { ...v, ...patch } } });
                    setError(undefined);
                  };
                  return (
                    // HP: kolom jam turun ke baris kedua supaya tidak meluber; layar lebar: satu baris.
                    <div
                      key={day}
                      className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b pb-2 text-sm last:border-0"
                    >
                      <label className="flex min-h-11 w-28 items-center gap-2">
                        <input
                          type="checkbox"
                          aria-label={`${weekdayLabels[day]} buka`}
                          className="size-5 accent-primary"
                          checked={v.open}
                          onChange={(e) => setDay({ open: e.target.checked })}
                        />
                        {weekdayLabels[day]}
                      </label>
                      {v.open ? (
                        <div className="flex min-w-0 flex-1 basis-56 items-center gap-2">
                          <Input
                            type="time"
                            aria-label={`${weekdayLabels[day]} buka jam`}
                            className="min-w-0"
                            value={v.from}
                            onChange={(e) => setDay({ from: e.target.value })}
                          />
                          <span className="text-muted-foreground">–</span>
                          <Input
                            type="time"
                            aria-label={`${weekdayLabels[day]} tutup jam`}
                            className="min-w-0"
                            value={v.to}
                            onChange={(e) => setDay({ to: e.target.value })}
                          />
                        </div>
                      ) : (
                        <span className="text-muted-foreground">Tutup</span>
                      )}
                    </div>
                  );
                })}
              </div>
              <fieldset className="grid gap-2 text-sm">
                <legend className="mb-1 font-medium">Di luar jam kerja</legend>
                <label className="flex min-h-11 items-start gap-3">
                  <input
                    type="radio"
                    name="outside"
                    className="mt-0.5 size-5 accent-primary"
                    checked={h.outsideHours === 'ai'}
                    onChange={() => setH({ ...h, outsideHours: 'ai' })}
                  />
                  <span>
                    AI tetap menjawab. Bila perlu diteruskan ke admin, pelanggan diberi tahu admin membalas pada jam
                    kerja.
                  </span>
                </label>
                <label className="flex min-h-11 items-start gap-3">
                  <input
                    type="radio"
                    name="outside"
                    className="mt-0.5 size-5 accent-primary"
                    checked={h.outsideHours === 'message'}
                    onChange={() => setH({ ...h, outsideHours: 'message' })}
                  />
                  <span>Kirim pesan "di luar jam kerja" (diatur di Persona), lalu chat menunggu staf.</span>
                </label>
              </fieldset>
            </>
          ) : null}
          <SaveBar pending={save.isPending} error={error} />
        </form>
      </CardContent>
    </Card>
  );
}

function FaqCard() {
  const faqs = useFaqs();
  const del = useDeleteFaq();
  const [editing, setEditing] = useState<Faq | 'baru' | null>(null);

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between gap-2">
          <CardTitle className="text-base">FAQ</CardTitle>
          <Button variant="outline" onClick={() => setEditing('baru')} disabled={editing !== null}>
            <Plus /> Tambah
          </Button>
        </div>
        <p className="text-sm text-muted-foreground">Pertanyaan yang sering muncul, mis. retur, garansi, cara pesan.</p>
      </CardHeader>
      <CardContent className="grid gap-3">
        {editing === 'baru' ? <FaqForm faq={null} onDone={() => setEditing(null)} /> : null}
        {faqs.isPending ? (
          <Loader2 className="size-5 animate-spin text-muted-foreground" />
        ) : faqs.isError ? (
          <p className="text-sm text-destructive">{errorMessage(faqs.error)}</p>
        ) : faqs.data.length === 0 && editing === null ? (
          <p className="text-sm text-muted-foreground">Belum ada FAQ.</p>
        ) : (
          faqs.data.map((f) =>
            editing !== 'baru' && editing?.id === f.id ? (
              <FaqForm key={f.id} faq={f} onDone={() => setEditing(null)} />
            ) : (
              <div key={f.id} className={cn('grid gap-1 rounded-lg border p-3', !f.active && 'opacity-60')}>
                <div className="flex items-start justify-between gap-2">
                  <p className="font-medium">{f.question}</p>
                  <div className="flex shrink-0">
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={`Ubah FAQ ${f.question}`}
                      onClick={() => setEditing(f)}
                    >
                      <Pencil />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={`Hapus FAQ ${f.question}`}
                      onClick={() => window.confirm('Hapus FAQ ini?') && del.mutate(f.id)}
                    >
                      <Trash2 />
                    </Button>
                  </div>
                </div>
                <p className="whitespace-pre-wrap text-sm text-muted-foreground">{f.answer}</p>
                {!f.active ? <p className="text-xs">Nonaktif: tidak dipakai AI</p> : null}
              </div>
            ),
          )
        )}
      </CardContent>
    </Card>
  );
}

function FaqForm({ faq, onDone }: { faq: Faq | null; onDone: () => void }) {
  const [v, setV] = useState<FaqInput>(faq ?? { question: '', answer: '', active: true });
  const [error, setError] = useState<string>();
  const save = useSaveFaq();
  return (
    <form
      noValidate
      className="grid gap-3 rounded-lg border p-3"
      onSubmit={(e) => {
        e.preventDefault();
        const parsed = faqInputSchema.safeParse(v);
        if (!parsed.success) return setError(parsed.error.issues[0]?.message);
        save.mutate({ id: faq?.id ?? null, input: parsed.data }, { onSuccess: onDone });
      }}
    >
      <FormField
        id={`faq-q-${faq?.id ?? 'baru'}`}
        label="Pertanyaan"
        value={v.question}
        onChange={(e) => setV({ ...v, question: e.target.value })}
      />
      <Area
        id={`faq-a-${faq?.id ?? 'baru'}`}
        label="Jawaban"
        value={v.answer}
        onChange={(answer) => setV({ ...v, answer })}
      />
      <label className="flex min-h-11 items-center gap-3 text-sm">
        <input
          type="checkbox"
          className="size-5 accent-primary"
          checked={v.active}
          onChange={(e) => setV({ ...v, active: e.target.checked })}
        />
        Aktif (dipakai AI)
      </label>
      <SaveBar pending={save.isPending} error={error}>
        <Button type="button" variant="ghost" onClick={onDone}>
          Batal
        </Button>
      </SaveBar>
    </form>
  );
}
