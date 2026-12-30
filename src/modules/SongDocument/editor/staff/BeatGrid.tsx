/**
 * Сітка чверті на клавіатурі редакторів ударних (`SONG-158`) і гітари
 * (`SONG-210`): лише та чверть такту, де курсор, — клітинками, у які легко
 * влучити пальцем. Рядки — ті самі й у тому ж порядку, що й у такті; у гітари
 * їх два набори — бій і перебір, — перемикач ліворуч. Тап — удар у клітинку,
 * ще раз — стерти.
 *
 *   Хет      ▮ ▯ ▯ ▯  ▮ ▯ ▯ ▯      ← 1/32; кожна друга блідіша: пишуть
 *   Робочий  ▯ ▯ ▯ ▯  ▯ ▯ ▯ ▯        здебільшого шістнадцятими; проміжок — вісімка
 *   Том 1    ▯ ▯ ▯ ▯  ▯ ▯ ▮ ▯
 *   …
 */
import type { Kit, Voice } from "./kits";
import { CURSOR, INK } from "./shared";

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
  /** Гітара: на клавіатурі удари (бій), а не струни (перебір). */
  strum: boolean;
  onStrum: (strum: boolean) => void;
};

export function BeatGrid({ kit, strum, onStrum, ...grid }: Props) {
  const rows = strum && kit.strokes ? kit.strokes : kit.voices;
  return (
    <div className="mx-auto flex h-full max-w-xl">
      {kit.strokes && (
        <div className="flex w-9 shrink-0 flex-col gap-1 py-1 pl-1.5" role="radiogroup" aria-label="Чим грати">
          {[true, false].map((on) => (
            <button
              key={String(on)}
              type="button"
              role="radio"
              aria-checked={strum === on}
              onClick={() => onStrum(on)}
              className="flex min-h-0 flex-1 touch-manipulation items-center justify-center rounded-md text-[13px] font-semibold text-stone-800"
              style={{ background: strum === on ? CURSOR : "rgba(255, 255, 255, 0.4)" }}
            >
              <span className="rotate-180 [writing-mode:vertical-rl]">{on ? "Бій" : "Перебір"}</span>
            </button>
          ))}
        </div>
      )}
      <Rows rows={rows} {...grid} />
    </div>
  );
}

function Rows({ rows, cells, count, hits, onHit }: Pick<Props, "cells" | "count" | "hits" | "onHit"> & { rows: readonly Omit<Voice, "short">[] }) {
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-1 py-1 pr-1.5 pl-2" role="group" aria-label="Чверть">
      {rows.map((v) => (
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
