import { FlaskConical, ImagePlus, Send, X } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useSimulateCustomer, useSimulator } from '@/lib/inbox';

/** Kirim pesan sebagai pelanggan fiktif (hanya bila server berjalan dengan SIMULATOR=1). */
export function SimulatorPanel() {
  const sim = useSimulator();
  const send = useSimulateCustomer();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('Pelanggan Demo');
  const [chatId, setChatId] = useState('demo-1');
  const [text, setText] = useState('');
  const [image, setImage] = useState<string>();
  if (!sim.data?.enabled) return null;
  const canSend = !!text.trim() || !!image;

  return (
    <div className="relative">
      <Button variant="outline" size="default" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <FlaskConical /> Simulasi
      </Button>
      {open ? (
        <form
          className="absolute right-0 z-20 mt-2 grid w-72 gap-2 rounded-xl border bg-card p-3 shadow-lg"
          onSubmit={(e) => {
            e.preventDefault();
            if (!canSend) return;
            send.mutate(
              { chatId, name, text, image },
              {
                onSuccess: () => {
                  setText('');
                  setImage(undefined);
                },
              },
            );
          }}
        >
          <p className="text-xs text-muted-foreground">Kirim pesan sebagai pelanggan fiktif. Tidak lewat WhatsApp.</p>
          <div className="grid grid-cols-2 gap-2">
            <div className="grid gap-1">
              <Label htmlFor="sim-name" className="text-xs">
                Nama
              </Label>
              <Input id="sim-name" value={name} onChange={(e) => setName(e.target.value)} />
            </div>
            <div className="grid gap-1">
              <Label htmlFor="sim-chat" className="text-xs">
                ID chat
              </Label>
              <Input id="sim-chat" value={chatId} onChange={(e) => setChatId(e.target.value)} />
            </div>
          </div>
          {image ? (
            <div className="relative justify-self-start">
              <img src={image} alt="Gambar yang akan dikirim" className="max-h-24 rounded-md border" />
              <button
                type="button"
                aria-label="Hapus gambar"
                className="absolute -top-2 -right-2 grid size-7 place-items-center rounded-full border bg-card"
                onClick={() => setImage(undefined)}
              >
                <X className="size-3.5" />
              </button>
            </div>
          ) : null}
          <div className="flex gap-2">
            <label className="grid size-11 shrink-0 cursor-pointer place-items-center rounded-md border hover:bg-muted">
              <ImagePlus className="size-4" />
              <span className="sr-only">Lampirkan gambar</span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="sr-only"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (!file) return;
                  const reader = new FileReader();
                  reader.onload = () => setImage(String(reader.result));
                  reader.readAsDataURL(file);
                }}
              />
            </label>
            <Input
              aria-label="Pesan pelanggan simulasi"
              placeholder="Tulis pesan…"
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
            <Button type="submit" size="icon" aria-label="Kirim pesan simulasi" disabled={send.isPending || !canSend}>
              <Send />
            </Button>
          </div>
        </form>
      ) : null}
    </div>
  );
}
