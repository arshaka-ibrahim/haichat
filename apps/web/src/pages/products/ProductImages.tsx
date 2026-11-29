import { MAX_PRODUCT_IMAGES } from '@haichat/shared';
import { ImagePlus, Loader2, Star, X } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { z } from 'zod';
import { t } from '@/i18n';
import { api, errorMessage } from '@/lib/api';
import { imageToDataUrl } from '@/lib/image';
import { cn } from '@/lib/utils';

const uploaded = z.object({ name: z.string() });

/** Foto produk: diunggah langsung saat dipilih, baru tersimpan di produk saat formulir disimpan. */
export function ProductImages({ images, onChange }: { images: string[]; onChange: (images: string[]) => void }) {
  const [uploading, setUploading] = useState(0);
  const room = MAX_PRODUCT_IMAGES - images.length - uploading;

  async function add(files: File[]) {
    const picked = files.slice(0, Math.max(0, room));
    if (files.length > picked.length) toast.error(t('Maksimal {jumlah} foto', { jumlah: MAX_PRODUCT_IMAGES }));
    if (!picked.length) return;
    setUploading((n) => n + picked.length);
    const names: string[] = [];
    for (const file of picked) {
      try {
        const image = await imageToDataUrl(file);
        names.push((await api('/api/products/images', uploaded, { method: 'POST', body: { image } })).name);
      } catch (err) {
        toast.error(errorMessage(err));
      } finally {
        setUploading((n) => n - 1);
      }
    }
    if (names.length) onChange([...images, ...names]);
  }

  return (
    <div className="grid gap-2">
      <ul className="grid grid-cols-3 gap-2 sm:grid-cols-5">
        {images.map((name, i) => (
          <li key={name} className="relative aspect-square overflow-hidden rounded-lg border bg-muted">
            <img
              src={`/api/media/${name}`}
              alt={t('Foto produk {nomor}', { nomor: i + 1 })}
              className="size-full object-cover"
            />
            {i === 0 ? (
              <span className="absolute bottom-1 left-1 rounded bg-background/90 px-1.5 py-0.5 text-[11px] font-medium">
                {t('Utama')}
              </span>
            ) : (
              <button
                type="button"
                aria-label={t('Jadikan foto utama')}
                className="absolute bottom-1 left-1 grid size-8 place-items-center rounded-full bg-background/90"
                onClick={() => onChange([name, ...images.filter((n) => n !== name)])}
              >
                <Star className="size-4" />
              </button>
            )}
            <button
              type="button"
              aria-label={t('Hapus foto {nomor}', { nomor: i + 1 })}
              className="absolute top-1 right-1 grid size-8 place-items-center rounded-full bg-background/90"
              onClick={() => onChange(images.filter((n) => n !== name))}
            >
              <X className="size-4" />
            </button>
          </li>
        ))}
        {Array.from({ length: uploading }, (_, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: penanda sementara selama unggah.
          <li key={`up-${i}`} className="grid aspect-square place-items-center rounded-lg border bg-muted">
            <Loader2 className="size-5 animate-spin text-muted-foreground" />
          </li>
        ))}
        {room > 0 ? (
          <li>
            <label
              className={cn(
                'grid aspect-square cursor-pointer place-items-center rounded-lg border border-dashed text-muted-foreground hover:bg-accent',
              )}
            >
              <span className="grid justify-items-center gap-1 text-xs">
                <ImagePlus className="size-5" />
                {t('Tambah foto')}
              </span>
              <input
                type="file"
                accept="image/*"
                multiple
                className="sr-only"
                onChange={(e) => {
                  const files = [...(e.target.files ?? [])];
                  e.target.value = '';
                  void add(files);
                }}
              />
            </label>
          </li>
        ) : null}
      </ul>
    </div>
  );
}
