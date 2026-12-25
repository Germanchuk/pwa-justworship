/**
 * Осі прокрутки редакторів — для мітки фокусу (`focus.ts`), руху автоскролу
 * (`Autoscroll.tsx`) і спільного місця в пісні (`views/place.ts`, ADR-0024):
 * що гортається, де мітка, де стоять рядки пісні й як намалювати лінію мітки.
 *
 * Кожна вісь — у коробці свого вигляду (ADR-0025): Аркуш гортається згори
 * вниз рядками, смуга — убік часом, нотний стан — згори вниз тактами. До
 * 2026-12-20 Аркуш гортав саме вікно.
 */
import { STRIP_GUTTER } from "../editor/strip/Strip";
import type { TimedLine } from "./run";
import { focusAt, type Track } from "./focus";

/**
 * Де пісня: рядки згори вниз (вертикальний редактор), смуга вбік
 * (горизонтальний) чи такти згори вниз (таби й кахон на нотному стані).
 */
export type Where = "rows" | "strip" | "staff";

/** Де в смузі стоїть мить — частка видимої ширини пісні: зліва видно, що щойно пройшло (Герман 2026-12-09). */
export const AT = 0.25;

/**
 * Такти нотного стану: `data-staff-bar` — «рядок:тік», де такт починається.
 * Такт, що йде крізь кінець рядка (`SONG-174`), — один стан, а його частини —
 * `data-staff-part` («рядок:тік», `data-from` — від початку такту): у
 * звичайного такту це він сам, у розрізаного — прозорі смуги в ньому.
 */
const STAFF_BAR = "[data-staff-bar]";
const placeIn = (value: string | undefined) => {
  const [ln, tick] = (value ?? "").split(":").map(Number);
  return { ln, tick: tick || 0 };
};
const staffPartsOf = (box: HTMLElement, ln: number) => Array.from(box.querySelectorAll<HTMLElement>(`[data-staff-part^="${ln}:"]`));

/** Такт нотного стану, де мить `tick` рядка `ln`, і тік від початку такту; `null` — рядка на стані немає. */
export function staffSpot(box: HTMLElement, ln: number, tick: number): { bar: HTMLElement; inBar: number; ticks: number } | null {
  const parts = staffPartsOf(box, ln);
  if (!parts.length) return null;
  let i = 0;
  while (i + 1 < parts.length && placeIn(parts[i + 1].dataset.staffPart).tick <= tick) i++;
  const bar = parts[i].closest<HTMLElement>(STAFF_BAR)!;
  const ticks = Number(bar.dataset.ticks) || 1;
  const inBar = Number(parts[i].dataset.from) + tick - placeIn(parts[i].dataset.staffPart).tick;
  return { bar, inBar: Math.min(Math.max(inBar, 0), ticks), ticks };
}
/** Такт миті стоїть трохи нижче верху вигляду табів (до 2026-12-20 — під зоною «де ми»). */
const STAFF_TOP = 4;

/** Проліт рядка на осі, px від початку вмісту: аркуш — верх і низ, смуга — початок і кінець тактів, нотний стан — від першого такту до кінця останнього. */
export type Span = { a: number; b: number };

export type Axis = {
  read: () => number;
  write: (v: number) => void;
  max: number;
  /** Місце мітки — px від початку видимої області: центр вигляду, чверть ширини смуги, верх вигляду табів. */
  spot: number;
  /** Де рядок `ln` на осі, px від початку вмісту: вертикально — верх, у смузі — початок тактів, на нотному стані — верх першого такту. */
  pos: (ln: number) => number | null;
  /** Де мітка стоїть на останньому рядку, коли далі гортати нікуди: вертикально — низ рядка; немає — там само, де `pos`. */
  end?: (ln: number) => number | null;
  /** Проліт рядка `ln`; `null` — рядка не намальовано. */
  span: (ln: number) => Span | null;
  /** Рядок під точкою `c` вмісту. */
  lineAt: (c: number) => number | null;
  /**
   * Поставити лінію мітки на точку `c` вмісту (`SCROLL-1`): зараз лише міряє,
   * а пише — повернута функція. Так кілька виглядів у кадрі спершу всі
   * міряють, потім усі пишуть (`views/frame.ts`), і браузер не перераховує
   * стилі між ними.
   */
  show: (c: number) => (el: HTMLElement) => void;
  /**
   * Такт старту під точкою `c` (`SCROLL-46`): рядок і тік, де він починається
   * (у такті, що йде крізь кінець рядка, — у попередньому, `SONG-174`), і його
   * елементи — підсвітити (`markStartBar`). Немає — рядок стартує з початку (аркуш).
   */
  barAt?: (ln: number, c: number) => { ln: number; tick: number; els: HTMLElement[] } | null;
};

/** Такт, з якого стартує автоскрол (`SCROLL-46`), — та сама підсвітка, що й такти рядка в русі, лише одним тактом. */
const START_BAR = "box-shadow: inset 0 0 0 999px rgb(59 130 246 / 0.16), inset 0 -3px 0 rgb(59 130 246 / 0.7);";

/**
 * Правило підсвітки такту старту — стале, на екран одне; такт отримує чи
 * втрачає атрибут `data-start-bar`. До 2026-12-20 правило з адресою такту
 * переписувалось у `<style>` — і браузер щоразу перераховував стилі всього
 * документа, тисячі клітинок смуги на кожен такт під пальцем.
 * На нотному стані — шаром поверх такту: свої фони такту лишаються під ним.
 */
export const START_BAR_CSS = `[data-start-bar]:not([data-staff-bar]) { ${START_BAR} }
[data-staff-bar][data-start-bar]::before { content: ""; position: absolute; inset: 0; pointer-events: none; ${START_BAR} }`;

/** Підсвітити такт старту `next` (порожньо — жоден): попередній гасне. Лише записи — викликати після вимірів. */
export function markStartBar(mark: StartBarMark, next: HTMLElement[]) {
  const prev = mark.current;
  if (prev.length === next.length && next.every((el, i) => el === prev[i] && el.hasAttribute("data-start-bar"))) return;
  prev.forEach((el) => el.removeAttribute("data-start-bar"));
  next.forEach((el) => el.setAttribute("data-start-bar", ""));
  mark.current = next;
}
/** Підсвічений такт старту — його елементи: у смузі розрізаний кінцем рядка такт має два. */
export type StartBarMark = { current: HTMLElement[] };

/**
 * Рядок пісні в аркуші — від верху першого рядка тексту до низу останнього:
 * акорди, картки приміток над словами, слова (ADR-0013). Усі вони несуть той
 * самий `data-line`, тож рядок — це їх усі разом, а не перший. px від початку
 * вмісту коробки; `null` — рядка не видно.
 */
function rowSpan(box: HTMLElement, ln: number): Span | null {
  const els = box.querySelectorAll<HTMLElement>(`.song-row[data-line="${ln}"]`);
  if (!els.length) return null;
  let top = Infinity;
  let bottom = -Infinity;
  els.forEach((el) => {
    const r = el.getBoundingClientRect();
    top = Math.min(top, r.top);
    bottom = Math.max(bottom, r.bottom);
  });
  const origin = box.getBoundingClientRect().top - box.scrollTop;
  return { a: top - origin, b: bottom - origin };
}

function rowsAxis(box: HTMLElement): Axis {
  const height = box.clientHeight;
  const top = () => box.getBoundingClientRect().top;
  return {
    read: () => box.scrollTop,
    write: (v) => void (box.scrollTop = v),
    max: box.scrollHeight - height,
    spot: height / 2,
    // Мітка заходить у рядок на піксель: на самій межі вона читалась би як попередній.
    pos: (ln) => {
      const r = rowSpan(box, ln);
      return r && r.a + 1;
    },
    end: (ln) => {
      const r = rowSpan(box, ln);
      return r && r.b - 1;
    },
    span: (ln) => rowSpan(box, ln),
    lineAt: (c) => {
      const y = c - box.scrollTop + top();
      const rows = Array.from(box.querySelectorAll<HTMLElement>(".song-row[data-line]")).filter((r) => Number(r.dataset.line) >= 0);
      const hit = rows.find((r) => r.getBoundingClientRect().bottom > y) ?? rows[rows.length - 1];
      return hit ? Number(hit.dataset.line) : null;
    },
    show: (c) => {
      const r = box.getBoundingClientRect();
      const at = c - box.scrollTop;
      const width = box.clientWidth;
      return (el) => {
        el.style.transform = `translate(${r.left}px, ${r.top + at}px)`;
        el.style.width = `${width}px`;
        el.style.height = "1px";
        el.style.opacity = at < 0 || at > height ? "0" : "1";
      };
    },
  };
}

function stripAxis(box: HTMLElement): Axis {
  const left = () => box.getBoundingClientRect().left;
  const span = (ln: number): Span | null => {
    const cell = box.querySelector<HTMLElement>(`[data-strip-line="${ln}"]`);
    if (!cell) return null;
    const r = cell.getBoundingClientRect();
    const origin = left() - box.scrollLeft;
    return { a: r.left - origin, b: r.right - origin };
  };
  return {
    read: () => box.scrollLeft,
    write: (v) => void (box.scrollLeft = v),
    max: box.scrollWidth - box.clientWidth,
    spot: STRIP_GUTTER + (box.clientWidth - STRIP_GUTTER) * AT,
    pos: (ln) => span(ln)?.a ?? null,
    span,
    lineAt: (c) => {
      const x = c - box.scrollLeft + left();
      const cells = Array.from(box.querySelectorAll<HTMLElement>("[data-strip-line]"));
      const hit = cells.find((cell) => cell.getBoundingClientRect().right > x + 0.5) ?? cells[cells.length - 1];
      return hit ? Number(hit.dataset.stripLine) : null;
    },
    barAt: (ln, c) => {
      const cell = box.querySelector<HTMLElement>(`[data-strip-line="${ln}"]`);
      if (!cell) return null;
      const x = c - box.scrollLeft + left();
      const bars = Array.from(cell.children) as HTMLElement[];
      let b = bars.findIndex((bar) => bar.getBoundingClientRect().right > x + 0.5);
      if (b < 0) b = bars.length - 1;
      const key = bars[b]?.dataset.bar;
      if (!key) return null;
      return { ...placeIn(key), els: Array.from(box.querySelectorAll<HTMLElement>(`[data-strip-line] > [data-bar="${key}"]`)) };
    },
    show: (c) => {
      const r = box.getBoundingClientRect();
      const at = c - box.scrollLeft;
      const [width, height] = [box.clientWidth, box.clientHeight];
      return (el) => {
        el.style.transform = `translate(${r.left + at}px, ${r.top}px)`;
        el.style.width = "1px";
        el.style.height = `${height}px`;
        el.style.opacity = at < STRIP_GUTTER || at > width ? "0" : "1";
      };
    },
  };
}

function staffAxis(box: HTMLElement): Axis {
  const top = () => box.getBoundingClientRect().top;
  const span = (ln: number): Span | null => {
    const parts = staffPartsOf(box, ln);
    if (!parts.length) return null;
    const origin = top() - box.scrollTop;
    return { a: parts[0].getBoundingClientRect().top - origin, b: parts[parts.length - 1].getBoundingClientRect().bottom - origin };
  };
  return {
    read: () => box.scrollTop,
    write: (v) => void (box.scrollTop = v),
    max: box.scrollHeight - box.clientHeight,
    spot: STAFF_TOP,
    pos: (ln) => span(ln)?.a ?? null,
    span,
    lineAt: (c) => {
      const y = c - box.scrollTop + top();
      const bars = Array.from(box.querySelectorAll<HTMLElement>(STAFF_BAR));
      const hit = bars.find((bar) => bar.getBoundingClientRect().bottom > y + 0.5) ?? bars[bars.length - 1];
      return hit ? placeIn(hit.dataset.staffBar).ln : null;
    },
    barAt: (ln, c) => {
      const y = c - box.scrollTop + top();
      const bars = Array.from(box.querySelectorAll<HTMLElement>(`[data-staff-bar^="${ln}:"]`));
      const hit = bars.find((bar) => bar.getBoundingClientRect().bottom > y + 0.5) ?? bars[bars.length - 1];
      return hit ? { ...placeIn(hit.dataset.staffBar), els: [hit] } : null;
    },
    show: (c) => {
      const r = box.getBoundingClientRect();
      const y = r.top + c - box.scrollTop;
      const width = box.clientWidth;
      return (el) => {
        el.style.transform = `translate(${r.left}px, ${y}px)`;
        el.style.width = `${width}px`;
        el.style.height = "1px";
        el.style.opacity = "1";
      };
    },
  };
}

export const axisOf = (where: Where, box: HTMLElement | null): Axis | null => (!box ? null : where === "rows" ? rowsAxis(box) : where === "strip" ? stripAxis(box) : staffAxis(box));

/**
 * Межі мітки на осі: від першого рядка, що звучить, до останнього (`focus.ts`)
 * — з тих, що намальовані. Зі схованими акордами рядків лише з акордами
 * (вступ, програш) в аркуші немає зовсім; до 2.30.0 тоді, якщо пісня ними
 * починалась, мітки не було, екран за автоскролом не їхав, а кнопка не
 * стартувала (репетиція 2026-12-19).
 */
export function trackOf(axis: Axis, lines: TimedLine[]): Track | null {
  let first: number | null = null;
  for (let i = 0; i < lines.length && first === null; i++) first = axis.pos(lines[i].ln);
  let last: number | null = null;
  for (let i = lines.length - 1; i >= 0 && last === null; i--) last = (axis.end ?? axis.pos)(lines[i].ln);
  return first === null || last === null ? null : { max: axis.max, spot: axis.spot, first, last };
}

/**
 * Проліт рядка `lines[at]`, навіть якщо його не намальовано (сховані акорди в
 * аркуші — рядка лише з акордами немає; на нотному стані — рядка без тактів):
 * сховані рядки поспіль ділять між собою проміжок між сусідніми видимими за
 * своєю довжиною. Проміжку немає — голка чекає на межі, поки звучить схований
 * рядок, і рушає з наступним. `span` — проліт рядка за номером (може кешувати).
 */
export function spanAt(span: (ln: number) => Span | null, lines: TimedLine[], at: number): Span | null {
  const own = span(lines[at].ln);
  if (own) return own;
  let p = at - 1;
  let prev: Span | null = null;
  for (; p >= 0 && !(prev = span(lines[p].ln)); p--);
  let n = at + 1;
  let next: Span | null = null;
  for (; n < lines.length && !(next = span(lines[n].ln)); n++);
  if (!prev && !next) return null;
  const a = prev ? prev.b : next!.a;
  const b = next ? Math.max(a, next.a) : a;
  let before = 0;
  let all = 0;
  for (let i = p + 1; i < n; i++) {
    if (i < at) before += lines[i].ticks;
    all += lines[i].ticks;
  }
  const h = b - a;
  return { a: a + (h * before) / all, b: a + (h * (before + lines[at].ticks)) / all };
}

/**
 * Звідки стартує автоскрол — рядок під міткою (`SCROLL-3`), а в смузі й на
 * нотному стані — ще й такт під нею (`SCROLL-46`); `css` — підсвітка цього
 * такту. Тож стоп і новий старт продовжують з того самого місця. На краях
 * пісні мітка з'їжджає (`SCROLL-2`), тож скролом досяжний кожен рядок і такт.
 */
export function focusStart(
  where: Where,
  box: HTMLElement | null,
  lines: TimedLine[],
  /** Вісь і трек, уже зібрані в цьому кадрі: збирати їх удруге — двічі міряти рядки. */
  ready?: { axis: Axis; track: Track },
): { line: number; tick: number; bar: HTMLElement[] } | null {
  const axis = ready?.axis ?? axisOf(where, box);
  const track = ready?.track ?? (axis && trackOf(axis, lines));
  if (!axis || !track) return null;
  const c = focusAt(track, axis.read());
  const line = axis.lineAt(c);
  if (line === null) return null;
  // Рядок без часу під міткою — старт з наступного, що звучить, з його початку.
  const timed = lines.find((t) => t.ln >= line);
  const bar = timed?.ln === line ? axis.barAt?.(line, c) : null;
  return bar ? { line: bar.ln, tick: bar.tick, bar: bar.els } : { line, tick: 0, bar: [] };
}
