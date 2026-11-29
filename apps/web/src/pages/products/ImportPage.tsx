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
import { api, errorMessage } from '@/lib/api';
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
function normalizeHeader(h: string) {
  return h.trim().toLowerCase().replace(/\s+/g, '_');
}

const missingColumns = 'Kolom "produk" dan "harga" tidak ditemukan. Gunakan template yang disediakan.';

/** Baris pertama = judul kolom. Baris yang seluruhnya kosong dilewati, seperti pada CSV. */
export function rowsFromTable(table: string[][]): ImportRow[] {
  const [header = [], ...body] = table;
  const fields = header.map(normalizeHeader);
  if (!fields.includes('produk') || !fields.includes('harga')) throw new Error(missingColumns);
  return body
    .filter((cells) => cells.some((c) => c.trim() !== ''))
    .map((cells) => Object.fromEntries(fields.map((f, i) => [f, cells[i] ?? ''])) as ImportRow);
}

async function parseFile(file: File): Promise<ImportRow[]> {
  if (/\.xlsx$/i.test(file.name)) {
    return rowsFromTable(readFirstSheet(new Uint8Array(await file.arrayBuffer())));
  }
  if (/\.xls$/i.test(file.name)) {
    throw new Error('Format .xls lama belum didukung. Simpan ulang sebagai .xlsx atau CSV.');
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
      error: (err) => reject(new Error(`File tidak bisa dibaca: ${err.message}`)),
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
      toast.success(`Impor selesai: ${r.created} produk baru, ${r.updated} diperbarui`);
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
      if (data.length > MAX_IMPORT_ROWS) throw new Error(`Maksimal ${MAX_IMPORT_ROWS} baris per impor`);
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
          <Link href="/produk" aria-label="Kembali ke daftar produk">
            <ArrowLeft />
          </Link>
        </Button>
        <h1 className="text-xl font-semibold">Impor produk</h1>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">1. Siapkan file</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3 text-sm text-muted-foreground">
          <p>
            Satu baris = satu varian. Baris dengan nama produk yang sama digabung jadi satu produk. Kosongkan kolom stok
            bila tidak ingin dilacak. Produk yang namanya sudah ada akan diperbarui.
          </p>
          <p>
            File Excel (.xlsx) bisa langsung dipilih; yang dibaca hanya lembar pertama. Dari Google Sheets: File →
            Download → .xlsx atau CSV.
          </p>
          <Button variant="outline" className="justify-self-start" onClick={downloadTemplate}>
            <FileDown /> Unduh template
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">2. Pilih file</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3">
          <label className="flex min-h-24 cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border border-dashed p-4 text-center text-sm hover:bg-muted/50">
            <Upload className="size-5 text-muted-foreground" />
            {fileName ?? 'Ketuk untuk memilih file .xlsx atau .csv'}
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
              <Loader2 className="size-4 animate-spin" /> Memeriksa {rows.length} baris…
            </p>
          ) : null}
        </CardContent>
      </Card>

      {preview ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">3. Periksa hasil</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 text-sm">
            <ul className="grid gap-1">
              <li>{created} produk baru</li>
              <li>{updated} produk diperbarui</li>
              {preview.newCategories.length ? <li>Kategori baru: {preview.newCategories.join(', ')}</li> : null}
            </ul>

            {preview.errors.length ? (
              <div className="grid gap-2">
                <p className="flex items-center gap-2 font-medium text-destructive">
                  <AlertTriangle className="size-4" /> {preview.errors.length} baris bermasalah
                </p>
                <div className="max-h-72 overflow-auto rounded-lg border">
                  <table className="w-full">
                    <thead className="sticky top-0 bg-card text-left text-xs text-muted-foreground">
                      <tr>
                        <th className="px-3 py-2 font-medium">Baris</th>
                        <th className="px-3 py-2 font-medium">Masalah</th>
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
                <p className="text-muted-foreground">Perbaiki baris tersebut di file, lalu pilih file lagi.</p>
              </div>
            ) : (
              <p className="flex items-center gap-2 text-primary">
                <CheckCircle2 className="size-4" /> Semua baris valid.
              </p>
            )}

            <Button
              className="justify-self-end"
              disabled={!canImport || apply.isPending}
              onClick={() => apply.mutate()}
            >
              {apply.isPending ? <Loader2 className="animate-spin" /> : <Upload />} Impor {preview.products.length}{' '}
              produk
            </Button>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
