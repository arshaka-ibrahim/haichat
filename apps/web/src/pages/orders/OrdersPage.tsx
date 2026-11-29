import {
  formatOrderNumber,
  formatRupiah,
  type Order,
  type OrderStatus,
  orderActionLabels,
  orderDetailsSchema,
  orderStatusLabels,
  orderStatusSchema,
  orderTransitions,
  parseRupiah,
} from '@haichat/shared';
import { ArrowLeft, Loader2, MessageSquare, Pencil, Plus } from 'lucide-react';
import { useState } from 'react';
import { Link, useLocation } from 'wouter';
import { PageHeader } from '@/components/AppShell';
import { FormField } from '@/components/FormField';
import { Area, SaveBar } from '@/components/form-parts';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { t } from '@/i18n';
import { errorMessage } from '@/lib/api';
import {
  useChangeOrderStatus,
  useOrder,
  useOrderSettings,
  useOrders,
  useSaveOrderSettings,
  useUpdateOrderDetails,
} from '@/lib/orders';
import { cn } from '@/lib/utils';
import { formatTime } from '../inbox/ConversationList';
import { OrderForm } from './OrderForm';

export const orderTone: Record<OrderStatus, string> = {
  BARU: 'bg-amber-500/15 text-amber-700 dark:text-amber-300',
  DIKONFIRMASI: 'bg-sky-500/15 text-sky-700 dark:text-sky-300',
  DIBAYAR: 'bg-accent text-accent-foreground',
  DIKIRIM: 'bg-violet-500/15 text-violet-700 dark:text-violet-300',
  SELESAI: 'bg-muted text-muted-foreground',
  DIBATALKAN: 'bg-destructive/10 text-destructive',
};

export function StatusBadge({ status }: { status: OrderStatus }) {
  return (
    <span className={cn('rounded-full px-2 py-0.5 text-[11px] font-medium', orderTone[status])}>
      {t(orderStatusLabels[status])}
    </span>
  );
}

function EnableCard({ canEdit }: { canEdit: boolean }) {
  const save = useSaveOrderSettings();
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{t('Modul pesanan belum aktif')}</CardTitle>
        <p className="text-sm text-muted-foreground">
          {t(
            'Catat pesanan dari chat, konfirmasi dengan ongkir, lalu pantau sampai dikirim. Stok berkurang saat pesanan dikonfirmasi dan kembali bila dibatalkan. Pembayaran tetap diperiksa staf (belum ada pembayaran otomatis).',
          )}
        </p>
      </CardHeader>
      <CardContent>
        {canEdit ? (
          <Button onClick={() => save.mutate(true)} disabled={save.isPending}>
            {t('Aktifkan modul pesanan')}
          </Button>
        ) : (
          <p className="text-sm">{t('Minta pemilik atau admin mengaktifkannya.')}</p>
        )}
      </CardContent>
    </Card>
  );
}

export function OrdersPage({ canEdit }: { canEdit: boolean }) {
  const settings = useOrderSettings();
  const [status, setStatus] = useState<OrderStatus | null>(null);
  const [creating, setCreating] = useState(false);
  const [, navigate] = useLocation();
  const orders = useOrders(status);
  const enabled = settings.data?.enabled;

  return (
    <div className="mx-auto grid w-full max-w-3xl gap-4 px-4 py-6">
      <PageHeader
        title={t('Pesanan')}
        description={t('Pesanan yang dicatat dari chat.')}
        actions={
          enabled && !creating ? (
            <Button onClick={() => setCreating(true)}>
              <Plus /> {t('Buat pesanan')}
            </Button>
          ) : null
        }
      />
      {settings.isPending ? (
        <Loader2 className="size-5 animate-spin text-muted-foreground" />
      ) : !enabled ? (
        <EnableCard canEdit={canEdit} />
      ) : null}

      {creating ? (
        <Card>
          <CardContent className="pt-6">
            <OrderForm
              conversationId={null}
              onCreated={(o) => navigate(`/pesanan/${o.id}`)}
              onCancel={() => setCreating(false)}
            />
          </CardContent>
        </Card>
      ) : null}

      <fieldset className="flex gap-2 overflow-x-auto pb-1">
        <legend className="sr-only">{t('Saring status')}</legend>
        {[null, ...orderStatusSchema.options].map((s) => (
          <button
            key={s ?? 'semua'}
            type="button"
            aria-pressed={status === s}
            onClick={() => setStatus(s)}
            className={cn(
              'min-h-11 shrink-0 rounded-full border px-4 text-sm',
              status === s ? 'border-primary bg-primary text-primary-foreground' : 'bg-card',
            )}
          >
            {s ? t(orderStatusLabels[s]) : t('Semua')}
          </button>
        ))}
      </fieldset>

      {orders.isPending ? (
        <Loader2 className="size-5 animate-spin text-muted-foreground" />
      ) : orders.isError ? (
        <p className="text-sm text-destructive">{errorMessage(orders.error)}</p>
      ) : orders.data.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {status
            ? t('Belum ada pesanan berstatus {status}.', { status: t(orderStatusLabels[status]) })
            : t('Belum ada pesanan.')}
        </p>
      ) : (
        <ul className="overflow-hidden rounded-xl border bg-card">
          {orders.data.map((o) => (
            <li key={o.id} className="border-b last:border-0">
              <Link href={`/pesanan/${o.id}`} className="grid min-h-14 gap-1 px-4 py-3 hover:bg-muted/50">
                <span className="flex items-baseline justify-between gap-2">
                  <span className="truncate font-medium">
                    {formatOrderNumber(o.id)} · {o.customerName}
                  </span>
                  <span className="shrink-0 text-xs text-muted-foreground">{formatTime(o.createdAt)}</span>
                </span>
                <span className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                  <StatusBadge status={o.status} />
                  <span className="tabular-nums">{formatRupiah(o.total ?? o.subtotal)}</span>
                  <span>
                    · {t('{jumlah} barang', { jumlah: o.items.reduce((n, i) => n + i.quantity, 0) })}
                    {o.createdBy === 'ai' ? ` · ${t('dicatat AI')}` : ''}
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function StatusActions({ order }: { order: Order }) {
  const change = useChangeOrderStatus();
  const next = orderTransitions[order.status];
  const [fee, setFee] = useState(order.shippingFee === null ? '' : formatRupiah(order.shippingFee));
  const [error, setError] = useState<string>();
  if (!next.length) return null;
  const needsFee = next.includes('DIKONFIRMASI');

  function go(status: OrderStatus) {
    if (
      status === 'DIBATALKAN' &&
      !window.confirm(t('Batalkan pesanan {nomor}?', { nomor: formatOrderNumber(order.id) }))
    )
      return;
    if (status === 'DIKONFIRMASI') {
      const value = fee.trim() === '' ? null : parseRupiah(fee);
      if (value === null) return setError(t('Isi ongkir (0 bila diambil sendiri atau gratis ongkir)'));
      setError(undefined);
      change.mutate({ id: order.id, body: { status, shippingFee: value } });
      return;
    }
    change.mutate({ id: order.id, body: { status } });
  }

  return (
    <div className="grid gap-3">
      {needsFee ? (
        <div className="grid gap-2">
          <Label htmlFor="order-fee">{t('Ongkir')}</Label>
          <Input
            id="order-fee"
            inputMode="numeric"
            placeholder={t('mis. Rp15.000')}
            value={fee}
            aria-invalid={error ? true : undefined}
            onChange={(e) => setFee(e.target.value)}
          />
          {error ? (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          ) : null}
        </div>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {next.map((s) => (
          <Button
            key={s}
            variant={s === 'DIBATALKAN' ? 'ghost' : 'default'}
            className={s === 'DIBATALKAN' ? 'text-destructive' : undefined}
            disabled={change.isPending}
            onClick={() => go(s)}
          >
            {t(orderActionLabels[s] ?? '')}
          </Button>
        ))}
      </div>
    </div>
  );
}

/** Data pemesan; bisa diubah selama pesanan belum dikirim atau dibatalkan. */
function CustomerDetails({ order }: { order: Order }) {
  const editable = !['DIKIRIM', 'SELESAI', 'DIBATALKAN'].includes(order.status);
  const [editing, setEditing] = useState(false);
  const [v, setV] = useState({
    customerName: order.customerName,
    phone: order.phone,
    address: order.address,
    note: order.note,
  });
  const [error, setError] = useState<string>();
  const save = useUpdateOrderDetails();

  if (editing) {
    return (
      <form
        noValidate
        className="grid gap-3 border-t pt-3"
        onSubmit={(e) => {
          e.preventDefault();
          const parsed = orderDetailsSchema.safeParse(v);
          if (!parsed.success) return setError(parsed.error.issues[0]?.message);
          setError(undefined);
          save.mutate({ id: order.id, body: parsed.data }, { onSuccess: () => setEditing(false) });
        }}
      >
        <FormField
          id="edit-name"
          label={t('Nama pemesan')}
          value={v.customerName}
          onChange={(e) => setV({ ...v, customerName: e.target.value })}
        />
        <FormField
          id="edit-phone"
          label={t('Nomor HP')}
          inputMode="tel"
          value={v.phone}
          onChange={(e) => setV({ ...v, phone: e.target.value })}
        />
        <Area
          id="edit-address"
          label={t('Alamat kirim')}
          value={v.address}
          onChange={(address) => setV({ ...v, address })}
        />
        <Area id="edit-note" label={t('Catatan')} value={v.note} onChange={(note) => setV({ ...v, note })} />
        <SaveBar pending={save.isPending} error={error}>
          <Button type="button" variant="ghost" onClick={() => setEditing(false)}>
            {t('Batal')}
          </Button>
        </SaveBar>
      </form>
    );
  }

  return (
    <div className="grid gap-2 border-t pt-3">
      <dl className="grid gap-1">
        {[
          [t('Pemesan'), order.customerName],
          [t('Nomor HP'), order.phone],
          [t('Alamat'), order.address],
          [t('Catatan'), order.note],
        ].map(([k, val]) => (
          <div key={k} className="grid grid-cols-[6rem_1fr] gap-2">
            <dt className="text-muted-foreground">{k}</dt>
            <dd className="whitespace-pre-wrap break-words">{val || '–'}</dd>
          </div>
        ))}
      </dl>
      {editable ? (
        <Button variant="outline" className="justify-self-start" onClick={() => setEditing(true)}>
          <Pencil /> {t('Ubah data pemesan')}
        </Button>
      ) : null}
    </div>
  );
}

export function OrderDetailPage({ id }: { id: number }) {
  const order = useOrder(id);
  return (
    <div className="mx-auto grid w-full max-w-lg gap-4 px-4 py-6">
      <Button variant="ghost" asChild className="justify-self-start">
        <Link href="/pesanan">
          <ArrowLeft /> {t('Pesanan')}
        </Link>
      </Button>
      {order.isPending ? (
        <Loader2 className="size-5 animate-spin text-muted-foreground" />
      ) : order.isError ? (
        <p className="text-sm text-destructive">{errorMessage(order.error)}</p>
      ) : (
        <>
          <PageHeader
            title={t('Pesanan {nomor}', { nomor: formatOrderNumber(order.data.id) })}
            description={`${order.data.customerName}${order.data.createdBy === 'ai' ? ` · ${t('dicatat AI')}` : ''}`}
            actions={
              order.data.conversationId ? (
                <Button variant="outline" asChild>
                  <Link href={`/inbox/${order.data.conversationId}`}>
                    <MessageSquare /> {t('Buka chat')}
                  </Link>
                </Button>
              ) : null
            }
          />
          <Card>
            <CardContent className="grid gap-4 pt-6 text-sm">
              <div className="flex items-center justify-between">
                <StatusBadge status={order.data.status} />
                <span className="text-xs text-muted-foreground">
                  {t('Dibuat {waktu}', { waktu: formatTime(order.data.createdAt) })}
                </span>
              </div>
              <ul className="grid gap-2">
                {order.data.items.map((i) => (
                  <li key={`${i.variantId}-${i.productName}-${i.variantLabel}`} className="flex justify-between gap-3">
                    <span>
                      {i.quantity}× {i.productName}
                      {i.variantLabel ? ` (${i.variantLabel})` : ''}
                    </span>
                    <span className="shrink-0 tabular-nums">{formatRupiah(i.price * i.quantity)}</span>
                  </li>
                ))}
              </ul>
              <dl className="grid gap-1 border-t pt-3">
                <div className="flex justify-between">
                  <dt className="text-muted-foreground">{t('Subtotal')}</dt>
                  <dd className="tabular-nums">{formatRupiah(order.data.subtotal)}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-muted-foreground">{t('Ongkir')}</dt>
                  <dd className="tabular-nums">
                    {order.data.shippingFee === null ? t('belum diisi') : formatRupiah(order.data.shippingFee)}
                  </dd>
                </div>
                <div className="flex justify-between font-semibold">
                  <dt>{t('Total')}</dt>
                  <dd className="tabular-nums">{order.data.total === null ? '–' : formatRupiah(order.data.total)}</dd>
                </div>
              </dl>
              <CustomerDetails key={`d-${order.data.updatedAt}`} order={order.data} />
              <StatusActions key={order.data.updatedAt} order={order.data} />
              <details className="text-xs text-muted-foreground">
                <summary className="cursor-pointer">{t('Riwayat')}</summary>
                <ul className="mt-2 grid gap-1">
                  {order.data.history.map((h) => (
                    <li key={`${h.status}-${h.at}`}>
                      {t(orderStatusLabels[h.status])} · {formatTime(h.at)} · {h.by}
                    </li>
                  ))}
                </ul>
              </details>
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
