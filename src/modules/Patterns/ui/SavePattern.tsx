/** Виділені такти → патерн у бібліотеці (`PAT-2`): шторка з малюнком і назвою. */
import { useState, type FormEvent } from "react";
import { Drawer, DrawerContent, DrawerTitle } from "@/components/ui/drawer";
import { NAME_MAX, type Pattern, type PatternDraft } from "../domain/pattern";
import { PatternThumb } from "./PatternThumb";

type Props = {
  /** Що зберігаємо, чи чому не вийде. */
  source: Omit<PatternDraft, "name"> | { problem: string };
  /** Такий самий ритм у бібліотеці вже є. */
  same: Pattern | null;
  onSave: (draft: PatternDraft) => Promise<unknown>;
  onClose: () => void;
};

export function SavePattern({ source, same, onSave, onClose }: Props) {
  const [name, setName] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const draft = "problem" in source ? null : source;
  const problem = "problem" in source ? source.problem : same ? `Такий патерн уже є: «${same.name}».` : null;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!draft || !name.trim()) return;
    setSaving(true);
    setError(null);
    try {
      await onSave({ ...draft, name: name.trim() });
      onClose();
    } catch {
      setError("Не вдалося зберегти. Перевірте зв'язок і спробуйте ще раз.");
      setSaving(false);
    }
  };

  return (
    <Drawer open onOpenChange={(open) => !open && onClose()}>
      <DrawerContent aria-describedby={undefined} className="rounded-t-[20px] bg-[#f8f5eb] text-[#1e3a8a]" style={{ paddingBottom: "max(1rem, env(safe-area-inset-bottom))" }}>
        <form onSubmit={submit} className="mx-auto w-full max-w-md px-5 pt-3">
          <DrawerTitle className="pb-3 text-lg font-bold text-[#1e3a8a]">Новий патерн</DrawerTitle>
          {draft && <PatternThumb pattern={draft} className="mb-3 h-16 w-full rounded" />}
          {problem ? (
            <p className="mb-4 text-[15px] leading-snug text-stone-700">{problem}</p>
          ) : (
            <>
              <label htmlFor="new-pattern-name" className="mb-1.5 block text-[13px] font-bold text-stone-500">
                Назва
              </label>
              <input
                id="new-pattern-name"
                value={name}
                maxLength={NAME_MAX}
                autoFocus
                autoComplete="off"
                placeholder={draft?.instrument === "guitar" ? "Шістка" : "Бочка 4"}
                onChange={(e) => setName(e.target.value)}
                className="h-11 w-full rounded-xl border-[1.5px] border-[#3b82f6] bg-white px-3.5 text-base font-semibold text-[#1e3a8a] outline-none placeholder:font-normal placeholder:text-stone-400"
              />
              <p className="mx-0.5 mt-2 mb-4 text-[13px] leading-[18px] text-stone-500">Патерни — ваші: вони з вами в усіх піснях усіх гуртів.</p>
            </>
          )}
          {error && (
            <p role="alert" className="mb-3 text-[15px] text-destructive">
              {error}
            </p>
          )}
          <div className="flex gap-2.5">
            <button type="button" onClick={onClose} className="glass h-11 flex-1 rounded-xl text-[15px] font-semibold text-stone-900">
              {problem ? "Зрозуміло" : "Скасувати"}
            </button>
            {!problem && (
              <button type="submit" disabled={!name.trim() || saving} className="h-11 flex-[1.6] rounded-xl bg-primary text-[15px] font-bold text-primary-foreground disabled:opacity-50">
                {saving ? "Зберігаю…" : "Зберегти"}
              </button>
            )}
          </div>
        </form>
      </DrawerContent>
    </Drawer>
  );
}
