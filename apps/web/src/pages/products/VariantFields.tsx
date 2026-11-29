import { formatRupiah, MAX_OPTIONS, type ProductOption, parseRupiah } from '@haichat/shared';
import { Plus, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { t } from '@/i18n';
import { cn } from '@/lib/utils';

const show = (v: number | null) => (v === null ? '' : formatRupiah(v));

/** Input harga: bebas diketik ("12.500", "Rp12500"), dibaca saat fokus pindah. Kosong = harga tanya admin. */
export function PriceInput({
  value,
  onCommit,
  label,
  className,
}: {
  value: number | null;
  onCommit: (v: number | null) => void;
  label: string;
  className?: string;
}) {
  const [text, setText] = useState(show(value));
  const [invalid, setInvalid] = useState(false);
  useEffect(() => setText(show(value)), [value]);

  return (
    <Input
      inputMode="numeric"
      aria-label={label}
      aria-invalid={invalid || undefined}
      placeholder={t('Tanya admin')}
      className={cn('text-right tabular-nums', invalid && 'border-destructive', className)}
      value={text}
      onFocus={(e) => e.target.select()}
      onChange={(e) => {
        setText(e.target.value);
        setInvalid(false);
      }}
      onBlur={() => {
        if (!text.trim()) {
          if (value !== null) onCommit(null);
          return;
        }
        const parsed = parseRupiah(text);
        if (parsed === null) {
          setInvalid(true);
          return;
        }
        setText(formatRupiah(parsed));
        if (parsed !== value) onCommit(parsed);
      }}
    />
  );
}

/** Stok: kosong = tidak dilacak (selalu dianggap tersedia). */
export function StockInput({
  value,
  onCommit,
  label,
}: {
  value: number | null;
  onCommit: (v: number | null) => void;
  label: string;
}) {
  const [text, setText] = useState(value === null ? '' : String(value));
  useEffect(() => setText(value === null ? '' : String(value)), [value]);

  return (
    <Input
      inputMode="numeric"
      aria-label={label}
      placeholder={t('Tak dilacak')}
      className="text-right tabular-nums"
      value={text}
      onFocus={(e) => e.target.select()}
      onChange={(e) => setText(e.target.value.replace(/\D/g, ''))}
      onBlur={() => {
        const next = text === '' ? null : Number(text);
        if (next !== value) onCommit(next);
      }}
    />
  );
}

function splitValues(text: string): string[] {
  const out: string[] = [];
  for (const raw of text.split(',')) {
    const v = raw.trim();
    if (v && !out.some((o) => o.toLowerCase() === v.toLowerCase())) out.push(v);
  }
  return out;
}

interface Draft {
  name: string;
  values: string;
}

/**
 * Daftar opsi (mis. Ukuran: S, M, L). Perubahan diterapkan saat fokus meninggalkan kolom, supaya varian tidak
 * disusun ulang di tengah mengetik. `renames` memetakan nama opsi lama ke nama baru.
 */
export function OptionsEditor({
  options,
  onChange,
}: {
  options: ProductOption[];
  onChange: (options: ProductOption[], renames: Record<string, string>) => void;
}) {
  const [drafts, setDrafts] = useState<Draft[]>(() => toDrafts(options));
  useEffect(() => setDrafts(toDrafts(options)), [options]);

  function commit(next: Draft[]) {
    const renames: Record<string, string> = {};
    const result: ProductOption[] = [];
    next.forEach((d, i) => {
      const name = d.name.trim();
      const values = splitValues(d.values);
      if (!name || !values.length) return;
      const old = options[i]?.name;
      if (old && old !== name) renames[old] = name;
      result.push({ name, values });
    });
    const same = JSON.stringify(result) === JSON.stringify(options);
    if (!same) onChange(result, renames);
  }

  return (
    <div className="grid gap-3">
      {drafts.map((d, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: urutan opsi = identitasnya; draf belum punya id.
        <div key={i} className="grid gap-2 rounded-lg border p-3 sm:grid-cols-[10rem_1fr_auto] sm:items-end">
          <div className="grid gap-1.5">
            <Label htmlFor={`opt-name-${i}`}>{t('Jenis varian')}</Label>
            <Input
              id={`opt-name-${i}`}
              placeholder={t('Ukuran')}
              value={d.name}
              onChange={(e) => setDrafts(drafts.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))}
              onBlur={() => commit(drafts)}
            />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor={`opt-values-${i}`}>{t('Pilihan (pisahkan dengan koma)')}</Label>
            <Input
              id={`opt-values-${i}`}
              placeholder="S, M, L, XL"
              value={d.values}
              onChange={(e) => setDrafts(drafts.map((x, j) => (j === i ? { ...x, values: e.target.value } : x)))}
              onBlur={() => commit(drafts)}
            />
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={t('Hapus varian {nama}', { nama: d.name || i + 1 })}
            onClick={() => {
              const next = drafts.filter((_, j) => j !== i);
              setDrafts(next);
              commit(next);
            }}
          >
            <Trash2 />
          </Button>
        </div>
      ))}
      {drafts.length < MAX_OPTIONS ? (
        <Button
          type="button"
          variant="outline"
          className="justify-self-start"
          onClick={() => setDrafts([...drafts, { name: '', values: '' }])}
        >
          <Plus /> {drafts.length ? t('Tambah jenis varian lain') : t('Tambah varian')}
        </Button>
      ) : null}
    </div>
  );
}

function toDrafts(options: ProductOption[]): Draft[] {
  return options.map((o) => ({ name: o.name, values: o.values.join(', ') }));
}
