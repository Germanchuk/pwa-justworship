/**
 * Такт табів у редакторі для Акіма (`SONG-137`, `SONG-138`) — нотний стан на
 * всю ширину, як у табулатурних редакторах: шість струн (e згори), лади на
 * лініях, паузи — класичними знаками посередині (`SONG-149`), під станом —
 * ритм (штилі, ребра, крапки, тріолі й квінтолі). Над станом і на ньому —
 * прийоми нот і знаки повтору (`SONG-144`, `SONG-145`). Час іде пропорційно
 * ширині: такт — уся ширина, неповний останній — своя частка.
 *
 * Довгий тап — виділити такт чи зняти (`SONG-147`), і в читанні. Голку
 * програвання (`data-needle`) показує й водить `AkimPlay`.
 *
 * Геометрія — CSS (`calc` від частки такту), без вимірів: JS лише переводить
 * тап у час такту.
 */
import { memo, useRef, type CSSProperties, type MouseEvent, type PointerEvent } from "react";
import { cn } from "@/lib/utils";
import { barRhythm, TAB_STRINGS, tabSnap, type TabColumn, type TabEffect } from "../../model";
import { GUT, HALF, PAD, w, x } from "./shared";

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
/** Вибрана нота (струна) в курсорі — темніша. */
const PICK = "#de8f14";
const INK = "#292524";
/** Виділений такт — блакитний. */
const SELECTED = "rgba(59, 130, 246, 0.16)";
/** Тап у межах стількох px від знака — це його колонка. */
const HIT_PX = 13;
/** Довгий тап — стільки мс без руху (рух далі за `SLOP_PX` — це прокрутка). */
const LONG_MS = 450;
const SLOP_PX = 8;


type Props = {
  /** Номер такту в пісні: «3», неповний — «3.4». */
  label: string;
  /** Тіків у цьому такті (останній буває коротший) і в повному. */
  ticks: number;
  perBar: number;
  beat: number;
  /** Колонки такту, час — від початку такту. */
  columns: readonly TabColumn[];
  /** Курсор у цьому такті: час від початку такту, скільки він займає, вибрана струна. */
  cursor: { time: number; span: number; string: number | null } | null;
  /** Знаки повтору такту. */
  repeats?: { start: boolean; end: boolean };
  /** Правка: тап — курсор сюди (час від початку такту, прилиплий до колонки чи межі `dur`) і на струну під пальцем. */
  onPick?: (time: number, string: number) => void;
  dur: number;
  /** Такт виділений (`SONG-147`). */
  selected?: boolean;
  /** Довгий тап — виділити такт чи зняти. */
  onSelect?: () => void;
};

export const TabStaff = memo(function TabStaff({ label, ticks, perBar, beat, columns, cursor, repeats, onPick, dur, selected, onSelect }: Props) {
  const { notes, groups } = barRhythm(columns, ticks, beat);
  const press = useRef<{ x: number; y: number; timer: number; fired: boolean } | null>(null);

  // Довгий тап: таймер з торкання; рух (прокрутка) чи відпустили раніше — звичайний тап.
  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (!onSelect || e.button !== 0) return;
    if (press.current && !press.current.fired) clearTimeout(press.current.timer);
    const p = { x: e.clientX, y: e.clientY, timer: 0, fired: false };
    p.timer = window.setTimeout(() => {
      p.fired = true;
      onSelect();
      if ("vibrate" in navigator) navigator.vibrate(12);
    }, LONG_MS);
    press.current = p;
  };
  const cancelPress = () => {
    if (press.current && !press.current.fired) {
      clearTimeout(press.current.timer);
      press.current = null;
    }
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const p = press.current;
    if (p && !p.fired && Math.hypot(e.clientX - p.x, e.clientY - p.y) > SLOP_PX) cancelPress();
  };

  const onClick = (e: MouseEvent<HTMLDivElement>) => {
    if (press.current?.fired) return void (press.current = null); // це був довгий тап
    if (!onPick) return;
    const r = e.currentTarget.getBoundingClientRect();
    const width = r.width - GUT - 2 * PAD;
    const px = e.clientX - r.left;
    const string = Math.min(5, Math.max(0, Math.round((e.clientY - r.top - TOP) / GAP)));
    const centre = (t: number) => GUT + PAD + (t / ticks) * width + HALF;
    const hit = columns.reduce<TabColumn | null>((best, c) => {
      const d = Math.abs(centre(c.time) - px);
      return d <= HIT_PX && (!best || d < Math.abs(centre(best.time) - px)) ? c : best;
    }, null);
    if (hit) return onPick(hit.time, string);
    onPick(tabSnap(((px - GUT - PAD) / width) * ticks, dur, ticks), string);
  };
  /** Звучить на екрані: від колонки до наступної чи кінця такту. */
  const shownOf = (i: number) => notes[i]?.shown ?? 0;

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
      className="relative select-none [-webkit-touch-callout:none]"
      style={{ height: HEIGHT, width: ticks < perBar ? `calc(${GUT}px + (100% - ${GUT}px) * ${ticks / perBar})` : "100%", cursor: onPick ? "pointer" : undefined }}
      onClick={onClick}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={cancelPress}
      onPointerCancel={cancelPress}
      onPointerLeave={cancelPress}
      onContextMenu={(e) => onSelect && e.preventDefault()}
    >
      {cursor && (
        <div
          data-tab-cursor=""
          aria-hidden
          className="absolute rounded-[2px]"
          style={{ left: x(cursor.time, ticks), width: w(cursor.span, ticks), minWidth: 12, top: 0, bottom: 2, background: CURSOR, scrollMarginTop: 110, scrollMarginBottom: 12 }}
        />
      )}
      {cursor && cursor.string !== null && (
        <div
          aria-hidden
          className="absolute rounded-[2px]"
          style={{ left: x(cursor.time, ticks), width: w(cursor.span, ticks), minWidth: 12, top: TOP + (cursor.string - 0.5) * GAP, height: GAP, background: PICK }}
        />
      )}
      <span className={cn("absolute text-[10px] leading-none", selected ? "font-bold text-blue-600" : "text-slate-400")} style={{ left: GUT + 2, top: 1 }}>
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
      {repeats?.start && <RepeatSign side="start" />}
      {repeats?.end && <RepeatSign side="end" />}
      {columns.flatMap((c, i) =>
        c.notes.map((n) => {
          const inCursor = !!cursor && cursor.time === c.time;
          const next = columns.slice(i + 1).find((o) => o.notes.some((m) => m.string === n.string))?.time ?? c.time + shownOf(i);
          return (
            <span key={n.key}>
              {n.effects && <NoteEffects effects={n.effects} string={n.string} left={x(c.time, ticks, HALF)} slide={w(next - c.time, ticks)} />}
              <span
                className="absolute -translate-x-1/2 -translate-y-1/2 px-px font-mono text-[13px] font-medium leading-none tabular-nums"
                style={{ left: x(c.time, ticks, HALF), top: TOP + n.string * GAP, color: INK, background: inCursor ? (cursor.string === n.string ? PICK : CURSOR) : PAPER }}
              >
                {n.fret}
              </span>
            </span>
          );
        }),
      )}
      {palmMutes(columns, shownOf).map(({ from, to }) => (
        <div key={`pm${from}`} aria-hidden className="absolute flex items-center gap-0.5" style={{ left: x(from, ticks, HALF - 7), width: `calc(${w(to - from, ticks)} + 7px)`, top: 0, height: 10 }}>
          <span className="text-[8px] font-semibold leading-none text-stone-700">P.M.</span>
          <span className="flex-1 border-t border-dashed border-stone-500" />
        </div>
      ))}
      {notes.map(
        (n) =>
          n.rest && (
            <div key={`r${n.time}`} aria-hidden data-tab-rest="" className="absolute -translate-x-1/2 -translate-y-1/2" style={{ left: x(n.time, ticks, HALF), top: TOP + 2.5 * GAP }}>
              <RestGlyph base={n.base} dotted={n.dotted} />
            </div>
          ),
      )}
      {notes.map((n) =>
        n.base >= 384 || n.rest ? null : (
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
      {tupletMarks(notes, groups).map(({ from, to, n }) => (
        <span
          key={`t${from}`}
          className="absolute -translate-x-1/2 text-[9px] italic leading-none text-stone-600"
          style={{ left: `calc(${x(from, ticks, HALF)} / 2 + ${x(to, ticks, HALF)} / 2)`, top: STEM_TOP + STEM + 1 }}
        >
          {n}
        </span>
      ))}
      <div data-needle="" aria-hidden className="absolute hidden w-[2px] -translate-x-1/2 rounded-full bg-red-500" style={{ top: TOP - 8, height: 5 * GAP + 16 }} />
      {/* Виділення — накладкою поверх, з множенням: тонує й підкладки ладів, а не лише папір між ними. */}
      {selected && <div aria-hidden data-tab-selected="" className="pointer-events-none absolute inset-y-0 right-0 rounded-sm mix-blend-multiply" style={{ left: GUT, background: SELECTED }} />}
    </div>
  );
});

const stem: CSSProperties = { width: 1.25, background: INK };
const beam: CSSProperties = { height: 3, background: INK };

/** Де писати «3» чи «5»: під групою, у якій усі — одна тріоль чи квінтоль, чи під окремою такою нотою. */
function tupletMarks(notes: ReturnType<typeof barRhythm>["notes"], groups: number[][]) {
  const inGroup = new Set(groups.flat());
  return [
    ...groups.filter((g) => notes[g[0]].tuplet && g.every((i) => notes[i].tuplet === notes[g[0]].tuplet)).map((g) => ({ from: notes[g[0]].time, to: notes[g[g.length - 1]].time, n: notes[g[0]].tuplet })),
    ...notes.filter((n, i) => n.tuplet && !n.rest && !inGroup.has(i)).map((n) => ({ from: n.time, to: n.time, n: n.tuplet })),
  ];
}

/** Поспіль колонки з P.M. на будь-якій ноті — одна позначка «P.M. - - -» над ними. */
function palmMutes(columns: readonly TabColumn[], shownOf: (i: number) => number) {
  const out: { from: number; to: number }[] = [];
  columns.forEach((c, i) => {
    if (!c.notes.some((n) => n.effects?.includes("pm"))) return;
    const last = out[out.length - 1];
    const prev = columns[i - 1];
    if (last && prev && last.to === prev.time + shownOf(i - 1) && prev.notes.some((n) => n.effects?.includes("pm"))) last.to = c.time + shownOf(i);
    else out.push({ from: c.time, to: c.time + shownOf(i) });
  });
  return out;
}

/** Хвиля вібрато — повторюваний візерунок. */
const WAVE = `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' width='8' height='5'><path d='M0 2.5 Q2 0 4 2.5 T8 2.5' fill='none' stroke='${INK}' stroke-width='1.2'/></svg>`)}")`;

/**
 * Прийоми ноти: бенд — стрілка вгору над стан з «full», реліз — стрілка вниз,
 * вібрато — хвиля над станом, слайд — коса риска до наступної ноти на цій
 * струні (`slide` — ширина до неї). `left` — центр знака ноти.
 */
function NoteEffects({ effects, string, left, slide }: { effects: readonly TabEffect[]; string: number; left: string; slide: string }) {
  const has = (e: TabEffect) => effects.includes(e);
  const y = TOP + string * GAP;
  const h = y - (TOP - 9);
  const bend = has("bend");
  const release = has("release");
  const up = has("slide-up");
  return (
    <>
      {(bend || release) && (
        <svg aria-hidden className="absolute overflow-visible" style={{ left: `calc(${left} + 6px)`, top: TOP - 9, width: 18, height: h }} fill="none" stroke={INK} strokeWidth="1.2">
          {bend && <path d={`M0 ${h - 2} Q7 ${h - 2} 7 2`} />}
          {bend && <polygon points="4.5,5 7,0 9.5,5" fill={INK} stroke="none" />}
          {release && <path d={bend ? `M7 2 Q14 2 14 ${h - 3}` : `M0 2 Q7 2 7 ${h - 3}`} />}
          {release && <polygon points={bend ? `11.5,${h - 5} 14,${h} 16.5,${h - 5}` : `4.5,${h - 5} 7,${h} 9.5,${h - 5}`} fill={INK} stroke="none" />}
        </svg>
      )}
      {bend && (
        <span aria-hidden className="absolute text-[7px] font-semibold leading-none text-stone-700" style={{ left: `calc(${left} + 15px)`, top: 0 }}>
          full
        </span>
      )}
      {has("vibrato") && <div aria-hidden className="absolute" style={{ left: `calc(${left} - 4px)`, width: `max(${slide}, 16px)`, top: TOP - 8, height: 5, backgroundImage: WAVE, backgroundRepeat: "repeat-x" }} />}
      {(up || has("slide-down")) && (
        <svg aria-hidden className="absolute" preserveAspectRatio="none" viewBox="0 0 10 8" style={{ left: `calc(${left} + 7px)`, width: `max(calc(${slide} - 14px), 6px)`, top: y - 4, height: 8 }}>
          <line x1="0" y1={up ? 8 : 0} x2="10" y2={up ? 0 : 8} stroke={INK} strokeWidth="1.3" vectorEffect="non-scaling-stroke" />
        </svg>
      )}
    </>
  );
}

/** Знак повтору на краю такту: товста й тонка риски, дві крапки всередину. */
function RepeatSign({ side }: { side: "start" | "end" }) {
  const at = (px: number): CSSProperties => (side === "start" ? { left: GUT + px } : { right: px });
  return (
    <>
      <div aria-hidden className="absolute" style={{ ...at(0), width: 3, top: TOP, height: 5 * GAP + 1, background: INK }} />
      <div aria-hidden className="absolute" style={{ ...at(4.5), width: 1, top: TOP, height: 5 * GAP + 1, background: INK }} />
      {[1.5, 3.5].map((k) => (
        <div key={k} aria-hidden className="absolute size-[4px] rounded-full" style={{ ...at(7), top: TOP + k * GAP - 2, background: INK }} />
      ))}
    </>
  );
}

/**
 * Пауза класичним знаком (`SONG-149`) у полі 16×28 з серединою на 14, як між
 * струнами G і D: ціла — брусок під лінією G, половинна — на лінії D, чверть —
 * злам, коротші — прапорці (восьма — один); крапка — праворуч. `ledger` —
 * намалювати й ту лінію (значок на клавіатурі, де стану немає).
 */
export function RestGlyph({ base, dotted, ledger }: { base: number; dotted: boolean; ledger?: boolean }) {
  const flags = base >= 96 ? 0 : Math.min(3, Math.round(Math.log2(96 / base)));
  return (
    <svg viewBox="0 0 16 28" width={16} height={28} className="block overflow-visible" fill={INK} stroke="none" aria-hidden>
      {base >= 384 && <rect x={3} y={7} width={9} height={4.5} />}
      {base >= 192 && base < 384 && <rect x={3} y={16.5} width={9} height={4.5} />}
      {ledger && base >= 192 && <line x1={0.5} x2={14.5} y1={base >= 384 ? 7 : 21} y2={base >= 384 ? 7 : 21} stroke={INK} strokeWidth={1.2} />}
      {base === 96 && <path d="M5.5 4 L10.2 9.6 L6.2 14 L10.6 19.2 Q4.6 17 7.6 24.5" fill="none" stroke={INK} strokeWidth={2.1} strokeLinecap="round" strokeLinejoin="round" />}
      {flags > 0 && <FlagRest flags={flags} />}
      {dotted && <circle cx={14.5} cy={base >= 192 ? 12 : 11} r={1.4} />}
    </svg>
  );
}

/** Пауза з прапорцями: косий штиль, на ньому — кульки з гачками; посередині поля. */
function FlagRest({ flags }: { flags: number }) {
  const step = 5.5;
  const height = step * flags + 9;
  const top = 14 - height / 2;
  const stemX = (y: number) => 11 - (y - top) * 0.25;
  return (
    <>
      <line x1={11} y1={top} x2={stemX(top + height)} y2={top + height} stroke={INK} strokeWidth={1.4} strokeLinecap="round" />
      {Array.from({ length: flags }, (_, k) => {
        const ay = top + step * k;
        const ax = stemX(ay);
        const [bx, by] = [ax - 5.6, ay + 2.4];
        return (
          <g key={k}>
            <circle cx={bx} cy={by} r={2.1} />
            <path d={`M${bx + 0.6} ${by + 2} Q${ax - 2.2} ${ay + 3.6} ${ax} ${ay}`} fill="none" stroke={INK} strokeWidth={1.3} />
          </g>
        );
      })}
    </>
  );
}
