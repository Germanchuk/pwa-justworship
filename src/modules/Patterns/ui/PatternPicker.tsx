/**
 * Патерни на місці поля введення клавіатури (`PAT-3`): такти над ними видно,
 * тап ставить патерн у пісню. Показує лише ті, що лягають у такт пісні.
 */
import type { ReactNode } from "react";
import { staffBarTicks } from "#modules/SongDocument/model/staff";
import type { Pattern } from "../domain/pattern";
import { PatternThumb } from "./PatternThumb";

type Props = {
  /** Бібліотека; `null` — ще вантажиться чи (`failed`) не завантажилась. */
  patterns: readonly Pattern[] | null;
  failed: boolean;
  /** Повний такт пісні, тіки. */
  barTicks: number;
  /** Є куди ставити — курсор у такті. */
  enabled: boolean;
  onPick: (pattern: Pattern) => void;
};

export function PatternPicker({ patterns, failed, barTicks, enabled, onPick }: Props) {
  if (!patterns) return <Message>{failed ? "Патерни не завантажились. Перевірте зв'язок і відкрийте редактор знову." : "Завантажую патерни…"}</Message>;
  if (!patterns.length) return <Message>Патернів ще немає. Виділіть такти довгим тапом і натисніть «Зберегти патерн».</Message>;
  const fitting = patterns.filter((p) => staffBarTicks(p.timeSignature) === barTicks);
  const others = patterns.length - fitting.length;
  return (
    <div className="h-full overflow-y-auto overscroll-contain px-2 py-1.5">
      <div className="mx-auto grid max-w-xl grid-cols-2 gap-1.5">
        {fitting.map((p) => (
          <button
            key={p.id}
            type="button"
            disabled={!enabled}
            onClick={() => onPick(p)}
            className="flex min-w-0 touch-manipulation flex-col gap-1 rounded-lg bg-white/70 px-2 pt-1 pb-1.5 text-left active:bg-white disabled:opacity-50"
          >
            <span className="w-full truncate text-[13px] font-semibold leading-[18px] text-stone-800">{p.name}</span>
            <PatternThumb pattern={p} className="h-8 w-full rounded-[2px]" />
          </button>
        ))}
      </div>
      {others > 0 && <p className="mx-auto max-w-xl px-1 pt-2 text-[13px] text-stone-600">{fitting.length ? `Ще ${others} — для іншого розміру такту.` : "Усі ваші патерни — для іншого розміру такту."}</p>}
    </div>
  );
}

const Message = ({ children }: { children: ReactNode }) => <p className="mx-auto flex h-full max-w-xs items-center text-center text-[15px] leading-snug text-stone-700">{children}</p>;
