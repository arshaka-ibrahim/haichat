import {
  type Category,
  type CategoryField,
  type CategoryFieldType,
  categoryFieldTypeLabels,
  categoryUpdateSchema,
  fieldKeyFromLabel,
  MAX_CATEGORY_FIELDS,
} from '@haichat/shared';
import { ArrowLeft, Loader2, Pencil, Plus, Trash2, X } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'wouter';
import { PageHeader } from '@/components/AppShell';
import { FormField } from '@/components/FormField';
import { SaveBar } from '@/components/form-parts';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { t } from '@/i18n';
import { errorMessage } from '@/lib/api';
import { useCategories, useCreateCategory, useDeleteCategory, useUpdateCategory } from '@/lib/products';
import { selectClass } from './ProductsPage';

export function CategoriesPage() {
  const categories = useCategories();
  const create = useCreateCategory();
  const remove = useDeleteCategory();
  const [editing, setEditing] = useState<number | null>(null);
  const [newName, setNewName] = useState('');

  return (
    <div className="mx-auto grid w-full max-w-2xl gap-4 px-4 py-6">
      <Button variant="ghost" asChild className="justify-self-start">
        <Link href="/produk">
          <ArrowLeft /> {t('Produk')}
        </Link>
      </Button>
      <PageHeader
        title={t('Kategori')}
        description={t(
          'Setiap kategori bisa punya kolom tambahan, mis. Bahan untuk kaos atau Berat untuk kopi. AI ikut membaca isinya.',
        )}
      />
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (newName.trim()) create.mutate(newName.trim(), { onSuccess: () => setNewName('') });
        }}
      >
        <Input
          aria-label={t('Nama kategori baru')}
          placeholder={t('Kategori baru, mis. Kaos Anak')}
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
        />
        <Button type="submit" disabled={!newName.trim() || create.isPending}>
          <Plus /> {t('Tambah')}
        </Button>
      </form>

      {categories.isPending ? (
        <Loader2 className="size-5 animate-spin text-muted-foreground" />
      ) : categories.isError ? (
        <p className="text-sm text-destructive">{errorMessage(categories.error)}</p>
      ) : categories.data.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('Belum ada kategori.')}</p>
      ) : (
        <ul className="grid gap-3">
          {categories.data.map((c) =>
            editing === c.id ? (
              <li key={c.id}>
                <CategoryForm category={c} onDone={() => setEditing(null)} />
              </li>
            ) : (
              <li key={c.id} className="grid gap-1 rounded-lg border bg-card p-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 pt-2">
                    <p className="font-medium">{c.name}</p>
                    <p className="text-xs text-muted-foreground">
                      {t('{jumlah} produk', { jumlah: c.productCount })} ·{' '}
                      {c.fields.length ? c.fields.map((f) => f.label).join(', ') : t('tanpa kolom tambahan')}
                    </p>
                  </div>
                  <div className="flex shrink-0">
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={t('Ubah kategori {nama}', { nama: c.name })}
                      disabled={editing !== null}
                      onClick={() => setEditing(c.id)}
                    >
                      <Pencil />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={t('Hapus kategori {nama}', { nama: c.name })}
                      onClick={() =>
                        window.confirm(
                          t('Hapus kategori "{nama}"? {jumlah} produk di dalamnya tetap ada, hanya tanpa kategori.', {
                            nama: c.name,
                            jumlah: c.productCount,
                          }),
                        ) && remove.mutate(c.id)
                      }
                    >
                      <Trash2 />
                    </Button>
                  </div>
                </div>
              </li>
            ),
          )}
        </ul>
      )}
    </div>
  );
}

/** Kolom yang sedang diubah: pilihan diketik sebagai teks dipisah koma. */
interface FieldDraft {
  key: string;
  label: string;
  type: CategoryFieldType;
  choices: string;
  unit: string;
}

const toDraft = (f: CategoryField): FieldDraft => ({ ...f, choices: f.choices.join(', ') });

function CategoryForm({ category, onDone }: { category: Category; onDone: () => void }) {
  const [name, setName] = useState(category.name);
  const [fields, setFields] = useState<FieldDraft[]>(category.fields.map(toDraft));
  const [error, setError] = useState<string>();
  const save = useUpdateCategory();
  const update = (i: number, patch: Partial<FieldDraft>) =>
    setFields(fields.map((f, j) => (j === i ? { ...f, ...patch } : f)));

  return (
    <form
      noValidate
      className="grid gap-4 rounded-lg border bg-card p-3"
      onSubmit={(e) => {
        e.preventDefault();
        // Kunci kolom baru dibuat dari namanya; kolom lama mempertahankan kuncinya supaya isian produk tidak hilang.
        const taken = fields.map((f) => f.key).filter(Boolean);
        const body = {
          name,
          fields: fields.map((f) => {
            const key = f.key || fieldKeyFromLabel(f.label, taken);
            taken.push(key);
            return {
              key,
              label: f.label,
              type: f.type,
              unit: f.type === 'number' ? f.unit : '',
              choices:
                f.type === 'choice'
                  ? f.choices
                      .split(',')
                      .map((c) => c.trim())
                      .filter(Boolean)
                  : [],
            };
          }),
        };
        const parsed = categoryUpdateSchema.safeParse(body);
        if (!parsed.success) return setError(parsed.error.issues[0]?.message);
        setError(undefined);
        save.mutate({ id: category.id, body: parsed.data }, { onSuccess: onDone });
      }}
    >
      <FormField
        id={`cat-name-${category.id}`}
        label={t('Nama kategori')}
        value={name}
        onChange={(e) => setName(e.target.value)}
      />

      <div className="grid gap-3">
        <p className="text-sm font-medium">{t('Kolom tambahan')}</p>
        {fields.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            {t('Belum ada. Contoh: Bahan (pilihan: Katun, Polyester), Berat (angka, gram).')}
          </p>
        ) : null}
        {fields.map((f, i) => {
          const id = `cat-${category.id}-f${i}`;
          return (
            <fieldset key={f.key || `baru-${i}`} className="grid gap-3 rounded-md border p-3">
              <legend className="sr-only">{t('Kolom {nomor}', { nomor: i + 1 })}</legend>
              <div className="flex items-end gap-2">
                <div className="grid flex-1 gap-2">
                  <Label htmlFor={`${id}-label`}>{t('Nama kolom')}</Label>
                  <Input
                    id={`${id}-label`}
                    value={f.label}
                    placeholder={t('mis. Bahan')}
                    onChange={(e) => update(i, { label: e.target.value })}
                  />
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={t('Hapus kolom {nama}', { nama: f.label || i + 1 })}
                  onClick={() => setFields(fields.filter((_, j) => j !== i))}
                >
                  <X />
                </Button>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="grid gap-2">
                  <Label htmlFor={`${id}-type`}>{t('Jenis')}</Label>
                  <select
                    id={`${id}-type`}
                    className={selectClass}
                    value={f.type}
                    onChange={(e) => update(i, { type: e.target.value as CategoryFieldType })}
                  >
                    {Object.entries(categoryFieldTypeLabels).map(([value, label]) => (
                      <option key={value} value={value}>
                        {t(label)}
                      </option>
                    ))}
                  </select>
                </div>
                {f.type === 'number' ? (
                  <FormField
                    id={`${id}-unit`}
                    label={t('Satuan (opsional)')}
                    placeholder={t('mis. gram')}
                    value={f.unit}
                    onChange={(e) => update(i, { unit: e.target.value })}
                  />
                ) : null}
              </div>
              {f.type === 'choice' ? (
                <FormField
                  id={`${id}-choices`}
                  label={t('Pilihan (pisahkan dengan koma)')}
                  placeholder={t('Katun, Polyester, Rayon')}
                  value={f.choices}
                  onChange={(e) => update(i, { choices: e.target.value })}
                />
              ) : null}
            </fieldset>
          );
        })}
        <Button
          type="button"
          variant="outline"
          className="justify-self-start"
          disabled={fields.length >= MAX_CATEGORY_FIELDS}
          onClick={() => setFields([...fields, { key: '', label: '', type: 'text', choices: '', unit: '' }])}
        >
          <Plus /> {t('Tambah kolom')}
        </Button>
      </div>

      <SaveBar pending={save.isPending} error={error}>
        <Button type="button" variant="ghost" onClick={onDone}>
          {t('Batal')}
        </Button>
      </SaveBar>
    </form>
  );
}
