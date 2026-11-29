import {
  type LlmConnection,
  type LlmPresetId,
  type LlmRole,
  llmConnectionInputSchema,
  llmPresetIds,
  llmPresets,
} from '@haichat/shared';
import { CheckCircle2, ExternalLink, ListRestart, Loader2, Save, Trash2, XCircle, Zap } from 'lucide-react';
import { useState } from 'react';
import { PageHeader } from '@/components/AppShell';
import { FormField } from '@/components/FormField';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { t } from '@/i18n';
import { errorMessage } from '@/lib/api';
import { useDeleteLlm, useLlmModels, useLlmSettings, useSaveLlm, useTestLlm } from '@/lib/llm';
import { cn } from '@/lib/utils';
import { selectClass } from './products/ProductsPage';

export function ModelAiPage() {
  const settings = useLlmSettings();
  const [showFallback, setShowFallback] = useState(false);

  return (
    <div className="mx-auto grid w-full max-w-3xl gap-4 px-4 py-6">
      <PageHeader
        title={t('Model AI')}
        description={t('HaiChat memakai model AI pilihan Anda. Biaya pemakaian ditagih penyedia ke akun Anda.')}
      />
      {settings.isPending ? (
        <div className="grid place-items-center py-12" role="status" aria-label={t('Memuat')}>
          <Loader2 className="size-6 animate-spin text-muted-foreground" />
        </div>
      ) : settings.isError ? (
        <p className="text-sm text-destructive">{errorMessage(settings.error)}</p>
      ) : (
        <>
          <ConnectionCard
            key={settings.data.primary?.updatedAt ?? 'primary'}
            slot="primary"
            title={t('Model utama')}
            description={t('Dipakai untuk menjawab semua chat pelanggan.')}
            current={settings.data.primary}
          />
          {settings.data.fallback || showFallback ? (
            <ConnectionCard
              key={settings.data.fallback?.updatedAt ?? 'fallback'}
              slot="fallback"
              title={t('Model cadangan')}
              description={t('Dipakai otomatis bila model utama gagal atau kuotanya habis.')}
              current={settings.data.fallback}
              onCancel={settings.data.fallback ? undefined : () => setShowFallback(false)}
            />
          ) : settings.data.primary ? (
            <Button variant="outline" className="justify-self-start" onClick={() => setShowFallback(true)}>
              {t('Tambah model cadangan (opsional)')}
            </Button>
          ) : null}
        </>
      )}
    </div>
  );
}

interface Draft {
  preset: LlmPresetId;
  baseUrl: string;
  apiKey: string;
  model: string;
  vision: boolean;
}

function ConnectionCard({
  slot: role,
  title,
  description,
  current,
  onCancel,
}: {
  slot: LlmRole;
  title: string;
  description: string;
  current: LlmConnection | null;
  onCancel?: () => void;
}) {
  const [draft, setDraft] = useState<Draft>(() =>
    current
      ? { preset: current.preset, baseUrl: current.baseUrl, apiKey: '', model: current.model, vision: current.vision }
      : { preset: 'openai', baseUrl: llmPresets.openai.baseUrl, apiKey: '', model: '', vision: false },
  );
  const [error, setError] = useState<string>();
  const save = useSaveLlm(role);
  const remove = useDeleteLlm(role);
  const test = useTestLlm();
  const models = useLlmModels();
  const preset = llmPresets[draft.preset];
  // Key tersimpan hanya dipakai server bila URL tidak berubah.
  const savedKeyUsable = !!current?.hasApiKey && current.baseUrl === draft.baseUrl.replace(/\/+$/, '');

  const update = (patch: Partial<Draft>) => {
    setDraft((d) => ({ ...d, ...patch }));
    setError(undefined);
    test.reset();
  };

  function probeBody() {
    return {
      role,
      preset: draft.preset,
      baseUrl: draft.baseUrl,
      apiKey: draft.apiKey || undefined,
      model: draft.model,
      vision: draft.vision,
    };
  }

  function validate() {
    const parsed = llmConnectionInputSchema.safeParse({ ...draft, apiKey: draft.apiKey || undefined });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message);
      return null;
    }
    if (preset.needsApiKey && !draft.apiKey && !savedKeyUsable) {
      setError(t('API key wajib diisi'));
      return null;
    }
    return parsed.data;
  }

  const modelListId = `models-${role}`;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{title}</CardTitle>
        <p className="text-sm text-muted-foreground">{description}</p>
      </CardHeader>
      <CardContent>
        <form
          noValidate
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            const input = validate();
            if (input) save.mutate(input);
          }}
        >
          <div className="grid gap-2">
            <Label htmlFor={`preset-${role}`}>{t('Penyedia')}</Label>
            <select
              id={`preset-${role}`}
              className={selectClass}
              value={draft.preset}
              onChange={(e) => {
                const id = e.target.value as LlmPresetId;
                update({ preset: id, baseUrl: llmPresets[id].baseUrl, model: '' });
                models.reset();
              }}
            >
              {llmPresetIds.map((id) => (
                <option key={id} value={id}>
                  {t(llmPresets[id].label)}
                </option>
              ))}
            </select>
            {preset.hint ? <p className="text-xs text-muted-foreground">{t(preset.hint)}</p> : null}
          </div>

          <FormField
            id={`url-${role}`}
            label={t('URL API')}
            type="url"
            placeholder="https://…/v1"
            value={draft.baseUrl}
            onChange={(e) => update({ baseUrl: e.target.value })}
          />

          <div className="grid gap-2">
            <Label htmlFor={`key-${role}`}>{preset.needsApiKey ? t('API key') : t('API key (opsional)')}</Label>
            <Input
              id={`key-${role}`}
              type="password"
              autoComplete="off"
              placeholder={
                savedKeyUsable
                  ? t('Tersimpan (…{hint}). Kosongkan bila tidak diganti.', { hint: current?.apiKeyHint ?? '' })
                  : t('Tempel API key')
              }
              value={draft.apiKey}
              onChange={(e) => update({ apiKey: e.target.value })}
            />
            <p className="text-xs text-muted-foreground">
              {t('Disimpan terenkripsi dan tidak pernah ditampilkan lagi.')}
              {preset.keyUrl ? (
                <>
                  {' '}
                  <a
                    href={preset.keyUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 underline"
                  >
                    {t('Buat key di {penyedia}', { penyedia: preset.label })} <ExternalLink className="size-3" />
                  </a>
                </>
              ) : null}
            </p>
          </div>

          <div className="grid gap-2">
            <Label htmlFor={`model-${role}`}>{t('Model')}</Label>
            <div className="flex gap-2">
              <Input
                id={`model-${role}`}
                list={modelListId}
                placeholder={t('Ketik atau pilih dari daftar')}
                value={draft.model}
                onChange={(e) => update({ model: e.target.value })}
              />
              <Button
                type="button"
                variant="outline"
                aria-label={t('Muat daftar model')}
                disabled={models.isPending || !draft.baseUrl}
                onClick={() => models.mutate(probeBody())}
              >
                {models.isPending ? <Loader2 className="animate-spin" /> : <ListRestart />}
                <span className="hidden sm:inline">{t('Muat daftar')}</span>
              </Button>
            </div>
            <datalist id={modelListId}>
              {models.data?.models.map((m) => (
                <option key={m} value={m} />
              ))}
            </datalist>
            {models.data ? (
              <p className="text-xs text-muted-foreground">
                {t('{jumlah} model tersedia. Ketik untuk mencari.', { jumlah: models.data.models.length })}
              </p>
            ) : null}
          </div>

          <label className="flex min-h-11 items-start gap-3 text-sm">
            <input
              type="checkbox"
              className="mt-0.5 size-5 shrink-0 accent-primary"
              checked={draft.vision}
              onChange={(e) => update({ vision: e.target.checked })}
            />
            <span className="grid gap-0.5">
              <span className="font-medium">{t('Model ini bisa membaca gambar')}</span>
              <span className="text-xs text-muted-foreground">
                {t(
                  'Gambar dari pelanggan ikut dikirim ke model (maks. 2 terbaru per jawaban), mis. untuk menjawab "yang ini ada?". Aktifkan hanya untuk model yang mendukung gambar; menambah pemakaian token. Bila model menolak, AI tetap menjawab tanpa gambar.',
                )}
              </span>
            </span>
          </label>

          {test.data ? (
            <ul className="grid gap-2 rounded-lg border p-3 text-sm" aria-label={t('Hasil uji koneksi')}>
              {test.data.steps.map((s) => (
                <li key={s.id} className="flex gap-2">
                  {s.ok ? (
                    <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-primary" />
                  ) : (
                    <XCircle className="mt-0.5 size-4 shrink-0 text-destructive" />
                  )}
                  <div>
                    <p className="font-medium">
                      {t(s.label)}
                      {s.latencyMs !== null ? (
                        <span className="font-normal text-muted-foreground">
                          {' '}
                          · {t('{detik} dtk', { detik: (s.latencyMs / 1000).toFixed(1) })}
                        </span>
                      ) : null}
                    </p>
                    <p className={cn('text-muted-foreground', !s.ok && 'text-destructive')}>{s.message}</p>
                  </div>
                </li>
              ))}
            </ul>
          ) : null}

          {error ? (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          ) : null}

          <div className="flex flex-wrap justify-between gap-2">
            <div className="flex gap-2">
              {current && role === 'fallback' ? (
                <Button
                  type="button"
                  variant="ghost"
                  className="text-destructive"
                  disabled={remove.isPending}
                  onClick={() => window.confirm(t('Hapus model cadangan?')) && remove.mutate()}
                >
                  <Trash2 /> {t('Hapus')}
                </Button>
              ) : null}
              {onCancel ? (
                <Button type="button" variant="ghost" onClick={onCancel}>
                  {t('Batal')}
                </Button>
              ) : null}
            </div>
            <div className="flex gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={test.isPending}
                onClick={() => validate() && test.mutate(probeBody())}
              >
                {test.isPending ? <Loader2 className="animate-spin" /> : <Zap />} {t('Uji koneksi')}
              </Button>
              <Button type="submit" disabled={save.isPending}>
                {save.isPending ? <Loader2 className="animate-spin" /> : <Save />} {t('Simpan')}
              </Button>
            </div>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
