import {
  type CategoryField as CategoryFieldDef,
  type Product,
  type ProductAttributes,
  type ProductInput,
  type ProductOption,
  type ProductStatus,
  productInputSchema,
  productStatusLabels,
  reconcileVariants,
  type VariantInput,
  variantLabel,
} from '@haichat/shared';
import { ArrowLeft, Loader2, Save, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Link, useLocation } from 'wouter';
import { FormField } from '@/components/FormField';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { t } from '@/i18n';
import { errorMessage } from '@/lib/api';
import { useCategories, useCreateCategory, useDeleteProduct, useProduct, useSaveProduct } from '@/lib/products';
import { cn } from '@/lib/utils';
import { ProductImages } from './ProductImages';
import { selectClass } from './ProductsPage';
import { OptionsEditor, PriceInput, StockInput } from './VariantFields';

const emptyProduct: ProductInput = {
  name: '',
  description: '',
  categoryId: null,
  status: 'active',
  attributes: {},
  images: [],
  options: [],
  // Harga kosong, bukan Rp0: produk tidak tersimpan dengan harga 0 tanpa sengaja.
  variants: [{ optionValues: {}, sku: null, price: null, stock: null, active: true }],
};

function toInput(p: Product): ProductInput {
  return {
    name: p.name,
    description: p.description,
    categoryId: p.categoryId,
    status: p.status,
    attributes: p.attributes,
    images: p.images,
    options: p.options,
    variants: p.variants,
  };
}

/** `id` null = produk baru. */
export function ProductEditorPage({ id }: { id: number | null }) {
  const product = useProduct(id);
  if (id !== null && product.isPending) {
    return (
      <div className="grid place-items-center py-16" role="status" aria-label={t('Memuat produk')}>
        <Loader2 className="size-6 animate-spin text-muted-foreground" />
      </div>
    );
  }
  if (id !== null && product.isError) {
    return <p className="px-4 py-6 text-sm text-destructive">{errorMessage(product.error)}</p>;
  }
  // key: formulir dibuat ulang bila data produk berganti.
  return (
    <ProductForm
      key={product.data?.updatedAt ?? 'baru'}
      id={id}
      initial={product.data ? toInput(product.data) : emptyProduct}
    />
  );
}

function ProductForm({ id, initial }: { id: number | null; initial: ProductInput }) {
  const [, navigate] = useLocation();
  const [form, setForm] = useState<ProductInput>(initial);
  const [nameError, setNameError] = useState<string>();
  const [formError, setFormError] = useState<string>();
  const save = useSaveProduct(id);
  const remove = useDeleteProduct();

  const set = <K extends keyof ProductInput>(key: K, value: ProductInput[K]) =>
    setForm((f) => ({ ...f, [key]: value }));

  function changeOptions(options: ProductOption[], renames: Record<string, string>) {
    setForm((f) => {
      const renamed = f.variants.map((v) => ({
        ...v,
        optionValues: Object.fromEntries(Object.entries(v.optionValues).map(([k, val]) => [renames[k] ?? k, val])),
      }));
      return { ...f, options, variants: reconcileVariants(options, renamed) };
    });
  }

  function updateVariant(index: number, patch: Partial<VariantInput>) {
    setForm((f) => ({ ...f, variants: f.variants.map((v, i) => (i === index ? { ...v, ...patch } : v)) }));
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const parsed = productInputSchema.safeParse(form);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      if (issue?.path[0] === 'name') setNameError(issue.message);
      setFormError(issue?.message);
      return;
    }
    setFormError(undefined);
    save.mutate(parsed.data, {
      onSuccess: (p) => {
        if (id === null) navigate(`/produk/${p.id}`, { replace: true });
      },
    });
  }

  const hasOptions = form.options.length > 0;

  return (
    <form noValidate onSubmit={submit} className="mx-auto grid w-full max-w-3xl gap-4 px-4 py-6">
      <div className="flex items-center gap-2">
        <Button variant="ghost" size="icon" asChild>
          <Link href="/produk" aria-label={t('Kembali ke daftar produk')}>
            <ArrowLeft />
          </Link>
        </Button>
        <h1 className="text-xl font-semibold">{id === null ? 'Produk baru' : form.name || 'Produk'}</h1>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t('Info produk')}</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4">
          <FormField
            id="product-name"
            label={t('Nama produk')}
            placeholder={t('Contoh: Kaos Polos Katun')}
            value={form.name}
            error={nameError}
            onChange={(e) => {
              set('name', e.target.value);
              setNameError(undefined);
            }}
          />
          <CategoryField value={form.categoryId} onChange={(v) => set('categoryId', v)} />
          <AttributeFields
            categoryId={form.categoryId}
            value={form.attributes ?? {}}
            onChange={(v) => set('attributes', v)}
          />
          <div className="grid gap-2">
            <Label htmlFor="product-desc">{t('Deskripsi')}</Label>
            <textarea
              id="product-desc"
              rows={4}
              className="rounded-md border border-input bg-transparent px-3 py-2 text-base md:text-sm"
              placeholder={t('Bahan, ukuran, cara pakai. AI memakai teks ini untuk menjawab pertanyaan pelanggan.')}
              value={form.description}
              onChange={(e) => set('description', e.target.value)}
            />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="product-status">{t('Status')}</Label>
            <select
              id="product-status"
              className={selectClass}
              value={form.status}
              onChange={(e) => set('status', e.target.value as ProductStatus)}
            >
              {Object.entries(productStatusLabels).map(([value, label]) => (
                <option key={value} value={value}>
                  {t(label)}
                </option>
              ))}
            </select>
            <p className="text-xs text-muted-foreground">{t('AI hanya menawarkan produk berstatus Aktif.')}</p>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t('Foto produk')}</CardTitle>
          <p className="text-sm text-muted-foreground">
            {t('Maksimal 5 foto. Foto utama dikirim AI saat pelanggan minta foto.')}
          </p>
        </CardHeader>
        <CardContent>
          <ProductImages images={form.images ?? []} onChange={(images) => setForm({ ...form, images })} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t('Varian')}</CardTitle>
          <p className="text-sm text-muted-foreground">
            {t(
              'Punya ukuran, warna, atau rasa berbeda? Tambahkan jenis varian beserta pilihannya; semua kombinasi dibuat otomatis.',
            )}
          </p>
        </CardHeader>
        <CardContent>
          <OptionsEditor options={form.options} onChange={changeOptions} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            {hasOptions ? t('Harga & stok per varian ({jumlah})', { jumlah: form.variants.length }) : t('Harga & stok')}
          </CardTitle>
          <p className="text-sm text-muted-foreground">
            {t('Kosongkan stok bila tidak ingin dilacak. Kosongkan harga bila harga ditanyakan ke admin.')}
          </p>
        </CardHeader>
        <CardContent className="grid gap-3">
          {form.variants.map((v, i) => {
            const label = variantLabel(v.optionValues);
            return (
              <div
                key={JSON.stringify(v.optionValues)}
                className={cn(
                  'grid grid-cols-2 gap-2 rounded-lg border p-3 sm:grid-cols-[1fr_9rem_7rem_8rem_auto] sm:items-end',
                  !v.active && 'opacity-60',
                )}
              >
                {hasOptions ? (
                  <span className="col-span-2 text-sm font-medium sm:col-span-1 sm:self-center">{label}</span>
                ) : null}
                <div className="grid gap-1">
                  <span className="text-xs text-muted-foreground">{t('Harga')}</span>
                  <PriceInput
                    label={t('Harga {varian}', { varian: label })}
                    value={v.price}
                    onCommit={(price) => updateVariant(i, { price })}
                  />
                </div>
                <div className="grid gap-1">
                  <span className="text-xs text-muted-foreground">{t('Stok')}</span>
                  <StockInput
                    label={t('Stok {varian}', { varian: label })}
                    value={v.stock}
                    onCommit={(stock) => updateVariant(i, { stock })}
                  />
                </div>
                <div className="grid gap-1">
                  <span className="text-xs text-muted-foreground">SKU</span>
                  <Input
                    aria-label={`SKU ${label}`}
                    placeholder={t('Opsional')}
                    value={v.sku ?? ''}
                    onChange={(e) => updateVariant(i, { sku: e.target.value || null })}
                  />
                </div>
                <label className="flex min-h-11 items-center gap-2 self-end text-sm">
                  <input
                    type="checkbox"
                    className="size-5 accent-primary"
                    checked={v.active}
                    onChange={(e) => updateVariant(i, { active: e.target.checked })}
                  />
                  {t('Dijual')}
                </label>
              </div>
            );
          })}
        </CardContent>
      </Card>

      {formError ? (
        <p role="alert" className="text-sm text-destructive">
          {formError}
        </p>
      ) : null}

      <div className="sticky bottom-16 flex items-center justify-between gap-2 rounded-xl border bg-card p-3 shadow-sm md:bottom-4">
        {id !== null ? (
          <Button
            type="button"
            variant="ghost"
            className="text-destructive"
            disabled={remove.isPending}
            onClick={() => {
              if (!window.confirm(t('Hapus produk "{nama}" beserta semua variannya?', { nama: form.name }))) return;
              remove.mutate(id, { onSuccess: () => navigate('/produk', { replace: true }) });
            }}
          >
            <Trash2 /> {t('Hapus')}
          </Button>
        ) : (
          <span />
        )}
        <Button type="submit" disabled={save.isPending}>
          {save.isPending ? <Loader2 className="animate-spin" /> : <Save />} {t('Simpan')}
        </Button>
      </div>
    </form>
  );
}

function CategoryField({ value, onChange }: { value: number | null; onChange: (v: number | null) => void }) {
  const categories = useCategories();
  const create = useCreateCategory();
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');

  if (adding) {
    return (
      <div className="grid gap-2">
        <Label htmlFor="new-category">{t('Kategori baru')}</Label>
        <div className="flex gap-2">
          <Input
            id="new-category"
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={t('Kaos Anak')}
          />
          <Button
            type="button"
            disabled={!name.trim() || create.isPending}
            onClick={() =>
              create.mutate(name.trim(), {
                onSuccess: (cat) => {
                  onChange(cat.id);
                  setAdding(false);
                  setName('');
                },
              })
            }
          >
            {t('Simpan')}
          </Button>
          <Button type="button" variant="ghost" onClick={() => setAdding(false)}>
            {t('Batal')}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="grid gap-2">
      <Label htmlFor="product-category">{t('Kategori')}</Label>
      <select
        id="product-category"
        className={selectClass}
        value={value ?? ''}
        onChange={(e) => {
          if (e.target.value === 'baru') setAdding(true);
          else onChange(e.target.value ? Number(e.target.value) : null);
        }}
      >
        <option value="">{t('Tanpa kategori')}</option>
        {categories.data?.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
        <option value="baru">{t('+ Kategori baru…')}</option>
      </select>
    </div>
  );
}

/** Kolom tambahan dari kategori terpilih (diatur di halaman Kategori). */
function AttributeFields({
  categoryId,
  value,
  onChange,
}: {
  categoryId: number | null;
  value: ProductAttributes;
  onChange: (v: ProductAttributes) => void;
}) {
  const categories = useCategories();
  const fields: CategoryFieldDef[] = categories.data?.find((c) => c.id === categoryId)?.fields ?? [];
  if (!fields.length) return null;
  const set = (key: string, v: string) => onChange({ ...value, [key]: v });
  return (
    <fieldset className="grid gap-4 rounded-lg border p-3 sm:grid-cols-2">
      <legend className="px-1 text-sm font-medium">{t('Detail kategori')}</legend>
      {fields.map((f) => {
        const id = `attr-${f.key}`;
        const label = f.unit ? `${f.label} (${f.unit})` : f.label;
        if (f.type === 'choice') {
          return (
            <div key={f.key} className="grid gap-2">
              <Label htmlFor={id}>{label}</Label>
              <select
                id={id}
                className={selectClass}
                value={value[f.key] ?? ''}
                onChange={(e) => set(f.key, e.target.value)}
              >
                <option value="">–</option>
                {f.choices.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          );
        }
        return (
          <FormField
            key={f.key}
            id={id}
            label={label}
            inputMode={f.type === 'number' ? 'decimal' : undefined}
            value={value[f.key] ?? ''}
            onChange={(e) => set(f.key, e.target.value)}
          />
        );
      })}
    </fieldset>
  );
}
