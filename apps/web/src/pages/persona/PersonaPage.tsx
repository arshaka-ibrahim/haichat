import {
  emojiLabels,
  MAX_PERSONA_EXAMPLES,
  type Persona,
  type PersonaState,
  type PersonaTemplateId,
  personaSchema,
  personaTemplateIds,
  personaTemplates,
  replyLengthLabels,
  toneLabels,
} from '@haichat/shared';
import { Eye, History, Loader2, MessageSquare, Plus, Save, Trash2 } from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { PageHeader } from '@/components/AppShell';
import { FormField } from '@/components/FormField';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { t } from '@/i18n';
import { errorMessage } from '@/lib/api';
import { usePersonaState, usePromptPreview, useRestorePersona, useSavePersona } from '@/lib/persona';
import { useSetupStatus } from '@/lib/queries';
import { cn } from '@/lib/utils';
import { selectClass } from '../products/ProductsPage';
import { type Bubble, Playground } from './Playground';

export function PersonaPage() {
  const state = usePersonaState();
  const conversation = useState<Bubble[]>([]);
  const status = useSetupStatus();
  if (state.isPending || status.isPending) {
    return (
      <div className="grid place-items-center py-16" role="status" aria-label={t('Memuat')}>
        <Loader2 className="size-6 animate-spin text-muted-foreground" />
      </div>
    );
  }
  if (state.isError) return <p className="px-4 py-6 text-sm text-destructive">{errorMessage(state.error)}</p>;
  const initial = state.data.current?.persona ?? {
    ...personaTemplates.umum.persona,
    businessDescription: status.data?.business?.type ?? '',
  };
  return (
    <PersonaEditor
      key={state.data.current?.id ?? 'baru'}
      initial={initial}
      state={state.data}
      conversation={conversation}
    />
  );
}

function Field({
  label,
  hint,
  children,
  htmlFor,
}: {
  label: string;
  hint?: string;
  htmlFor: string;
  children: ReactNode;
}) {
  return (
    <div className="grid gap-2">
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
      {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

function PersonaEditor({
  initial,
  state,
  conversation,
}: {
  initial: Persona;
  state: PersonaState;
  conversation: [Bubble[], React.Dispatch<React.SetStateAction<Bubble[]>>];
}) {
  const [persona, setPersona] = useState<Persona>(initial);
  const [tab, setTab] = useState<'form' | 'coba'>('form');
  const [error, setError] = useState<string>();
  const [template, setTemplate] = useState<PersonaTemplateId>('umum');
  const save = useSavePersona();
  const restore = useRestorePersona();
  const preview = usePromptPreview();
  const dirty = JSON.stringify(persona) !== JSON.stringify(state.current?.persona ?? null);

  const set = <K extends keyof Persona>(key: K, value: Persona[K]) => {
    setPersona((p) => ({ ...p, [key]: value }));
    setError(undefined);
    preview.reset();
  };
  const setMessage = (key: keyof Persona['messages'], value: string) =>
    set('messages', { ...persona.messages, [key]: value });

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const parsed = personaSchema.safeParse(persona);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message);
      return;
    }
    save.mutate(parsed.data);
  }

  const textarea = (id: string, key: 'tasks' | 'allowed' | 'forbidden' | 'handoffWhen', rows = 4) => (
    <Textarea id={id} rows={rows} value={persona[key]} onChange={(e) => set(key, e.target.value)} />
  );

  const form = (
    <form noValidate onSubmit={submit} className="grid gap-4">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t('Mulai dari template')}</CardTitle>
          <p className="text-sm text-muted-foreground">{t('Isi otomatis sesuai jenis usaha, lalu sesuaikan.')}</p>
        </CardHeader>
        <CardContent className="flex flex-col gap-2 sm:flex-row">
          <select
            aria-label={t('Template persona')}
            className={cn(selectClass, 'flex-1')}
            value={template}
            onChange={(e) => setTemplate(e.target.value as PersonaTemplateId)}
          >
            {personaTemplateIds.map((id) => (
              <option key={id} value={id}>
                {t(personaTemplates[id].label)}
              </option>
            ))}
          </select>
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              if (!window.confirm(t('Ganti semua isian dengan template? Isian yang belum disimpan akan hilang.')))
                return;
              setPersona({
                ...personaTemplates[template].persona,
                businessDescription: persona.businessDescription,
              });
            }}
          >
            {t('Terapkan template')}
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t('Identitas')}</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <FormField
            id="ai-name"
            label={t('Nama AI')}
            hint={t('Nama yang dipakai AI saat memperkenalkan diri.')}
            placeholder="Sari"
            value={persona.aiName}
            onChange={(e) => set('aiName', e.target.value)}
          />
          <FormField
            id="ai-role"
            label={t('Peran')}
            hint={t('Mis. customer service, admin toko.')}
            placeholder="customer service"
            value={persona.role}
            onChange={(e) => set('role', e.target.value)}
          />
          <div className="sm:col-span-2">
            <Field
              htmlFor="biz-desc"
              label={t('Tentang usaha')}
              hint={t(
                'Ceritakan singkat usaha Anda: apa yang dijual, keunggulan, siapa pelanggannya. Jangan tulis harga di sini.',
              )}
            >
              <Textarea
                id="biz-desc"
                rows={3}
                placeholder="Toko pakaian anak usia 2-8 tahun, bahan katun adem, sablon tidak mudah luntur."
                value={persona.businessDescription}
                onChange={(e) => set('businessDescription', e.target.value)}
              />
            </Field>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t('Gaya bicara')}</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <FormField
            id="greeting-word"
            label={t('Sapaan ke pelanggan')}
            hint={t('Mis. Kak, Bapak/Ibu, Sis.')}
            placeholder="Kak"
            value={persona.greetingWord}
            onChange={(e) => set('greetingWord', e.target.value)}
          />
          <Field htmlFor="tone" label={t('Nada')}>
            <select
              id="tone"
              className={selectClass}
              value={persona.tone}
              onChange={(e) => set('tone', e.target.value as Persona['tone'])}
            >
              {Object.entries(toneLabels).map(([v, l]) => (
                <option key={v} value={v}>
                  {t(l)}
                </option>
              ))}
            </select>
          </Field>
          <Field htmlFor="emoji" label={t('Emoji')}>
            <select
              id="emoji"
              className={selectClass}
              value={persona.emoji}
              onChange={(e) => set('emoji', e.target.value as Persona['emoji'])}
            >
              {Object.entries(emojiLabels).map(([v, l]) => (
                <option key={v} value={v}>
                  {t(l)}
                </option>
              ))}
            </select>
          </Field>
          <Field htmlFor="length" label={t('Panjang balasan')}>
            <select
              id="length"
              className={selectClass}
              value={persona.replyLength}
              onChange={(e) => set('replyLength', e.target.value as Persona['replyLength'])}
            >
              {Object.entries(replyLengthLabels).map(([v, l]) => (
                <option key={v} value={v}>
                  {t(l)}
                </option>
              ))}
            </select>
          </Field>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t('Tugas & batasan')}</CardTitle>
          <p className="text-sm text-muted-foreground">
            {t(
              'Satu poin per baris. Aturan keamanan (tidak mengarang harga, stok, diskon) selalu berlaku dan tidak perlu ditulis.',
            )}
          </p>
        </CardHeader>
        <CardContent className="grid gap-4">
          <Field htmlFor="tasks" label={t('Tugas AI')} hint={t('Apa saja yang dikerjakan AI.')}>
            {textarea('tasks', 'tasks')}
          </Field>
          <Field
            htmlFor="allowed"
            label={t('Boleh dilakukan')}
            hint={t('Mis. menawarkan produk lain bila stok habis.')}
          >
            {textarea('allowed', 'allowed', 3)}
          </Field>
          <Field
            htmlFor="forbidden"
            label={t('Tidak boleh dilakukan')}
            hint={t('Mis. membahas politik, membandingkan toko lain.')}
          >
            {textarea('forbidden', 'forbidden', 3)}
          </Field>
          <Field
            htmlFor="handoff"
            label={t('Kapan diteruskan ke admin')}
            hint={t('Situasi di mana AI berhenti dan menyerahkan chat ke staf.')}
          >
            {textarea('handoff', 'handoffWhen')}
          </Field>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t('Pesan baku')}</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4">
          <Field
            htmlFor="msg-greeting"
            label={t('Sambutan')}
            hint={t('Dipakai saat pelanggan baru pertama kali chat.')}
          >
            <Textarea
              id="msg-greeting"
              rows={2}
              value={persona.messages.greeting}
              onChange={(e) => setMessage('greeting', e.target.value)}
            />
          </Field>
          <Field htmlFor="msg-handoff" label={t('Saat diteruskan ke admin')}>
            <Textarea
              id="msg-handoff"
              rows={2}
              value={persona.messages.handedOff}
              onChange={(e) => setMessage('handedOff', e.target.value)}
            />
          </Field>
          <Field
            htmlFor="msg-complaint"
            label={t('Saat komplain atau refund')}
            hint={t('Dipakai bila chat diteruskan karena keluhan, barang rusak, atau permintaan refund.')}
          >
            <Textarea
              id="msg-complaint"
              rows={2}
              placeholder={t('Kosong: memakai permintaan maaf bawaan')}
              value={persona.messages.complaint}
              onChange={(e) => setMessage('complaint', e.target.value)}
            />
          </Field>
          <Field htmlFor="msg-hours" label={t('Di luar jam kerja')} hint={t('Jam kerja diatur di menu Info toko.')}>
            <Textarea
              id="msg-hours"
              rows={2}
              value={persona.messages.outsideHours}
              onChange={(e) => setMessage('outsideHours', e.target.value)}
            />
          </Field>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t('Contoh percakapan')}</CardTitle>
          <p className="text-sm text-muted-foreground">
            {t(
              'Contoh gaya balasan yang Anda inginkan. AI meniru gayanya, bukan angkanya: harga tetap diambil dari data.',
            )}
          </p>
        </CardHeader>
        <CardContent className="grid gap-3">
          {persona.examples.map((ex, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: contoh tidak punya id; urutan = identitas.
            <div key={i} className="grid gap-2 rounded-lg border p-3">
              <Field htmlFor={`ex-c-${i}`} label={t('Pelanggan')}>
                <Textarea
                  id={`ex-c-${i}`}
                  rows={2}
                  value={ex.customer}
                  onChange={(e) =>
                    set(
                      'examples',
                      persona.examples.map((x, j) => (j === i ? { ...x, customer: e.target.value } : x)),
                    )
                  }
                />
              </Field>
              <Field htmlFor={`ex-a-${i}`} label={persona.aiName || 'AI'}>
                <Textarea
                  id={`ex-a-${i}`}
                  rows={2}
                  value={ex.ai}
                  onChange={(e) =>
                    set(
                      'examples',
                      persona.examples.map((x, j) => (j === i ? { ...x, ai: e.target.value } : x)),
                    )
                  }
                />
              </Field>
              <Button
                type="button"
                variant="ghost"
                className="justify-self-end text-destructive"
                onClick={() =>
                  set(
                    'examples',
                    persona.examples.filter((_, j) => j !== i),
                  )
                }
              >
                <Trash2 /> {t('Hapus contoh')}
              </Button>
            </div>
          ))}
          {persona.examples.length < MAX_PERSONA_EXAMPLES ? (
            <Button
              type="button"
              variant="outline"
              className="justify-self-start"
              onClick={() => set('examples', [...persona.examples, { customer: '', ai: '' }])}
            >
              <Plus /> {t('Tambah contoh')}
            </Button>
          ) : null}
        </CardContent>
      </Card>

      {preview.data ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">{t('Pratinjau instruksi untuk AI')}</CardTitle>
          </CardHeader>
          <CardContent>
            <pre className="max-h-96 overflow-auto whitespace-pre-wrap rounded-lg bg-muted p-3 text-xs">
              {preview.data.prompt}
            </pre>
          </CardContent>
        </Card>
      ) : null}

      {state.history.length > 0 ? (
        <details className="rounded-xl border bg-card p-4 text-sm">
          <summary className="flex cursor-pointer items-center gap-2 font-medium">
            <History className="size-4" /> {t('Riwayat versi ({jumlah})', { jumlah: state.history.length })}
          </summary>
          <ul className="mt-3 grid gap-2">
            {state.history.map((h, i) => (
              <li key={h.id} className="flex items-center justify-between gap-2">
                <span>
                  {new Date(h.createdAt).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })} ·{' '}
                  {h.aiName}
                  {h.createdBy ? ` · ${h.createdBy}` : ''}
                  {i === 0 ? ` (${t('dipakai')})` : ''}
                </span>
                {i > 0 ? (
                  <Button
                    type="button"
                    variant="ghost"
                    disabled={restore.isPending}
                    onClick={() =>
                      window.confirm(t('Pulihkan versi ini? Isian yang belum disimpan akan hilang.')) &&
                      restore.mutate(h.id)
                    }
                  >
                    {t('Pulihkan')}
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        </details>
      ) : null}

      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}

      <div className="sticky bottom-16 flex items-center justify-between gap-2 rounded-xl border bg-card p-3 shadow-sm md:bottom-4">
        <Button type="button" variant="ghost" disabled={preview.isPending} onClick={() => preview.mutate(persona)}>
          {preview.isPending ? <Loader2 className="animate-spin" /> : <Eye />} {t('Pratinjau')}
        </Button>
        <div className="flex items-center gap-2">
          {dirty ? <span className="hidden text-xs text-muted-foreground sm:inline">{t('Belum disimpan')}</span> : null}
          <Button type="submit" disabled={save.isPending || !dirty}>
            {save.isPending ? <Loader2 className="animate-spin" /> : <Save />} {t('Simpan')}
          </Button>
        </div>
      </div>
    </form>
  );

  return (
    <div className="mx-auto grid w-full max-w-6xl gap-4 px-4 py-6">
      <PageHeader title={t('Persona AI')} description={t('Atur cara AI berbicara, lalu langsung coba hasilnya.')} />

      {/* HP: tab formulir / coba. Desktop: berdampingan. */}
      <div role="tablist" aria-label={t('Tampilan')} className="grid grid-cols-2 rounded-lg border p-1 lg:hidden">
        {(['form', 'coba'] as const).map((mode) => (
          <button
            key={mode}
            type="button"
            role="tab"
            aria-selected={tab === mode}
            className={cn(
              'flex min-h-11 items-center justify-center gap-2 rounded-md text-sm',
              tab === mode ? 'bg-accent font-medium text-accent-foreground' : 'text-muted-foreground',
            )}
            onClick={() => setTab(mode)}
          >
            {mode === 'form' ? (
              t('Formulir')
            ) : (
              <>
                <MessageSquare className="size-4" /> {t('Coba')}
              </>
            )}
          </button>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_24rem]">
        <div className={cn(tab === 'coba' && 'hidden lg:block')}>{form}</div>
        <div className={cn('lg:sticky lg:top-6 lg:h-[calc(100dvh-3rem)]', tab === 'form' && 'hidden lg:block')}>
          <Playground persona={persona} dirty={dirty} conversation={conversation} />
        </div>
      </div>
    </div>
  );
}
