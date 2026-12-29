/**
 * Підсвітка шматка рядка Аркуша поверх тексту — складу, що звучить
 * (`SungNow`), чи акорду, на якому зараз кахон (`ChordNow`). Як і риски акордів
 * (`ChordGuides`), це той самий текст, невидимий, поверх справжнього: він
 * переноситься там само, тож місця міряти не треба, а тексту Slate підсвітка не
 * чіпає. Фарба множиться на папір: літери й підсвітку примітки під нею видно.
 */
import { Ghost } from "./Ghost";
import { FILL_LINE } from "./sheetFont";

/** `text` — показаний текст рядка трьома шматками: до підсвіченого, воно саме й після. */
export function Highlight({ text: [before, here, after], fill, ...data }: { text: readonly [string, string, string]; fill: string }) {
  return (
    <div {...data} aria-hidden contentEditable={false} className="pointer-events-none absolute inset-0 text-transparent mix-blend-multiply select-none">
      <Ghost text={before} />
      <span data-lit="" className="rounded-[4px] box-decoration-clone" style={{ background: fill, paddingBlock: FILL_LINE }}>
        <Ghost text={here} />
      </span>
      <Ghost text={after} />
    </div>
  );
}
