/**
 * Лади на клавіатурі редактора табів (`SONG-140`): шість рядів — шість струн
 * (`e` згори) з ладами 0–24 і `x`, через кожен ряд — лінія струни; ряди
 * гортаються вбік разом. Лади колонки курсора підсвічені.
 */
import { TAB_STRINGS } from "../../model";
import { CURSOR } from "./shared";
import { PAD_BG } from "./StaffKeypad";

const FRETS = [...Array.from({ length: 25 }, (_, n) => String(n)), "x"];
/** Висота шести рядів — під неї панель функцій (`SONG-143`). */
export const TAB_FRETS_PX = 6 * 36;
/** Лінія струни через ряд ладів — як на стані. */
const STRING_LINE = "linear-gradient(transparent calc(50% - 0.5px), rgb(120 113 108 / 0.45) calc(50% - 0.5px), rgb(120 113 108 / 0.45) calc(50% + 0.5px), transparent calc(50% + 0.5px))";

/** `frets` — лад на кожній струні в колонці курсора (`null` — порожньо); курсора немає — `null`. */
export function TabFrets({ frets, onFret }: { frets: (string | null)[] | null; onFret: (string: number, fret: string) => void }) {
  return (
    <div className="overflow-x-auto overscroll-x-contain [scrollbar-width:none]">
      <div className="w-max min-w-full">
        {TAB_STRINGS.map((name, s) => (
          <div key={name + s} className="flex" style={{ background: STRING_LINE }} role="group" aria-label={`Струна ${name}`}>
            {FRETS.map((fret) => {
              const on = frets?.[s] === fret;
              return (
                <button
                  key={fret}
                  type="button"
                  disabled={!frets}
                  onClick={() => onFret(s, fret)}
                  aria-label={`Струна ${name}, лад ${fret}`}
                  aria-pressed={on}
                  className="flex h-9 w-10 shrink-0 touch-manipulation items-center justify-center disabled:opacity-40"
                >
                  <span className="rounded-md px-1.5 text-[19px] leading-7 text-stone-700" style={{ background: on ? CURSOR : PAD_BG }}>
                    {fret}
                  </span>
                </button>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}
