import { formatRupiah, type Order, orderInputSchema, variantLabel } from '@haichat/shared';
import { ChevronLeft, Loader2, Minus, Plus, Search, Trash2 } from 'lucide-react';
import { useDeferredValue, useState } from 'react';
import { FormField } from '@/components/FormField';
import { Area, SaveBar } from '@/components/form-parts';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { t } from '@/i18n';
import { useCreateOrder } from '@/lib/orders';
import { useProduct, useProducts } from '@/lib/products';

interface Line {
  variantId: number;
  name: string;
  price: number;
  quantity: number;
}

/** Pilih produk → varian, lalu atur jumlah. Harga final tetap diambil server dari katalog. */
function ProductPicker({ onAdd }: { onAdd: (line: Omit<Line, 'quantity'>) => void }) {
  const [q, setQ] = useState('');
  const query = useDeferredValue(q.trim());
  const [productId, setProductId] = useState<number | null>(null);
  const list = useProducts({ q: query || undefined, status: 'active' });
  const product = useProduct(productId);

  if (productId !== null) {
    return (
      <div className="grid gap-2 rounded-lg border p-2">
        <Button type="button" variant="ghost" className="justify-self-start" onClick={() => setProductId(null)}>
          <ChevronLeft /> {product.data?.name ?? t('Produk')}
        </Button>
        {product.isPending ? (
          <Loader2 className="size-4 animate-spin text-muted-foreground" />
        ) : (
          <ul className="grid gap-1">
            {product.data?.variants
              .filter((v) => v.active)
              .map((v) => {
                const label = variantLabel(v.optionValues);
                const name = label ? `${product.data.name} (${label})` : product.data.name;
                const price = v.price;
                return (
                  <li key={v.id}>
                    <button
                      type="button"
                      disabled={price === null}
                      className="flex min-h-11 w-full items-center justify-between gap-2 rounded-md px-3 text-left text-sm hover:bg-muted disabled:opacity-60"
                      onClick={() => {
                        if (price === null) return;
                        onAdd({ variantId: v.id, name, price });
                        setProductId(null);
                        setQ('');
                      }}
                    >
                      <span>{label || t('Standar')}</span>
                      <span className="text-muted-foreground tabular-nums">
                        {price === null ? t('Harga belum diisi') : formatRupiah(price)}
                        {v.stock !== null ? ` · ${t('stok {jumlah}', { jumlah: v.stock })}` : ''}
                      </span>
                    </button>
                  </li>
                );
              })}
          </ul>
        )}
      </div>
    );
  }

  return (
    <div className="grid gap-2">
      <div className="relative">
        <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          aria-label={t('Cari produk untuk pesanan')}
          className="pl-9"
          placeholder={t('Cari produk')}
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
      </div>
      {query ? (
        <ul className="grid max-h-48 gap-1 overflow-y-auto rounded-lg border p-1">
          {(list.data ?? []).slice(0, 20).map((p) => (
            <li key={p.id}>
              <button
                type="button"
                className="flex min-h-11 w-full items-center justify-between gap-2 rounded-md px-3 text-left text-sm hover:bg-muted"
                onClick={() => setProductId(p.id)}
              >
                <span className="truncate">{p.name}</span>
                <span className="shrink-0 text-muted-foreground tabular-nums">
                  {p.minPrice === null
                    ? t('Tanya admin')
                    : p.minPrice === p.maxPrice && !p.hasAskPrice
                      ? formatRupiah(p.minPrice)
                      : t('mulai {harga}', { harga: formatRupiah(p.minPrice) })}
                </span>
              </button>
            </li>
          ))}
          {list.data && list.data.length === 0 ? (
            <li className="px-3 py-2 text-sm text-muted-foreground">{t('Tidak ada produk aktif yang cocok.')}</li>
          ) : null}
        </ul>
      ) : null}
    </div>
  );
}

export function OrderForm({
  conversationId,
  defaultName,
  onCreated,
  onCancel,
}: {
  conversationId: number | null;
  defaultName?: string;
  onCreated: (order: Order) => void;
  onCancel?: () => void;
}) {
  const [lines, setLines] = useState<Line[]>([]);
  const [customerName, setCustomerName] = useState(defaultName ?? '');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string>();
  const create = useCreateOrder();
  const subtotal = lines.reduce((s, l) => s + l.price * l.quantity, 0);

  const add = (line: Omit<Line, 'quantity'>) =>
    setLines((ls) =>
      ls.some((l) => l.variantId === line.variantId)
        ? ls.map((l) => (l.variantId === line.variantId ? { ...l, quantity: l.quantity + 1 } : l))
        : [...ls, { ...line, quantity: 1 }],
    );
  const setQty = (variantId: number, quantity: number) =>
    setLines((ls) =>
      quantity <= 0
        ? ls.filter((l) => l.variantId !== variantId)
        : ls.map((l) => (l.variantId === variantId ? { ...l, quantity } : l)),
    );

  return (
    <form
      noValidate
      className="grid gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        const parsed = orderInputSchema.safeParse({
          conversationId,
          customerName,
          phone,
          address,
          note,
          items: lines.map((l) => ({ variantId: l.variantId, quantity: l.quantity })),
        });
        if (!parsed.success) return setError(parsed.error.issues[0]?.message);
        setError(undefined);
        create.mutate(parsed.data, { onSuccess: onCreated });
      }}
    >
      <div className="grid gap-2">
        <p className="text-sm font-medium">{t('Produk')}</p>
        <ProductPicker onAdd={add} />
        {lines.length ? (
          <ul className="grid gap-2" aria-label={t('Isi pesanan')}>
            {lines.map((l) => (
              <li key={l.variantId} className="flex items-center gap-2 rounded-lg border p-2 text-sm">
                <span className="min-w-0 flex-1">
                  <span className="block truncate">{l.name}</span>
                  <span className="text-xs text-muted-foreground">{formatRupiah(l.price)}</span>
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={t('Kurangi {nama}', { nama: l.name })}
                  onClick={() => setQty(l.variantId, l.quantity - 1)}
                >
                  {l.quantity === 1 ? <Trash2 /> : <Minus />}
                </Button>
                <span className="w-6 text-center tabular-nums" title={`Jumlah ${l.name}`}>
                  {l.quantity}
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={t('Tambah {nama}', { nama: l.name })}
                  onClick={() => setQty(l.variantId, l.quantity + 1)}
                >
                  <Plus />
                </Button>
              </li>
            ))}
            <li className="flex justify-between px-2 text-sm font-medium">
              <span>{t('Subtotal')}</span>
              <span className="tabular-nums">{formatRupiah(subtotal)}</span>
            </li>
          </ul>
        ) : null}
      </div>
      <FormField
        id="order-name"
        label={t('Nama pemesan')}
        value={customerName}
        onChange={(e) => setCustomerName(e.target.value)}
      />
      <FormField
        id="order-phone"
        label={t('Nomor HP (opsional)')}
        inputMode="tel"
        value={phone}
        onChange={(e) => setPhone(e.target.value)}
      />
      <Area id="order-address" label={t('Alamat kirim (opsional)')} value={address} onChange={setAddress} />
      <Area id="order-note" label={t('Catatan (opsional)')} value={note} onChange={setNote} />
      <p className="text-xs text-muted-foreground">{t('Ongkir diisi saat pesanan dikonfirmasi.')}</p>
      <SaveBar pending={create.isPending} error={error}>
        {onCancel ? (
          <Button type="button" variant="ghost" onClick={onCancel}>
            {t('Batal')}
          </Button>
        ) : null}
      </SaveBar>
    </form>
  );
}
