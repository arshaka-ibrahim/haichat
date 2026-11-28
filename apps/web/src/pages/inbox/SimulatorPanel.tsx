import { FlaskConical, Send } from 'lucide-react';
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
  if (!sim.data?.enabled) return null;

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
            if (!text.trim()) return;
            send.mutate({ chatId, name, text }, { onSuccess: () => setText('') });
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
          <div className="flex gap-2">
            <Input
              aria-label="Pesan pelanggan simulasi"
              placeholder="Tulis pesan…"
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
            <Button
              type="submit"
              size="icon"
              aria-label="Kirim pesan simulasi"
              disabled={send.isPending || !text.trim()}
            >
              <Send />
            </Button>
          </div>
        </form>
      ) : null}
    </div>
  );
}
