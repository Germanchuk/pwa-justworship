/**
 * Такт табів у редакторі для Акіма (`SONG-137`, `SONG-138`) — нотний стан на
 * всю ширину, як у табулатурних редакторах: шість струн (e згори), лади на
 * лініях, під станом — ритм (штилі, ребра, крапки, тріолі). Час іде пропорційно
 * ширині: такт — уся ширина, неповний останній — своя частка.
 *
 * Геометрія — CSS (`calc` від частки такту), без вимірів: JS лише переводить
 * тап у час такту.
 */
import { memo, type CSSProperties, type MouseEvent } from "react";
import { barRhythm, TAB_STRINGS, type TabColumn } from "../../model";

/** Поле назв струн ліворуч, відступи всередині такту, зсув знака від початку його часу. */
const GUT = 18;
const PAD = 8;
const HALF = 9;
/**
 * Висота смуги номера такту, крок між струнами, висота штиля. Стан щільний
 * (Герман 2026-12-12: «зменш відстань між тактами, щоб більше влазило»).
 */
const TOP = 13;
const GAP = 14;
const STEM_TOP = TOP + 5 * GAP + 5;
const STEM = 18;
const HEIGHT = STEM_TOP + STEM + 10;
export const PAPER = "#f8f5eb";
/** Курсор — як на скріні Германа: помаранчевий стовпчик. */
export const CURSOR = "#f3b443";
const INK = "#292524";
/** Тап у межах стількох px від знака — це його колонка. */
const HIT_PX = 13;

/** Лівий край часу `t` (від початку такту) серед `ticks` тіків такту. */
const x = (t: number, ticks: number, plus = 0) => `calc(${GUT + PAD + plus}px + (100% - ${GUT + 2 * PAD}px) * ${t / ticks})`;
/** Ширина проміжку `dt` тіків. */
const w = (dt: number, ticks: number) => `calc((100% - ${GUT + 2 * PAD}px) * ${dt / ticks})`;

type Props = {
  /** Номер такту в пісні: «3», неповний — «3.4». */
  label: string;
  /** Тіків у цьому такті (останній буває коротший) і в повному. */
  ticks: number;
  perBar: number;
  beat: number;
  /** Колонки такту, час — від початку такту. */
  columns: readonly TabColumn[];
  /** Курсор у цьому такті: час від початку такту і скільки він займає. */
  cursor: { time: number; span: number } | null;
  /** Правка: тап — курсор сюди (час від початку такту), прилиплий до колонки чи кратний `dur`. */
  onPick?: (time: number) => void;
  dur: number;
};

export const TabStaff = memo(function TabStaff({ label, ticks, perBar, beat, columns, cursor, onPick, dur }: Props) {
  const { notes, groups } = barRhythm(columns, ticks, beat);

  const onClick = (e: MouseEvent<HTMLDivElement>) => {
    if (!onPick) return;
    const r = e.currentTarget.getBoundingClientRect();
    const width = r.width - GUT - 2 * PAD;
    const px = e.clientX - r.left;
    const centre = (t: number) => GUT + PAD + (t / ticks) * width + HALF;
    const hit = columns.reduce<TabColumn | null>((best, c) => {
      const d = Math.abs(centre(c.time) - px);
      return d <= HIT_PX && (!best || d < Math.abs(centre(best.time) - px)) ? c : best;
    }, null);
    if (hit) return onPick(hit.time);
    const exact = Math.max(0, ((px - GUT - PAD) / width) * ticks);
    onPick(Math.min(Math.floor(exact / dur) * dur, Math.floor((ticks - 1) / dur) * dur));
  };

  const beamsAt = (k: number) => {
    const out: { from: number; to?: number; side?: -1 | 1 }[] = [];
    groups.forEach((g) => {
      if (g.length === 1) return;
      if (k === 1) return void out.push({ from: notes[g[0]].time, to: notes[g[g.length - 1]].time });
      g.forEach((i, j) => {
        if (notes[i].beams < k) return;
        const right = j + 1 < g.length && notes[g[j + 1]].beams >= k;
        const left = j > 0 && notes[g[j - 1]].beams >= k;
        if (right) out.push({ from: notes[i].time, to: notes[g[j + 1]].time });
        else if (!left) out.push({ from: notes[i].time, side: j === 0 ? 1 : -1 });
      });
    });
    return out;
  };
  const maxBeams = Math.max(0, ...notes.map((n) => n.beams));
  const beamY = (k: number) => STEM_TOP + STEM - 3 - (k - 1) * 5;

  return (
    <div
      className="relative select-none"
      style={{ height: HEIGHT, width: ticks < perBar ? `calc(${GUT}px + (100% - ${GUT}px) * ${ticks / perBar})` : "100%", cursor: onPick ? "pointer" : undefined }}
      onClick={onClick}
    >
      {cursor && (
        <div
          data-tab-cursor=""
          aria-hidden
          className="absolute rounded-[2px]"
          style={{ left: x(cursor.time, ticks), width: w(cursor.span, ticks), minWidth: 12, top: 0, bottom: 2, background: CURSOR, scrollMarginTop: 110, scrollMarginBottom: 12 }}
        />
      )}
      <span className="absolute text-[10px] leading-none text-slate-400" style={{ left: GUT + 2, top: 1 }}>
        {label}
      </span>
      {TAB_STRINGS.map((name, s) => (
        <div key={name + s}>
          <span className="absolute w-3 text-center font-mono text-[9px] leading-none text-stone-500" style={{ left: 2, top: TOP + s * GAP - 4 }}>
            {name}
          </span>
          <div className="absolute right-0 h-px bg-stone-400/70" style={{ left: GUT, top: TOP + s * GAP }} />
        </div>
      ))}
      <div className="absolute w-px bg-stone-500" style={{ left: GUT, top: TOP, height: 5 * GAP + 1 }} />
      <div className="absolute right-0 w-px bg-stone-500" style={{ top: TOP, height: 5 * GAP + 1 }} />
      {columns.flatMap((c) =>
        c.notes.map((n) => {
          const inCursor = !!cursor && cursor.time === c.time;
          return (
            <span
              key={n.key}
              className="absolute -translate-x-1/2 -translate-y-1/2 px-px font-mono text-[13px] font-medium leading-none tabular-nums"
              style={{ left: x(c.time, ticks, HALF), top: TOP + n.string * GAP, color: INK, background: inCursor ? CURSOR : PAPER }}
            >
              {n.fret}
            </span>
          );
        }),
      )}
      {notes.map((n) =>
        n.base >= 384 ? null : (
          <div key={`s${n.time}`}>
            <div className="absolute" style={{ ...stem, left: x(n.time, ticks, HALF), top: STEM_TOP, height: n.base >= 192 ? STEM / 2 : STEM }} />
            {n.dotted && <div className="absolute size-[3px] rounded-full" style={{ left: x(n.time, ticks, HALF + 4), top: STEM_TOP + STEM - 4, background: INK }} />}
          </div>
        ),
      )}
      {Array.from({ length: maxBeams }, (_, i) => i + 1).flatMap((k) =>
        beamsAt(k).map((b) => (
          <div
            key={`b${k}-${b.from}-${b.to ?? b.side}`}
            className="absolute"
            style={{
              ...beam,
              top: beamY(k),
              ...(b.to !== undefined
                ? { left: x(b.from, ticks, HALF), width: w(b.to - b.from, ticks) }
                : { left: x(b.from, ticks, b.side === 1 ? HALF : HALF - 7), width: 7 }),
            }}
          />
        )),
      )}
      {groups
        .filter((g) => g.length === 1)
        .flatMap(([i]) =>
          Array.from({ length: notes[i].beams }, (_, k) => (
            <div key={`f${notes[i].time}-${k}`} className="absolute origin-left" style={{ ...beam, height: 2, width: 8, left: x(notes[i].time, ticks, HALF), top: beamY(k + 1), transform: "rotate(-35deg)" }} />
          )),
        )}
      {tripletMarks(notes, groups).map(({ from, to }) => (
        <span
          key={`t${from}`}
          className="absolute -translate-x-1/2 text-[9px] italic leading-none text-stone-600"
          style={{ left: `calc(${x(from, ticks, HALF)} / 2 + ${x(to, ticks, HALF)} / 2)`, top: STEM_TOP + STEM + 1 }}
        >
          3
        </span>
      ))}
    </div>
  );
});

const stem: CSSProperties = { width: 1.25, background: INK };
const beam: CSSProperties = { height: 3, background: INK };

/** Де писати «3»: під групою, у якій усі — тріолі, чи під окремою тріольною нотою. */
function tripletMarks(notes: ReturnType<typeof barRhythm>["notes"], groups: number[][]) {
  const inGroup = new Set(groups.flat());
  return [
    ...groups.filter((g) => g.every((i) => notes[i].triplet)).map((g) => ({ from: notes[g[0]].time, to: notes[g[g.length - 1]].time })),
    ...notes.filter((n, i) => n.triplet && !inGroup.has(i)).map((n) => ({ from: n.time, to: n.time })),
  ];
}
