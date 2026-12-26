/**
 * Вікно слова (`SONG-191`) — над кроком, у правці: слово вибраного складу
 * літера за літерою. Дотик між літерами ставить межу складів, дотик до межі —
 * прибирає її, тобто об'єднує склади. Де посеред слова починається акорд, межу
 * ставить він (`SONG-194`): над нею — його назва, а міняють її в Аркуші.
 *
 *   Н·е ┃ б·е ┃ с·а        ← ціль дотику — від середини літери до середини наступної
 *   ▔▔▔▔                   ← вибраний склад — кольором курсора
 */
import { cn } from "@/lib/utils";
import { turnAt, type SungWord } from "../../model";
import { CURSOR } from "../staff/shared";

type Props = {
  /** `undefined` — нічого не вибрано. */
  word: SungWord | undefined;
  /** Номер вибраного складу. */
  picked: string | null;
  /** Поставити чи прибрати межу перед літерою на місці `at` рядка слів. */
  onToggle: (at: number) => void;
};

export function VocalWord({ word, picked, onToggle }: Props) {
  if (!word) return <p className="flex h-12 items-center justify-center px-3 text-xs text-stone-500">Виберіть слово — тут його ділять на склади.</p>;
  const { cells, syllables } = word;
  const text = (from: number, to: number) => cells.flatMap((c) => (c.at >= from && c.at < to ? c.text : [])).join("");
  return (
    <div className="mx-auto flex h-12 max-w-xl items-center justify-center px-3" role="group" aria-label="Склади слова">
      {cells.map((c, i) => {
        const at = syllables.findIndex((s) => c.at >= s.from && c.at < s.to);
        const [before, own] = [syllables[at - 1], syllables[at]];
        const border = i > 0 && c.at === own.from;
        const last = i === cells.length - 1 || cells[i + 1].at >= own.to;
        const turn = i > 0 ? turnAt(word, c.at) : undefined;
        return (
          <span
            key={c.at}
            className={cn("relative flex h-9 max-w-8 min-w-0 flex-1 items-center justify-center text-xl select-none", c.at === own.from && "rounded-l-md", last && "rounded-r-md")}
            style={{ background: own.key === picked ? CURSOR : "rgb(255 255 255 / 0.7)" }}
          >
            {c.text}
            {turn && border && (
              <span title={`Тут починається ${turn.name} — межу пересувають разом з акордом в Аркуші`} className="absolute inset-y-0 right-full z-[1] flex w-[3px] translate-x-1/2 items-end">
                <span className="h-7 w-[3px] rounded-full bg-stone-500" />
                <span className="absolute top-0 left-1/2 -translate-x-1/2 -translate-y-1/2 text-[10px] leading-none font-semibold whitespace-nowrap text-stone-600">{turn.name}</span>
              </span>
            )}
            {i > 0 && !turn && (
              <button
                type="button"
                aria-pressed={border}
                aria-label={border ? `Об'єднати: ${text(before.from, before.to)} + ${text(own.from, own.to)}` : `Поділити: ${text(own.from, c.at)} | ${text(c.at, own.to)}`}
                onClick={() => onToggle(c.at)}
                className="absolute -inset-y-1.5 right-1/2 z-[1] flex w-full touch-manipulation items-center justify-center rounded active:bg-black/10"
              >
                <span className={cn("rounded-full", border ? "h-9 w-[3px] bg-[#1e3a8a]" : "size-1 bg-stone-400")} />
              </button>
            )}
          </span>
        );
      })}
    </div>
  );
}
