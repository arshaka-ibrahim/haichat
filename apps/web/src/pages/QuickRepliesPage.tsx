import { type QuickReply, quickReplyInputSchema } from '@haichat/shared';
import { Loader2, Pencil, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { PageHeader } from '@/components/AppShell';
import { FormField } from '@/components/FormField';
import { Area, SaveBar } from '@/components/form-parts';
import { Button } from '@/components/ui/button';
import { t } from '@/i18n';
import { errorMessage } from '@/lib/api';
import { useDeleteQuickReply, useQuickReplies, useSaveQuickReply } from '@/lib/contacts';

export function QuickRepliesPage() {
  const list = useQuickReplies();
  const del = useDeleteQuickReply();
  const [editing, setEditing] = useState<QuickReply | 'baru' | null>(null);

  return (
    <div className="mx-auto grid w-full max-w-2xl gap-4 px-4 py-6">
      <PageHeader
        title={t('Balasan cepat')}
        description={t('Ketik / di kolom balasan inbox untuk memakai teks ini. {nama} diganti nama pelanggan.')}
        actions={
          <Button onClick={() => setEditing('baru')} disabled={editing !== null}>
            <Plus /> {t('Tambah')}
          </Button>
        }
      />
      {editing === 'baru' ? <QuickReplyForm reply={null} onDone={() => setEditing(null)} /> : null}
      {list.isPending ? (
        <Loader2 className="size-5 animate-spin text-muted-foreground" />
      ) : list.isError ? (
        <p className="text-sm text-destructive">{errorMessage(list.error)}</p>
      ) : list.data.length === 0 && editing === null ? (
        <p className="text-sm text-muted-foreground">
          Belum ada balasan cepat. Contoh: pintasan <code>rekening</code> berisi cara pembayaran.
        </p>
      ) : (
        <ul className="grid gap-3">
          {list.data.map((r) =>
            editing !== 'baru' && editing?.id === r.id ? (
              <li key={r.id}>
                <QuickReplyForm reply={r} onDone={() => setEditing(null)} />
              </li>
            ) : (
              <li key={r.id} className="grid gap-1 rounded-lg border bg-card p-3">
                <div className="flex items-start justify-between gap-2">
                  <code className="pt-2.5 font-medium">/{r.shortcut}</code>
                  <div className="flex shrink-0">
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={t('Ubah /{pintasan}', { pintasan: r.shortcut })}
                      onClick={() => setEditing(r)}
                      disabled={editing !== null}
                    >
                      <Pencil />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={t('Hapus /{pintasan}', { pintasan: r.shortcut })}
                      onClick={() =>
                        window.confirm(t('Hapus balasan cepat /{pintasan}?', { pintasan: r.shortcut })) &&
                        del.mutate(r.id)
                      }
                    >
                      <Trash2 />
                    </Button>
                  </div>
                </div>
                <p className="whitespace-pre-wrap text-sm text-muted-foreground">{r.text}</p>
              </li>
            ),
          )}
        </ul>
      )}
    </div>
  );
}

function QuickReplyForm({ reply, onDone }: { reply: QuickReply | null; onDone: () => void }) {
  const [shortcut, setShortcut] = useState(reply?.shortcut ?? '');
  const [text, setText] = useState(reply?.text ?? '');
  const [error, setError] = useState<string>();
  const save = useSaveQuickReply();
  const key = reply?.id ?? 'baru';
  return (
    <form
      noValidate
      className="grid gap-3 rounded-lg border bg-card p-3"
      onSubmit={(e) => {
        e.preventDefault();
        const parsed = quickReplyInputSchema.safeParse({ shortcut: shortcut.replace(/^\//, ''), text });
        if (!parsed.success) return setError(parsed.error.issues[0]?.message);
        setError(undefined);
        save.mutate({ id: reply?.id ?? null, input: parsed.data }, { onSuccess: onDone });
      }}
    >
      <FormField
        id={`qr-shortcut-${key}`}
        label={t('Pintasan')}
        placeholder={t('mis. rekening')}
        hint={t('Huruf kecil, angka, atau tanda minus. Dipanggil dengan /pintasan.')}
        autoCapitalize="none"
        value={shortcut}
        onChange={(e) => setShortcut(e.target.value)}
      />
      <Area
        id={`qr-text-${key}`}
        label={t('Isi balasan')}
        placeholder={t('mis. Halo {nama}, pembayaran bisa lewat transfer bank atau QRIS ya.')}
        value={text}
        onChange={setText}
      />
      <SaveBar pending={save.isPending} error={error}>
        <Button type="button" variant="ghost" onClick={onDone}>
          {t('Batal')}
        </Button>
      </SaveBar>
    </form>
  );
}
