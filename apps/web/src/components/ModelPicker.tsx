import { Check, ChevronDown, ListRestart, Loader2, Search } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { t } from '@/i18n';
import { cn } from '@/lib/utils';

interface Props {
  id: string;
  value: string;
  onChange: (model: string) => void;
  /** Daftar model dari penyedia; undefined bila belum dimuat. */
  models: string[] | undefined;
  loading: boolean;
  canLoad: boolean;
  onLoad: () => void;
}

// Daftar tampil di bawah kolom (bukan datalist bawaan browser) supaya mudah dibaca dan disentuh di HP.
export function ModelPicker({ id, value, onChange, models, loading, canLoad, onLoad }: Props) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (models) {
      setOpen(true);
      setQuery('');
    }
  }, [models]);

  const q = query.trim().toLowerCase();
  const shown = models?.filter((m) => m.toLowerCase().includes(q)) ?? [];

  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>{t('Model')}</Label>
      <div className="flex gap-2">
        <Input
          id={id}
          placeholder={t('Ketik nama model atau muat daftar')}
          autoComplete="off"
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
        <Button type="button" variant="outline" disabled={loading || !canLoad} onClick={onLoad}>
          {loading ? <Loader2 className="animate-spin" /> : <ListRestart />}
          {t('Muat daftar')}
        </Button>
      </div>

      {models && !open ? (
        <Button
          type="button"
          variant="ghost"
          className="justify-start px-2 text-muted-foreground"
          onClick={() => setOpen(true)}
        >
          <ChevronDown /> {t('Pilih dari daftar ({jumlah} model)', { jumlah: models.length })}
        </Button>
      ) : null}

      {models && open ? (
        <div className="rounded-md border">
          <div className="flex items-center justify-between gap-2 border-b px-3 py-2 text-xs text-muted-foreground">
            <span>{t('{jumlah} model tersedia', { jumlah: models.length })}</span>
            <button type="button" className="min-h-8 px-2 underline" onClick={() => setOpen(false)}>
              {t('Tutup')}
            </button>
          </div>
          {models.length > 6 ? (
            <div className="relative border-b">
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
              <input
                aria-label={t('Cari model')}
                placeholder={t('Cari model…')}
                className="h-11 w-full bg-transparent pr-3 pl-9 text-sm outline-none"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>
          ) : null}
          {models.length === 0 ? (
            <p className="px-3 py-3 text-sm text-muted-foreground">
              {t('Penyedia tidak memberikan daftar model. Ketik nama model secara manual.')}
            </p>
          ) : shown.length === 0 ? (
            <p className="px-3 py-3 text-sm text-muted-foreground">{t('Tidak ada model yang cocok.')}</p>
          ) : (
            <ul className="max-h-64 overflow-y-auto py-1">
              {shown.map((m) => (
                <li key={m}>
                  <button
                    type="button"
                    aria-pressed={m === value}
                    className={cn(
                      'flex min-h-11 w-full items-center gap-2 px-3 text-left text-sm break-all hover:bg-accent',
                      m === value && 'font-medium',
                    )}
                    onClick={() => {
                      onChange(m);
                      setOpen(false);
                    }}
                  >
                    <Check className={cn('size-4 shrink-0', m === value ? 'text-primary' : 'invisible')} />
                    {m}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}
    </div>
  );
}
