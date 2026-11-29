import {
  type Analytics,
  type AnalyticsRange,
  formatDuration as formatDurationId,
  formatRupiah,
  parseRupiah,
} from '@haichat/shared';
import { Loader2 } from 'lucide-react';
import { useState } from 'react';
import { PageHeader } from '@/components/AppShell';
import { FormField } from '@/components/FormField';
import { SaveBar } from '@/components/form-parts';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { t } from '@/i18n';

const formatDuration = (sec: number | null) => formatDurationId(sec, { sec: t('dtk'), min: t('mnt'), hour: t('jam') });

import { useAnalytics, useSavePricing } from '@/lib/analytics';
import { errorMessage } from '@/lib/api';
import { cn } from '@/lib/utils';

const ranges: { days: AnalyticsRange; label: string }[] = [
  { days: 1, label: t('Hari ini') },
  { days: 7, label: t('7 hari') },
  { days: 30, label: t('30 hari') },
];

const nf = new Intl.NumberFormat('id-ID');

function shortDate(iso: string) {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', timeZone: 'UTC' });
}

export function AnalyticsPage() {
  const [days, setDays] = useState<AnalyticsRange>(7);
  const stats = useAnalytics(days);

  return (
    <div className="mx-auto grid w-full max-w-4xl gap-4 px-4 py-6">
      <PageHeader
        title={t('Analitik')}
        description={t('Seberapa banyak chat yang dijawab AI dan kapan staf perlu turun tangan.')}
      />
      <fieldset className="flex gap-2">
        <legend className="sr-only">{t('Rentang waktu')}</legend>
        {ranges.map((r) => (
          <button
            key={r.days}
            type="button"
            aria-pressed={days === r.days}
            onClick={() => setDays(r.days)}
            className={cn(
              'min-h-11 rounded-full border px-4 text-sm',
              days === r.days ? 'border-primary bg-primary text-primary-foreground' : 'bg-card',
            )}
          >
            {r.label}
          </button>
        ))}
      </fieldset>

      {stats.isPending ? (
        <Loader2 className="size-5 animate-spin text-muted-foreground" />
      ) : stats.isError ? (
        <p className="text-sm text-destructive">{errorMessage(stats.error)}</p>
      ) : (
        <Content a={stats.data} />
      )}
    </div>
  );
}

function Tile({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="grid gap-1 rounded-xl border bg-card p-4">
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className="text-2xl font-semibold tabular-nums">{value}</p>
      {note ? <p className="text-xs text-muted-foreground">{note}</p> : null}
    </div>
  );
}

function Content({ a }: { a: Analytics }) {
  const pct = a.conversations ? Math.round((a.resolvedByAi / a.conversations) * 100) : null;
  return (
    <>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile
          label={t('Chat')}
          value={nf.format(a.conversations)}
          note={t('{jumlah} pesan pelanggan', { jumlah: nf.format(a.customerMessages) })}
        />
        <Tile
          label={t('Selesai oleh AI')}
          value={pct === null ? '–' : `${pct}%`}
          note={t('{selesai} dari {semua} chat', {
            selesai: nf.format(a.resolvedByAi),
            semua: nf.format(a.conversations),
          })}
        />
        <Tile label={t('Diserahkan ke staf')} value={nf.format(a.handoffs)} />
        <Tile
          label={t('Waktu tanggap')}
          value={formatDuration(a.responseAiSec)}
          note={t('AI (median). Staf: {waktu}', { waktu: formatDuration(a.responseStaffSec) })}
        />
      </div>

      {a.days > 1 ? <DailyChart a={a} /> : null}

      <div className="grid gap-4 lg:grid-cols-2">
        <Reasons a={a} />
        <Tokens a={a} />
      </div>
    </>
  );
}

/** Satu seri (chat per hari): tanpa legenda, judul kartu yang menamai seri. */
function DailyChart({ a }: { a: Analytics }) {
  const max = Math.max(1, ...a.daily.map((d) => d.conversations));
  const [hover, setHover] = useState<number | null>(null);
  const labelEvery = a.daily.length > 10 ? 5 : 1;
  const shown = hover === null ? null : a.daily[hover];
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{t('Chat per hari')}</CardTitle>
        <p className="h-5 text-sm text-muted-foreground" aria-live="polite">
          {shown
            ? t('{tanggal}: {chat} chat, {serah} diserahkan ke staf', {
                tanggal: shortDate(shown.date),
                chat: shown.conversations,
                serah: shown.handoffs,
              })
            : t('Puncak {jumlah} chat dalam sehari', { jumlah: max })}
        </p>
      </CardHeader>
      <CardContent>
        <div className="relative h-40 border-b border-border/60" aria-hidden="true">
          <div className="absolute inset-x-0 top-0 border-t border-dashed border-border/40" />
          <div className="flex h-full items-end gap-0.5">
            {a.daily.map((d, i) => (
              // biome-ignore lint/a11y/noStaticElementInteractions: hover hanya tampilan; angka lengkap ada di tabel tersembunyi untuk pembaca layar.
              <div
                key={d.date}
                className="flex h-full flex-1 items-end"
                onMouseEnter={() => setHover(i)}
                onMouseLeave={() => setHover(null)}
                onTouchStart={() => setHover(i)}
              >
                <div
                  className={cn(
                    'w-full rounded-t-[4px] bg-primary transition-opacity',
                    hover !== null && hover !== i && 'opacity-50',
                  )}
                  style={{ height: d.conversations ? `${(d.conversations / max) * 100}%` : '0' }}
                />
              </div>
            ))}
          </div>
        </div>
        <div className="mt-1 flex gap-0.5 text-[11px] text-muted-foreground" aria-hidden="true">
          {a.daily.map((d, i) => (
            <span key={d.date} className="flex-1 truncate text-center">
              {i % labelEvery === 0 || i === a.daily.length - 1 ? shortDate(d.date) : ''}
            </span>
          ))}
        </div>
        <table className="sr-only">
          <caption>{t('Chat per hari')}</caption>
          <thead>
            <tr>
              <th>{t('Tanggal')}</th>
              <th>{t('Chat')}</th>
              <th>{t('Diserahkan')}</th>
            </tr>
          </thead>
          <tbody>
            {a.daily.map((d) => (
              <tr key={d.date}>
                <td>{shortDate(d.date)}</td>
                <td>{d.conversations}</td>
                <td>{d.handoffs}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </CardContent>
    </Card>
  );
}

function Reasons({ a }: { a: Analytics }) {
  const max = Math.max(1, ...a.handoffReasons.map((r) => r.count));
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{t('Alasan diserahkan ke staf')}</CardTitle>
        <p className="text-sm text-muted-foreground">{t('Bahan untuk melengkapi FAQ, info toko, atau persona.')}</p>
      </CardHeader>
      <CardContent>
        {a.handoffReasons.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t('Belum ada chat yang diserahkan pada rentang ini.')}</p>
        ) : (
          <ul className="grid gap-3">
            {a.handoffReasons.map((r) => (
              <li key={r.reason} className="grid gap-1">
                <div className="flex items-baseline justify-between gap-3 text-sm">
                  <span className="min-w-0 break-words">{r.reason}</span>
                  <span className="shrink-0 tabular-nums text-muted-foreground">{r.count}</span>
                </div>
                <div className="h-2 rounded-full bg-muted">
                  <div className="h-2 rounded-full bg-primary" style={{ width: `${(r.count / max) * 100}%` }} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

function Tokens({ a }: { a: Analytics }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{t('Pemakaian model AI')}</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-4">
        <dl className="grid grid-cols-2 gap-3 text-sm">
          <div>
            <dt className="text-muted-foreground">{t('Token masukan')}</dt>
            <dd className="text-lg font-semibold tabular-nums">{nf.format(a.tokens.prompt)}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">{t('Token jawaban')}</dt>
            <dd className="text-lg font-semibold tabular-nums">{nf.format(a.tokens.completion)}</dd>
          </div>
          <div className="col-span-2">
            <dt className="text-muted-foreground">{t('Perkiraan biaya')}</dt>
            <dd className="text-lg font-semibold tabular-nums">
              {a.costEstimate === null ? t('Isi harga token di bawah') : formatRupiah(a.costEstimate)}
            </dd>
          </div>
        </dl>
        {a.tokensByModel.length > 1 ? (
          <ul className="grid gap-1 text-xs text-muted-foreground">
            {a.tokensByModel.map((m) => (
              <li key={m.model}>
                {m.model}: {nf.format(m.prompt)} + {nf.format(m.completion)} token
              </li>
            ))}
          </ul>
        ) : null}
        <PricingForm key={JSON.stringify(a.pricing)} pricing={a.pricing} />
      </CardContent>
    </Card>
  );
}

function PricingForm({ pricing }: { pricing: Analytics['pricing'] }) {
  const [input, setInput] = useState(pricing ? formatRupiah(pricing.inputPerMillion) : '');
  const [output, setOutput] = useState(pricing ? formatRupiah(pricing.outputPerMillion) : '');
  const [error, setError] = useState<string>();
  const save = useSavePricing();
  return (
    <form
      noValidate
      className="grid gap-3 border-t pt-4"
      onSubmit={(e) => {
        e.preventDefault();
        const i = input.trim() ? parseRupiah(input) : 0;
        const o = output.trim() ? parseRupiah(output) : 0;
        if (i === null || o === null) return setError(t('Harga tidak valid'));
        setError(undefined);
        save.mutate({ inputPerMillion: i, outputPerMillion: o });
      }}
    >
      <p className="text-xs text-muted-foreground">
        {t('Harga per 1 juta token dari halaman harga penyedia model, dalam Rupiah. Hanya untuk perkiraan.')}
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        <FormField
          id="price-in"
          label={t('Masukan / 1 jt token')}
          inputMode="numeric"
          placeholder={t('mis. Rp15.000')}
          value={input}
          onChange={(e) => setInput(e.target.value)}
        />
        <FormField
          id="price-out"
          label={t('Jawaban / 1 jt token')}
          inputMode="numeric"
          placeholder={t('mis. Rp60.000')}
          value={output}
          onChange={(e) => setOutput(e.target.value)}
        />
      </div>
      <SaveBar pending={save.isPending} error={error} />
    </form>
  );
}
