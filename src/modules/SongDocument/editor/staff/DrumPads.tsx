/**
 * Пади на клавіатурі редактора ударних (`SONG-158`): колона широких кнопок у
 * порядку рядків сітки — назва удару і як його бити. Тап — удар у клітинку
 * курсора (ще раз — стерти); удари клітинки курсора підсвічені.
 */
import { drumPadsPx, type Kit } from "./kits";
import { CURSOR } from "./shared";

/** `hits` — лінії ударів у клітинці курсора; курсора немає — `null`. */
export function DrumPads({ kit, hits, onHit }: { kit: Kit; hits: readonly number[] | null; onHit: (line: number) => void }) {
  return (
    <div className="flex flex-col gap-1 px-2 py-1" style={{ height: drumPadsPx(kit) }} role="group" aria-label="Удари">
      {kit.voices.map((v) => {
        const on = !!hits?.includes(v.line);
        return (
          <button
            key={v.line}
            type="button"
            disabled={!hits}
            onClick={() => onHit(v.line)}
            aria-label={v.name}
            aria-pressed={on}
            className="flex min-h-0 flex-1 touch-manipulation items-center gap-3 rounded-xl border border-stone-400/40 px-3 text-left text-stone-800 active:brightness-95 disabled:opacity-40"
            style={{ background: on ? CURSOR : "rgba(255, 255, 255, 0.55)" }}
          >
            <span className="w-22 shrink-0 text-lg font-semibold leading-none">{v.name}</span>
            {v.how && <span className="min-w-0 truncate text-[13px] leading-tight text-stone-600">{v.how}</span>}
          </button>
        );
      })}
    </div>
  );
}
