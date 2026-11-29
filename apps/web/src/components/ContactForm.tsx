import { type Contact, contactUpdateSchema } from '@haichat/shared';
import { X } from 'lucide-react';
import { useId, useState } from 'react';
import { FormField } from '@/components/FormField';
import { Area, SaveBar } from '@/components/form-parts';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useContactTags, useSaveContact } from '@/lib/contacts';

/** Isian staf untuk satu kontak. Dipakai di halaman Kontak dan panel info di inbox. */
export function ContactForm({ contact, onSaved }: { contact: Contact; onSaved?: () => void }) {
  const uid = useId();
  const [customName, setCustomName] = useState(contact.customName ?? '');
  const [notes, setNotes] = useState(contact.notes);
  const [tags, setTags] = useState(contact.tags);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState<string>();
  const known = useContactTags();
  const save = useSaveContact();

  function addTag(raw: string) {
    const t = raw.trim().replace(/,$/, '').trim().toLowerCase();
    if (t && !tags.includes(t)) setTags([...tags, t]);
    setDraft('');
  }

  return (
    <form
      noValidate
      className="grid gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        const all = draft.trim() ? [...tags, draft.trim().toLowerCase()] : tags;
        const parsed = contactUpdateSchema.safeParse({ customName, notes, tags: all });
        if (!parsed.success) return setError(parsed.error.issues[0]?.message);
        setError(undefined);
        setDraft('');
        setTags(parsed.data.tags);
        save.mutate({ id: contact.id, body: parsed.data }, { onSuccess: onSaved });
      }}
    >
      <FormField
        id={`${uid}-name`}
        label="Nama panggilan"
        placeholder="mis. Bu Rina"
        hint={
          contact.profileName
            ? `Nama di WhatsApp: ${contact.profileName}. Kosongkan untuk memakai nama itu.`
            : undefined
        }
        value={customName}
        onChange={(e) => setCustomName(e.target.value)}
      />
      <div className="grid gap-2">
        <Label htmlFor={`${uid}-tag`}>Label</Label>
        {tags.length ? (
          <ul className="flex flex-wrap gap-2" aria-label="Label kontak">
            {tags.map((t) => (
              <li key={t}>
                <button
                  type="button"
                  className="flex min-h-11 items-center gap-1 rounded-full bg-muted px-3 text-sm"
                  aria-label={`Hapus label ${t}`}
                  onClick={() => setTags(tags.filter((x) => x !== t))}
                >
                  {t} <X className="size-3.5" />
                </button>
              </li>
            ))}
          </ul>
        ) : null}
        <Input
          id={`${uid}-tag`}
          list={`${uid}-tags`}
          placeholder="Ketik label lalu Enter, mis. reseller"
          value={draft}
          onChange={(e) => (e.target.value.endsWith(',') ? addTag(e.target.value) : setDraft(e.target.value))}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && draft.trim()) {
              e.preventDefault();
              addTag(draft);
            }
          }}
        />
        <datalist id={`${uid}-tags`}>
          {(known.data ?? [])
            .filter((t) => !tags.includes(t))
            .map((t) => (
              <option key={t} value={t} />
            ))}
        </datalist>
      </div>
      <Area
        id={`${uid}-notes`}
        label="Catatan internal"
        hint="Hanya terlihat oleh staf, tidak dikirim ke pelanggan maupun ke AI."
        placeholder="mis. Sudah transfer DP, minta kirim hari Sabtu"
        value={notes}
        onChange={setNotes}
      />
      <SaveBar pending={save.isPending} error={error} />
    </form>
  );
}
