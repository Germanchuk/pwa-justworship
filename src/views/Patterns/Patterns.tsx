import { useState, type FormEvent } from "react";
import { useDispatch } from "react-redux";
import { PencilIcon, TrashIcon } from "@heroicons/react/24/outline";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { AppDispatch } from "#/store";
import { addNotificationWithTimeout } from "#layout/slices/notificationsSlice";
import { INSTRUMENTS, type PatternInstrument } from "#modules/Patterns/domain/instruments";
import { NAME_MAX, type Pattern } from "#modules/Patterns/domain/pattern";
import { PatternThumb } from "#modules/Patterns/ui/PatternThumb";
import { usePatterns } from "#modules/Patterns/usePatterns";
import { barsWord } from "#modules/SongDocument/editor/staff/shared";
import { KIND_NAMES } from "#modules/SongDocument/model";

/**
 * «Мої патерни» (`PAT-6`) — бібліотека користувача поза піснею: переглянути,
 * перейменувати, видалити. Нові зберігають у редакторі, з тактів пісні.
 */
export default function Patterns() {
  const { patterns, failed, rename, remove } = usePatterns();
  return (
    <div>
      <h1 className="text-3xl font-bold tracking-tight">Мої патерни</h1>
      {!patterns ? (
        <p className="mt-4 text-muted-foreground">{failed ? "Не вдалося завантажити патерни. Перевірте зв'язок." : "Завантаження…"}</p>
      ) : !patterns.length ? (
        <p className="mt-4 text-muted-foreground">
          Патернів ще немає. У редакторі кахона чи гітари виділіть такти довгим тапом і натисніть «Зберегти патерн» — він з'явиться тут і в кожній вашій пісні.
        </p>
      ) : (
        (Object.keys(INSTRUMENTS) as PatternInstrument[]).map((instrument) => {
          const own = patterns.filter((p) => p.instrument === instrument);
          return (
            own.length > 0 && (
              <section key={instrument} className="mt-4">
                <h2 className="text-base font-medium">{KIND_NAMES[instrument]}</h2>
                <ul className="mt-2 flex list-none flex-col gap-3 p-0">
                  {own.map((p) => (
                    <PatternRow key={p.id} pattern={p} onRename={(name) => rename(p.id, name)} onRemove={() => remove(p.id)} />
                  ))}
                </ul>
              </section>
            )
          );
        })
      )}
    </div>
  );
}

type RowProps = { pattern: Pattern; onRename: (name: string) => Promise<unknown>; onRemove: () => Promise<unknown> };

function PatternRow({ pattern, onRename, onRemove }: RowProps) {
  const dispatch = useDispatch<AppDispatch>();
  const [mode, setMode] = useState<"view" | "rename" | "remove">("view");
  const [name, setName] = useState(pattern.name);
  const [busy, setBusy] = useState(false);

  /** Дія на сервері; не вийшла — лишаємось, де були, і кажемо про це. */
  const run = async (action: () => Promise<unknown>, message: string) => {
    setBusy(true);
    try {
      await action();
      return true;
    } catch {
      dispatch(addNotificationWithTimeout({ message, type: "error" }));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const next = name.trim();
    if (!next) return;
    if (next === pattern.name || (await run(() => onRename(next), "Не вдалося перейменувати патерн"))) setMode("view");
  };

  return (
    <li className="rounded-xl border border-border p-3">
      {mode === "rename" ? (
        <form onSubmit={submit} className="flex items-center gap-2">
          <Input autoFocus aria-label="Назва патерна" value={name} maxLength={NAME_MAX} onChange={(e) => setName(e.target.value)} className="flex-1 text-base" />
          <Button type="submit" size="sm" disabled={busy || !name.trim()}>
            Зберегти
          </Button>
          <Button type="button" size="sm" variant="outline" onClick={() => setMode("view")}>
            Скасувати
          </Button>
        </form>
      ) : (
        <div className="flex items-center gap-1">
          <div className="min-w-0 flex-1">
            <p className="truncate font-semibold">{pattern.name}</p>
            <p className="text-sm text-muted-foreground">
              {barsWord(pattern.bars.length)} · {pattern.timeSignature}
            </p>
          </div>
          <Button variant="ghost" size="icon" aria-label={`Перейменувати «${pattern.name}»`} onClick={() => (setName(pattern.name), setMode("rename"))}>
            <PencilIcon className="size-5" />
          </Button>
          <Button variant="ghost" size="icon" aria-label={`Видалити «${pattern.name}»`} onClick={() => setMode("remove")}>
            <TrashIcon className="size-5" />
          </Button>
        </div>
      )}
      <PatternThumb pattern={pattern} className="mt-2 h-12 w-full rounded-[3px]" />
      {mode === "remove" && (
        <div className="mt-3">
          <p className="mb-2 text-sm text-muted-foreground">Патерн зникне з бібліотеки. Удари в піснях лишаться, зникне лише підпис над ними.</p>
          <div className="flex gap-2">
            <Button variant="destructive" size="sm" disabled={busy} onClick={() => run(onRemove, "Не вдалося видалити патерн")}>
              Так, видалити
            </Button>
            <Button variant="outline" size="sm" onClick={() => setMode("view")}>
              Скасувати
            </Button>
          </div>
        </div>
      )}
    </li>
  );
}
