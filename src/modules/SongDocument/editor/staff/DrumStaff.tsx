/**
 * Такт ударних у редакторі ударних (`SONG-156`, `SONG-157`) — п'ятилінійний
 * нотний стан на всю ширину, як у нотах барабанів: кожен удар набору — на своєму
 * місці стану (`kits.ts`), голівкою-кружком чи хрестиком; колонка — один штиль
 * угору від найнижчої голівки до ребра над станом; восьмі й коротші в долі — під
 * спільним ребром, одна — з прапорцем. Половинна — порожня голівка, ціла — ще й
 * без штиля; паузи — класичними знаками посередині. Ліворуч — літери ударів на
 * їхніх місцях, як назви струн у табів. Час іде пропорційно ширині.
 *
 * Решта — як у такті табів (`TabStaff`): курсор-стовпчик, бліді лінії вибраної
 * тривалості, знаки повтору, довгий тап — виділити, голка програвання.
 *
 * Геометрія — CSS (`calc` від частки такту), без вимірів: JS лише переводить
 * тап у час такту.
 */
import { memo, type MouseEvent } from "react";
import { cn } from "@/lib/utils";
import { barRhythm, snapTime, type StaffColumn } from "../../model";
import type { Kit, Voice } from "./kits";
import { BeatLines, Beams, RepeatSign, RestGlyph } from "./parts";
import { barWidth, CURSOR, GUT, HALF, HIT_PX, INK, PAD, SELECTED, tupletMarks, useLongPress, w, x } from "./shared";

/** Пів проміжку між лініями стану — крок місця удару. */
const STEP = 5;
/** Верх першого ребра; найкоротший штиль — від найвищої можливої голівки до нього. */
const BEAM_TOP = 14;
const STEM_MIN = 22;
/** Штиль — по правому краю голівки; голівка, що впирається в сусідню, — по той бік штиля. */
const STEM_DX = 4.6;
const FLIP_DX = 9.2;

/** Вертикаль такту набору: де стан, де голівка удару `pos`, висота такту. */
function geometry(kit: Kit) {
  const top = Math.min(0, ...kit.voices.map((v) => v.pos));
  const bottom = Math.max(8, ...kit.voices.map((v) => v.pos));
  const staffTop = BEAM_TOP + STEM_MIN - top * STEP;
  const y = (pos: number) => staffTop + pos * STEP;
  return { staffTop, y, top, bottom, height: y(bottom) + (bottom > 8 ? 4 : 0) + 9 };
}

type Props = {
  kit: Kit;
  /** Номер такту в пісні: «3», неповний — «3.4». */
  label: string;
  /** Тіків у цьому такті (останній буває коротший) і в повному. */
  ticks: number;
  perBar: number;
  beat: number;
  /** Колонки такту, час — від початку такту. */
  columns: readonly StaffColumn[];
  /** Курсор у цьому такті: час від початку такту і скільки він займає. */
  cursor: { time: number; span: number } | null;
  repeats?: { start: boolean; end: boolean };
  /** Правка: тап — курсор сюди (час від початку такту, прилиплий до колонки чи межі `dur`). */
  onPick?: (time: number) => void;
  /** Вибрана тривалість — бліді лінії такту (`SONG-154`), лише в правці. */
  dur: number;
  selected?: boolean;
  onSelect?: () => void;
};

export const DrumStaff = memo(function DrumStaff({ kit, label, ticks, perBar, beat, columns, cursor, repeats, onPick, dur, selected, onSelect }: Props) {
  const { staffTop, y, top, bottom, height } = geometry(kit);
  const { notes, groups } = barRhythm(columns, ticks, beat);
  const press = useLongPress(onSelect);
  const voiceOf = (line: number) => kit.voices.find((v) => v.line === line);

  const onClick = (e: MouseEvent<HTMLDivElement>) => {
    if (press.fired() || !onPick) return; // довгий тап — це виділення
    const r = e.currentTarget.getBoundingClientRect();
    const width = r.width - GUT - 2 * PAD;
    const px = e.clientX - r.left;
    const centre = (t: number) => GUT + PAD + (t / ticks) * width + HALF;
    const hit = columns.reduce<StaffColumn | null>((best, c) => {
      const d = Math.abs(centre(c.time) - px);
      return d <= HIT_PX && (!best || d < Math.abs(centre(best.time) - px)) ? c : best;
    }, null);
    onPick(hit ? hit.time : snapTime(((px - GUT - PAD) / width) * ticks, dur, ticks));
  };

  const staffH = 8 * STEP;
  return (
    <div
      className="relative select-none [-webkit-touch-callout:none]"
      style={{ height, width: barWidth(ticks, perBar), cursor: onPick ? "pointer" : undefined }}
      onClick={onClick}
      {...press.handlers}
    >
      {cursor && (
        <div
          data-staff-cursor=""
          aria-hidden
          className="absolute rounded-[2px]"
          style={{ left: x(cursor.time, ticks), width: w(cursor.span, ticks), minWidth: 12, top: 0, bottom: 2, background: CURSOR, scrollMarginTop: 110, scrollMarginBottom: 12 }}
        />
      )}
      <span className={cn("absolute text-[10px] leading-none", selected ? "font-bold text-blue-600" : "text-slate-400")} style={{ left: GUT + 2, top: 1 }}>
        {label}
      </span>
      {kit.voices.map((v) => (
        <span key={v.line} className="absolute w-3 text-center font-mono text-[9px] leading-none text-stone-500" style={{ left: 2, top: y(v.pos) - 4 }}>
          {v.letter}
        </span>
      ))}
      {[0, 2, 4, 6, 8].map((pos) => (
        <div key={pos} className="absolute right-0 h-px bg-stone-400/70" style={{ left: GUT, top: y(pos) }} />
      ))}
      {onPick && <BeatLines ticks={ticks} dur={dur} top={staffTop} height={staffH} />}
      <div className="absolute w-px bg-stone-500" style={{ left: GUT, top: staffTop, height: staffH + 1 }} />
      <div className="absolute right-0 w-px bg-stone-500" style={{ top: staffTop, height: staffH + 1 }} />
      {repeats?.start && <RepeatSign side="start" top={staffTop} height={staffH + 1} dots={[y(3), y(5)]} />}
      {repeats?.end && <RepeatSign side="end" top={staffTop} height={staffH + 1} dots={[y(3), y(5)]} />}
      {columns.map((c, i) => {
        const n = notes[i];
        if (c.rest || !n) return null;
        const heads = placeHeads(c.notes.map((note) => voiceOf(note.line)).filter((v): v is Voice => !!v));
        if (!heads.length) return null;
        const hollow = n.base >= 192;
        const lowest = Math.max(...heads.map((h) => h.voice.pos));
        return (
          <div key={c.time} data-staff-column="">
            {n.base < 384 && <div className="absolute" style={{ width: 1.25, background: INK, left: x(c.time, ticks, HALF + STEM_DX), top: BEAM_TOP, height: y(lowest) - BEAM_TOP }} />}
            {heads.map(({ voice, flip }) => (
              <span key={voice.line}>
                {ledgers(voice.pos).map((p) => (
                  <div key={p} aria-hidden className="absolute h-px -translate-x-1/2 bg-stone-600" style={{ left: x(c.time, ticks, HALF + (flip ? FLIP_DX : 0)), top: y(p), width: 17 }} />
                ))}
                <Head voice={voice} hollow={hollow} left={x(c.time, ticks, HALF + (flip ? FLIP_DX : 0))} top={y(voice.pos)} />
                {n.dotted && (
                  <div
                    className="absolute size-[3px] rounded-full"
                    style={{ left: x(c.time, ticks, HALF + (heads.some((h) => h.flip) ? FLIP_DX : 0) + 8), top: y(voice.pos) - (voice.pos % 2 === 0 ? STEP : 0) - 1.5, background: INK }}
                  />
                )}
              </span>
            ))}
          </div>
        );
      })}
      {notes.map(
        (n) =>
          n.rest && (
            <div key={`r${n.time}`} aria-hidden data-staff-rest="" className="absolute -translate-x-1/2 -translate-y-1/2" style={{ left: x(n.time, ticks, HALF), top: y(4) }}>
              <RestGlyph base={n.base} dotted={n.dotted} wholeY={14 - 2 * STEP} halfY={14} />
            </div>
          ),
      )}
      <Beams notes={notes} groups={groups} ticks={ticks} dx={HALF + STEM_DX} beamY={(k) => BEAM_TOP + (k - 1) * 5} up />
      {tupletMarks(notes, groups).map(({ from, to, n }) => (
        <span
          key={`t${from}`}
          className="absolute -translate-x-1/2 text-[9px] italic leading-none text-stone-600"
          style={{ left: `calc(${x(from, ticks, HALF + STEM_DX)} / 2 + ${x(to, ticks, HALF + STEM_DX)} / 2)`, top: BEAM_TOP - 11 }}
        >
          {n}
        </span>
      ))}
      <div data-needle="" aria-hidden className="absolute hidden w-[2px] -translate-x-1/2 rounded-full bg-red-500" style={{ top: y(top) - 8, height: y(bottom) - y(top) + 16 }} />
      {/* Виділення — накладкою поверх, з множенням: тонує й голівки, а не лише папір між ними. */}
      {selected && <div aria-hidden data-staff-selected="" className="pointer-events-none absolute inset-y-0 right-0 rounded-sm mix-blend-multiply" style={{ left: GUT, background: SELECTED }} />}
    </div>
  );
});

/**
 * Голівки колонки знизу вгору: голівка на сусідньому місці з тією, що вже
 * ліворуч від штиля, стає праворуч (секунда, як у нотах), інакше — ліворуч.
 */
function placeHeads(voices: Voice[]) {
  const out: { voice: Voice; flip: boolean }[] = [];
  [...voices]
    .sort((a, b) => b.pos - a.pos)
    .forEach((voice) => {
      const below = out[out.length - 1];
      out.push({ voice, flip: !!below && below.voice.pos - voice.pos === 1 && !below.flip });
    });
  return out;
}

/** Додаткові лінії для удару на місці `pos` поза станом (крес над ним, педаль під ним). */
function ledgers(pos: number) {
  const out: number[] = [];
  for (let p = -2; p >= pos; p -= 2) out.push(p);
  for (let p = 10; p <= pos; p += 2) out.push(p);
  return out;
}

/** Голівка удару: кружок (половинна й ціла — порожній) чи хрестик (половинна й ціла — в колі). */
function Head({ voice, hollow, left, top }: { voice: Voice; hollow: boolean; left: string; top: number }) {
  return (
    <svg aria-hidden viewBox="0 0 12 10" width={12} height={10} className="absolute -translate-x-1/2 -translate-y-1/2 overflow-visible" style={{ left, top }}>
      {voice.head === "x" ? (
        <g stroke={INK} strokeWidth={1.6} strokeLinecap="round">
          <line x1={2.2} y1={1.2} x2={9.8} y2={8.8} />
          <line x1={2.2} y1={8.8} x2={9.8} y2={1.2} />
          {hollow && <circle cx={6} cy={5} r={5.6} fill="none" strokeWidth={1} />}
        </g>
      ) : (
        <ellipse cx={6} cy={5} rx={5.2} ry={3.7} transform="rotate(-20 6 5)" fill={hollow ? "none" : INK} stroke={INK} strokeWidth={hollow ? 1.4 : 0} />
      )}
    </svg>
  );
}

/** Голівка удару на клавіатурі (`DrumPads`) — та сама, що на стані. */
export function VoiceHead({ voice }: { voice: Voice }) {
  return (
    <span className="relative inline-block size-3">
      <Head voice={voice} hollow={false} left="50%" top={6} />
    </span>
  );
}
