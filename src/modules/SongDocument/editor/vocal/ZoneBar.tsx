/**
 * Рядок над клавіатурою вокалу (`SONG-215`): що виділено і що скопійовано.
 *
 *   ▪ Приспів · 24 склади        [Копіювати] [Вставити] ✕   ← є виділення
 *   Скопійовано. Торкніться, куди вставити               ✕   ← скопіювали, місця ще не вибрали
 *   Скопійовано 24 склади                    [Вставити] ✕   ← вибрано склад
 */
import { X } from "lucide-react";
import { PAPER } from "../staff/shared";
import { syllablesWord } from "./useVocalZone";

type Props = {
  zone: { name: string | null; count: number } | null;
  /** Скільки складів скопійовано; 0 — нічого. */
  copied: number;
  onCopy: () => void;
  /** `null` — вставляти нічого чи нікуди. */
  onPaste: (() => void) | null;
  /** Зняти виділення, а без нього — забути скопійоване. */
  onClose: () => void;
};

const ACT = "h-10 shrink-0 touch-manipulation rounded-lg px-2 font-semibold text-teal-800 active:bg-black/10";

export function ZoneBar({ zone, copied, onCopy, onPaste, onClose }: Props) {
  if (!zone && !copied) return null;
  const close = zone ? "Зняти виділення" : "Забути скопійоване";
  return (
    <div data-vocal-zone="" className="shrink-0 border-t border-stone-300" style={{ background: PAPER }}>
      <div className="mx-auto flex w-full max-w-xl items-center gap-1 py-0.5 pr-1 pl-3 text-sm text-stone-700">
        {zone && <span aria-hidden className="mr-1 size-3 shrink-0 rounded-sm bg-blue-500/40" />}
        <span className="min-w-0 flex-1 truncate" role="status">
          {zone ? `${zone.name ?? "Виділено"} · ${syllablesWord(zone.count)}` : onPaste ? `Скопійовано ${syllablesWord(copied)}` : "Скопійовано. Торкніться, куди вставити"}
        </span>
        {zone && (
          <button type="button" onClick={onCopy} className={ACT}>
            Копіювати
          </button>
        )}
        {onPaste && (
          <button type="button" onClick={onPaste} className={ACT}>
            Вставити
          </button>
        )}
        <button type="button" onClick={onClose} aria-label={close} title={close} className="flex size-10 shrink-0 touch-manipulation items-center justify-center rounded-lg active:bg-black/10">
          <X className="size-4" />
        </button>
      </div>
    </div>
  );
}
