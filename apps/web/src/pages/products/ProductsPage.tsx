import { formatRupiah, type ProductSummary, productStatusLabels } from '@haichat/shared';
import { Download, Loader2, Package, Plus, Sparkles, Tags, Upload } from 'lucide-react';
import { useDeferredValue, useState } from 'react';
import { Link, useLocation } from 'wouter';
import { PageHeader } from '@/components/AppShell';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { errorMessage } from '@/lib/api';
import { useCategories, useDemoProducts, useProducts } from '@/lib/products';
import { cn } from '@/lib/utils';

export const selectClass = 'min-h-11 rounded-md border border-input bg-card px-3 text-base md:text-sm';

function priceRange(p: ProductSummary) {
  return p.minPrice === p.maxPrice
    ? formatRupiah(p.minPrice)
    : `${formatRupiah(p.minPrice)} – ${formatRupiah(p.maxPrice)}`;
}

function stockText(p: ProductSummary) {
  return p.totalStock === null ? 'Tidak dilacak' : String(p.totalStock);
}

function StatusBadge({ status }: { status: ProductSummary['status'] }) {
  return (
    <span
      className={cn(
        'inline-flex rounded-full px-2 py-0.5 text-xs font-medium',
        status === 'active' ? 'bg-accent text-accent-foreground' : 'bg-muted text-muted-foreground',
      )}
    >
      {productStatusLabels[status]}
    </span>
  );
}

export function ProductsPage({ canEdit }: { canEdit: boolean }) {
  const [, navigate] = useLocation();
  const [search, setSearch] = useState('');
  const [categoryId, setCategoryId] = useState<number | undefined>();
  const q = useDeferredValue(search.trim());
  const products = useProducts({ q: q || undefined, categoryId });
  const categories = useCategories();
  const demo = useDemoProducts();

  const filtered = q !== '' || categoryId !== undefined;
  const isEmpty = products.data?.length === 0 && !filtered;

  return (
    <div className="mx-auto grid w-full max-w-5xl gap-4 px-4 py-6">
      <PageHeader
        title="Produk"
        description="AI hanya menjawab harga & stok dari data di sini."
        actions={
          canEdit && !isEmpty ? (
            <>
              <Button variant="outline" asChild>
                <a href="/api/products/export.csv" download>
                  <Download /> Ekspor
                </a>
              </Button>
              <Button variant="outline" asChild>
                <Link href="/produk/impor">
                  <Upload /> Impor
                </Link>
              </Button>
              <Button variant="outline" asChild>
                <Link href="/produk/kategori">
                  <Tags /> Kategori
                </Link>
              </Button>
              <Button asChild>
                <Link href="/produk/baru">
                  <Plus /> Tambah
                </Link>
              </Button>
            </>
          ) : null
        }
      />

      {isEmpty ? (
        <div className="grid justify-items-center gap-4 rounded-xl border border-dashed px-6 py-12 text-center">
          <Package className="size-10 text-muted-foreground" />
          <div className="grid gap-1">
            <p className="font-medium">Belum ada produk</p>
            <p className="text-sm text-muted-foreground">
              Tambahkan satu per satu, impor dari file Excel atau CSV, atau coba dengan data contoh.
            </p>
          </div>
          {canEdit ? (
            <div className="flex flex-wrap justify-center gap-2">
              <Button asChild>
                <Link href="/produk/baru">
                  <Plus /> Tambah produk
                </Link>
              </Button>
              <Button variant="outline" asChild>
                <Link href="/produk/impor">
                  <Upload /> Impor Excel/CSV
                </Link>
              </Button>
              <Button variant="ghost" onClick={() => demo.mutate()} disabled={demo.isPending}>
                {demo.isPending ? <Loader2 className="animate-spin" /> : <Sparkles />} Isi data contoh
              </Button>
            </div>
          ) : null}
        </div>
      ) : (
        <>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Input
              type="search"
              placeholder="Cari nama, deskripsi, atau SKU"
              aria-label="Cari produk"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <select
              aria-label="Filter kategori"
              className={cn(selectClass, 'sm:w-56')}
              value={categoryId ?? ''}
              onChange={(e) => setCategoryId(e.target.value ? Number(e.target.value) : undefined)}
            >
              <option value="">Semua kategori</option>
              {categories.data?.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.productCount})
                </option>
              ))}
            </select>
          </div>

          {products.isPending ? (
            <div className="grid place-items-center py-12" role="status" aria-label="Memuat produk">
              <Loader2 className="size-6 animate-spin text-muted-foreground" />
            </div>
          ) : products.isError ? (
            <p className="text-sm text-destructive">{errorMessage(products.error)}</p>
          ) : products.data.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">Tidak ada produk yang cocok.</p>
          ) : (
            <>
              {/* HP: kartu */}
              <ul className="grid gap-2 md:hidden">
                {products.data.map((p) => (
                  <li key={p.id}>
                    <Link href={`/produk/${p.id}`} className="grid gap-1 rounded-xl border bg-card p-4">
                      <div className="flex items-start justify-between gap-2">
                        <span className="font-medium">{p.name}</span>
                        <StatusBadge status={p.status} />
                      </div>
                      <span className="text-sm">{priceRange(p)}</span>
                      <span className="text-xs text-muted-foreground">
                        {p.categoryName ?? 'Tanpa kategori'} · {p.variantCount} varian ·{' '}
                        {p.totalStock === null ? 'stok tidak dilacak' : `stok ${p.totalStock}`}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>

              {/* Desktop: tabel */}
              <div className="hidden overflow-x-auto rounded-xl border bg-card md:block">
                <table className="w-full text-sm">
                  <thead className="border-b text-left text-xs text-muted-foreground">
                    <tr>
                      <th className="px-4 py-3 font-medium">Produk</th>
                      <th className="px-4 py-3 font-medium">Kategori</th>
                      <th className="px-4 py-3 text-right font-medium">Varian</th>
                      <th className="px-4 py-3 text-right font-medium">Harga</th>
                      <th className="px-4 py-3 text-right font-medium">Stok</th>
                      <th className="px-4 py-3 font-medium">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {products.data.map((p) => (
                      <tr
                        key={p.id}
                        className="cursor-pointer border-b last:border-0 hover:bg-muted/50"
                        onClick={() => navigate(`/produk/${p.id}`)}
                      >
                        <td className="px-4 py-3 font-medium">
                          <Link href={`/produk/${p.id}`} onClick={(e) => e.stopPropagation()}>
                            {p.name}
                          </Link>
                        </td>
                        <td className="px-4 py-3 text-muted-foreground">{p.categoryName ?? '–'}</td>
                        <td className="px-4 py-3 text-right tabular-nums">{p.variantCount}</td>
                        <td className="px-4 py-3 text-right tabular-nums">{priceRange(p)}</td>
                        <td className="px-4 py-3 text-right tabular-nums">{stockText(p)}</td>
                        <td className="px-4 py-3">
                          <StatusBadge status={p.status} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}
