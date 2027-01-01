import { useState, type FormEvent } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { personName, type Person } from "#modules/AuthenticatedUser/displayName";
import { bandApi, type BandInvite } from "#modules/Band/api/band";
import { bandErrorText } from "#modules/Band/inviteLink";

/**
 * Запросити людину (`BAND-50`, `BAND-51`): ім'я, Gmail чи обидва. Пошта вже має
 * акаунт — спершу питаємо, чи це та людина (`BAND-53`).
 */
export default function InviteForm({ bandId, onChanged }: { bandId: number | string; onChanged: (invite?: BandInvite) => void }) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [found, setFound] = useState<Person | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function send(addExisting = false) {
    setBusy(true);
    setError(null);
    try {
      const { data } = await bandApi.invite(bandId, { name, email, addExisting });
      if (data.account) {
        setFound(data.account);
        return;
      }
      setName("");
      setEmail("");
      setFound(null);
      onChanged(data.invite);
    } catch (err) {
      setFound(null);
      setError(bandErrorText(err));
    } finally {
      setBusy(false);
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    send();
  }

  return (
    <form onSubmit={submit} className="mb-4 flex flex-col gap-3 rounded-xl border border-border bg-background/60 p-3 shadow-xs">
      <h2 className="text-sm font-semibold text-foreground/70">Запросити в гурт</h2>
      <label className="flex flex-col gap-1 text-sm text-stone-600">
        Імʼя
        <Input value={name} maxLength={60} disabled={busy || !!found} onChange={(e) => setName(e.target.value)} />
      </label>
      <label className="flex flex-col gap-1 text-sm text-stone-600">
        Пошта Google
        <span className="flex items-center gap-1">
          <Input
            inputMode="email"
            autoCapitalize="none"
            autoCorrect="off"
            value={email}
            disabled={busy || !!found}
            onChange={(e) => setEmail(e.target.value)}
          />
          {!email.includes("@") && <span className="shrink-0 text-base text-stone-500 md:text-sm">@gmail.com</span>}
        </span>
      </label>
      {error && <p className="text-sm text-red-700">{error}</p>}
      {found ? (
        <>
          <p className="text-sm">
            З цією поштою в Just Worship уже є <b>{personName(found)}</b>. Додати в гурт?
          </p>
          <div className="flex gap-2">
            <Button size="sm" disabled={busy} onClick={() => send(true)} type="button">
              Додати
            </Button>
            <Button size="sm" variant="outline" disabled={busy} onClick={() => setFound(null)} type="button">
              Ні
            </Button>
          </div>
        </>
      ) : (
        <>
          <p className="text-xs text-stone-500">
            Досить чогось одного. З поштою гурт зʼявиться в людини сам, щойно вона ввійде через Google. Без пошти чи
            якщо людина вже в застосунку — надішліть їй посилання. Примітки їй можна лишати вже зараз.
          </p>
          <Button type="submit" size="sm" className="self-start" disabled={busy || (!name.trim() && !email.trim())}>
            Запросити
          </Button>
        </>
      )}
    </form>
  );
}
