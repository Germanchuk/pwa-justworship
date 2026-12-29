/**
 * Сітка чверті на клавіатурі редактора ударних (`SONG-158`): лише та чверть
 * такту, де курсор, — клітинками, у які легко влучити пальцем. Рядки — ті самі
 * й у тому ж порядку, що й у такті. Тап — удар у клітинку, ще раз — стерти.
 *
 *   Хет      ▮ ▯ ▯ ▯  ▮ ▯ ▯ ▯      ← 1/32; кожна друга блідіша: пишуть
 *   Робочий  ▯ ▯ ▯ ▯  ▯ ▯ ▯ ▯        здебільшого шістнадцятими; проміжок — вісімка
 *   Том 1    ▯ ▯ ▯ ▯  ▯ ▯ ▮ ▯
 *   …
 */
import { beatGridPx, type Kit } from "./kits";
import { INK } from "./shared";

/** Клітинок у вісімці. */
const EIGHTH = 4;

type Props = {
  kit: Kit;
  /** Клітинок у чверті й скільки з них є в такті: неповний скінчиться раніше. */
  cells: number;
  count: number;
  /** Удари чверті — «лінія:клітинка»; курсора немає — `null`. */
  hits: ReadonlySet<string> | null;
  onHit: (line: number, cell: number) => void;
};

export function BeatGrid({ kit, cells, count, hits, onHit }: Props) {
  return (
    <div className="flex flex-col gap-1 py-1 pr-1.5 pl-2" style={{ height: beatGridPx(kit) }} role="group" aria-label="Чверть">
      {kit.voices.map((v) => (
        <div key={v.line} className="flex min-h-0 flex-1 gap-0.5" role="group" aria-label={v.name} title={v.how}>
          <span className="flex w-17 shrink-0 items-center text-[15px] font-semibold leading-none text-stone-800">{v.name}</span>
          {Array.from({ length: cells }, (_, i) => {
            const on = !!hits?.has(`${v.line}:${i}`);
            return (
              <button
                key={i}
                type="button"
                disabled={!hits || i >= count}
                onClick={() => onHit(v.line, i)}
                aria-label={`${v.name}, ${i + 1}`}
                aria-pressed={on}
                className="min-w-0 flex-1 touch-manipulation rounded-md border border-stone-400/40 active:brightness-90 disabled:opacity-35"
                style={{ background: on ? INK : `rgba(255, 255, 255, ${i % 2 ? 0.3 : 0.85})`, marginLeft: i && i % EIGHTH === 0 ? 6 : undefined }}
              />
            );
          })}
        </div>
      ))}
    </div>
  );
}
