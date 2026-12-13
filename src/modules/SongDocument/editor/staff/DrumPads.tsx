/**
 * Пади на клавіатурі редактора ударних (`SONG-158`): велика кнопка на кожен
 * удар набору — назва й літера, у порядку рядків сітки. Тап — удар у клітинку
 * курсора (ще раз — стерти); удари клітинки курсора підсвічені.
 */
import { drumPadsPx, padsPerRow, type Kit } from "./kits";
import { CURSOR } from "./shared";

/** `hits` — лінії ударів у клітинці курсора; курсора немає — `null`. */
export function DrumPads({ kit, hits, onHit }: { kit: Kit; hits: readonly number[] | null; onHit: (line: number) => void }) {
  return (
    <div className="grid gap-1.5 px-2 py-1.5" style={{ gridTemplateColumns: `repeat(${padsPerRow(kit)}, minmax(0, 1fr))`, height: drumPadsPx(kit) }} role="group" aria-label="Удари">
      {kit.voices.map((v) => {
        const on = !!hits?.includes(v.line);
        return (
          <button
            key={v.line}
            type="button"
            disabled={!hits}
            onClick={() => onHit(v.line)}
            aria-label={`${v.name} (${v.letter})`}
            aria-pressed={on}
            className="flex touch-manipulation items-center justify-center gap-2.5 rounded-xl border border-stone-400/40 text-stone-800 active:brightness-95 disabled:opacity-40"
            style={{ background: on ? CURSOR : "rgba(255, 255, 255, 0.55)" }}
          >
            <span className="text-xl font-semibold">{v.name}</span>
            <span className="font-mono text-base text-stone-500">{v.letter}</span>
          </button>
        );
      })}
    </div>
  );
}
