import {
  type ImportPreview,
  type ImportRow,
  importColumns,
  importPreviewSchema,
  importResultSchema,
  MAX_IMPORT_ROWS,
} from '@haichat/shared';
import { useMutation } from '@tanstack/react-query';
import { AlertTriangle, ArrowLeft, CheckCircle2, FileDown, Loader2, Upload } from 'lucide-react';
import Papa from 'papaparse';
import { useState } from 'react';
import { toast } from 'sonner';
import { Link, useLocation } from 'wouter';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { t } from '@/i18n';
import { api, errorMessage } from '@/lib/api';
import { missingColumns, normalizeHeader, rowsFromTable } from '@/lib/import-rows';
import { useInvalidateProducts } from '@/lib/products';
import { readFirstSheet } from '@/lib/xlsx';

// Contoh di template: data karangan.
const templateRows = [
  ['Kaos Anak', 'Kaos Polos Contoh', 'Kaos katun combed', 'Ukuran', 'S', '', '', '', '', 'KPC-S', '45000', '10'],
  ['Kaos Anak', 'Kaos Polos Contoh', '', 'Ukuran', 'M', '', '', '', '', 'KPC-M', '45000', '8'],
  ['Aksesori', 'Topi Contoh', 'Topi kanvas', '', '', '', '', '', '', 'TC-01', '35000', ''],
];

function downloadTemplate() {
  const csv = Papa.unparse({ fields: [...importColumns], data: templateRows });
  const url = URL.createObjectURL(new Blob([`﻿${csv}`], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = 'template-produk-haichat.csv';
  a.click();
  URL.revokeObjectURL(url);
}

/** Judul kolom dinormalkan: "Opsi 1" → "opsi_1", "Harga" → "harga". */
async function parseFile(file: File): Promise<ImportRow[]> {
  if (/\.xlsx$/i.test(file.name)) {
    return rowsFromTable(readFirstSheet(new Uint8Array(await file.arrayBuffer())));
  }
  if (/\.xls$/i.test(file.name)) {
    throw new Error(t('Format .xls lama belum didukung. Simpan ulang sebagai .xlsx atau CSV.'));
  }
  return parseCsv(file);
}

function parseCsv(file: File): Promise<ImportRow[]> {
  return new Promise((resolve, reject) => {
    Papa.parse<Record<string, string>>(file, {
      header: true,
      skipEmptyLines: 'greedy',
      transformHeader: normalizeHeader,
      complete: (result) => {
        const fields = result.meta.fields ?? [];
        if (!fields.includes('produk') || !fields.includes('harga')) {
          reject(new Error(missingColumns));
          return;
        }
        resolve(result.data);
      },
      error: (err) => reject(new Error(t('File tidak bisa dibaca: {alasan}', { alasan: err.message }))),
    });
  });
}

export function ImportPage() {
  const [, navigate] = useLocation();
  const invalidate = useInvalidateProducts();
  const [fileName, setFileName] = useState<string>();
  const [rows, setRows] = useState<ImportRow[]>([]);
  const [preview, setPreview] = useState<ImportPreview>();

  const check = useMutation({
    mutationFn: (data: ImportRow[]) =>
      api('/api/products/import/preview', importPreviewSchema, { method: 'POST', body: { rows: data } }),
    onSuccess: setPreview,
    onError: (err) => toast.error(errorMessage(err)),
  });
  const apply = useMutation({
    mutationFn: () => api('/api/products/import', importResultSchema, { method: 'POST', body: { rows } }),
    onSuccess: async (r) => {
      toast.success(t('Impor selesai: {baru} produk baru, {ubah} diperbarui', { baru: r.created, ubah: r.updated }));
      await invalidate();
      navigate('/produk');
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  async function onFile(file: File | undefined) {
    setPreview(undefined);
    if (!file) return;
    setFileName(file.name);
    try {
      const data = await parseFile(file);
      if (data.length > MAX_IMPORT_ROWS)
        throw new Error(t('Maksimal {jumlah} baris per impor', { jumlah: MAX_IMPORT_ROWS }));
      setRows(data);
      check.mutate(data);
    } catch (err) {
      setRows([]);
      toast.error(errorMessage(err));
    }
  }

  const created = preview?.products.filter((p) => p.action === 'create').length ?? 0;
  const updated = (preview?.products.length ?? 0) - created;
  const canImport = preview && preview.errors.length === 0 && preview.products.length > 0;

  return (
    <div className="mx-auto grid w-full max-w-3xl gap-4 px-4 py-6">
      <div className="flex items-center gap-2">
        <Button variant="ghost" size="icon" asChild>
          <Link href="/produk" aria-label={t('Kembali ke daftar produk')}>
            <ArrowLeft />
          </Link>
        </Button>
        <h1 className="text-xl font-semibold">{t('Impor produk')}</h1>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t('1. Siapkan file')}</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3 text-sm text-muted-foreground">
          <p>
            {t(
              'Satu baris = satu varian. Baris dengan nama produk yang sama digabung jadi satu produk. Kosongkan kolom stok bila tidak ingin dilacak. Produk yang namanya sudah ada akan diperbarui.',
            )}
          </p>
          <p>
            {t(
              'File Excel (.xlsx) bisa langsung dipilih; yang dibaca hanya lembar pertama. Dari Google Sheets: File → Download → .xlsx atau CSV.',
            )}
          </p>
          <Button variant="outline" className="justify-self-start" onClick={downloadTemplate}>
            <FileDown /> {t('Unduh template')}
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t('2. Pilih file')}</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3">
          <label className="flex min-h-24 cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border border-dashed p-4 text-center text-sm hover:bg-muted/50">
            <Upload className="size-5 text-muted-foreground" />
            {fileName ?? t('Ketuk untuk memilih file .xlsx atau .csv')}
            <input
              type="file"
              accept=".csv,text/csv,.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              className="sr-only"
              onChange={(e) => {
                onFile(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
          </label>
          {check.isPending ? (
            <p className="flex items-center gap-2 text-sm text-muted-foreground" role="status">
              <Loader2 className="size-4 animate-spin" /> {t('Memeriksa {jumlah} baris…', { jumlah: rows.length })}
            </p>
          ) : null}
        </CardContent>
      </Card>

      {preview ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">{t('3. Periksa hasil')}</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 text-sm">
            <ul className="grid gap-1">
              <li>{t('{jumlah} produk baru', { jumlah: created })}</li>
              <li>{t('{jumlah} produk diperbarui', { jumlah: updated })}</li>
              {preview.newCategories.length ? (
                <li>{t('Kategori baru: {daftar}', { daftar: preview.newCategories.join(', ') })}</li>
              ) : null}
            </ul>

            {preview.errors.length ? (
              <div className="grid gap-2">
                <p className="flex items-center gap-2 font-medium text-destructive">
                  <AlertTriangle className="size-4" />{' '}
                  {t('{jumlah} baris bermasalah', { jumlah: preview.errors.length })}
                </p>
                <div className="max-h-72 overflow-auto rounded-lg border">
                  <table className="w-full">
                    <thead className="sticky top-0 bg-card text-left text-xs text-muted-foreground">
                      <tr>
                        <th className="px-3 py-2 font-medium">{t('Baris')}</th>
                        <th className="px-3 py-2 font-medium">{t('Masalah')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {preview.errors.map((e) => (
                        <tr key={`${e.line}-${e.message}`} className="border-t bg-destructive/5">
                          <td className="px-3 py-2 tabular-nums">{e.line}</td>
                          <td className="px-3 py-2">{e.message}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="text-muted-foreground">{t('Perbaiki baris tersebut di file, lalu pilih file lagi.')}</p>
              </div>
            ) : (
              <p className="flex items-center gap-2 text-primary">
                <CheckCircle2 className="size-4" /> {t('Semua baris valid.')}
              </p>
            )}

            <Button
              className="justify-self-end"
              disabled={!canImport || apply.isPending}
              onClick={() => apply.mutate()}
            >
              {apply.isPending ? <Loader2 className="animate-spin" /> : <Upload />}{' '}
              {t('Impor {jumlah} produk', { jumlah: preview.products.length })}
            </Button>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
