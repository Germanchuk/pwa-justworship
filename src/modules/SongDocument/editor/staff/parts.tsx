/**
 * Знаки тактів редакторів доріжок: сітка такту табів (лінії й долі), ребра й
 * прапорці ритму, паузи — табів (і значки клавіатури), знак повтору, лінійка
 * долей і лінія старту — і табів, і сітки ударних (`DrumGrid`). Такт дає їм свою геометрію (де стан, куди
 * штилі).
 */
import type { CSSProperties, ReactNode } from "react";
import { cn } from "@/lib/utils";
import type { BarPart, RhythmNote } from "../../model";
import { GRID_LINE, GRID_STEP, GUT, INK, mid, SHADE, shadedParts, w, x } from "./shared";

/**
 * Рамка такту. `data-staff-bar` — «рядок:тік» початку такту, `data-staff-part` —
 * частини по рядках (`staffSpot`): за ними програвач і автоскрол знаходять мить.
 * `width` — такти стоять у ряд, на всю висоту (вокал); без неї — один під одним.
 */
export function BarFrame({ parts, ticks, width, children }: { parts: readonly Omit<BarPart, "bar">[]; ticks: number; width?: string; children: ReactNode }) {
  const place = (p: Omit<BarPart, "bar">) => ({ "data-staff-part": `${p.ln}:${p.at}`, "data-from": p.from });
  return (
    <div className={cn("relative", width && "h-full shrink-0")} style={{ width }} data-staff-bar={`${parts[0].ln}:${parts[0].at}`} data-ticks={ticks} {...(parts.length === 1 && place(parts[0]))}>
      {children}
      {/* Такт із двох рядків: частка кожного — смугою вздовж прокрутки, щоб місце в пісні (`views/place.ts`) ішло крізь такт рівно. */}
      {parts.length > 1 &&
        parts.map((p) => {
          const [at, size] = [`${(p.from / ticks) * 100}%`, `${((p.to - p.from) / ticks) * 100}%`];
          return <div key={p.ln} aria-hidden {...place(p)} className="pointer-events-none absolute" style={width ? { left: at, width: size, top: 0, bottom: 0 } : { top: at, height: size, left: 0, right: 0 }} />;
        })}
    </div>
  );
}

/**
 * Сітка такту табів (`SONG-154`), завжди — і в правці, і в читанні: бліді лінії на
 * кожну 1/32 від початку такту (на краях — риски такту) і кожна друга доля
 * тонованим фоном, щоб око ловило, де в такті нота. `top`/`height` — стан;
 * фон виходить за крайні лінії на `BLEED`, щоб підкладки ладів на них не
 * стирчали латками. Іде першою в такті — під курсором і знаками.
 */
export function BarGrid({ ticks, beat, top, height }: { ticks: number; beat: number; top: number; height: number }) {
  return (
    <>
      {shadedParts(ticks, beat).map(({ from, to }) => (
        <div
          key={from}
          aria-hidden
          data-staff-shade=""
          className="pointer-events-none absolute"
          style={{ left: x(from, ticks), ...(to < ticks ? { width: w(to - from, ticks) } : { right: 0 }), top: top - BLEED, height: height + 2 * BLEED, background: SHADE }}
        />
      ))}
      {ticks > GRID_STEP && (
        // Візерунок — з першої межі: лінія на початку кожної клітинки, а остання межа (кінець такту) за краєм.
        <div
          aria-hidden
          data-staff-grid=""
          className="pointer-events-none absolute"
          style={{
            left: x(GRID_STEP, ticks),
            width: w(ticks - GRID_STEP, ticks),
            top,
            height,
            backgroundImage: `repeating-linear-gradient(to right, ${GRID_LINE} 0 1px, transparent 1px ${(100 * GRID_STEP) / (ticks - GRID_STEP)}%)`,
          }}
        />
      )}
    </>
  );
}

/** Лінійка над тактом: поділка на кожну долю, низом — на `top` (верх стану чи сітки). Дотик до неї ставить лінію старту. */
export function BeatRuler({ ticks, beat, top }: { ticks: number; beat: number; top: number }) {
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute"
      style={{ left: x(0, ticks), width: w(ticks, ticks), top: top - 6, height: 6, backgroundImage: `repeating-linear-gradient(to right, rgb(120 113 108 / 0.6) 0 1px, transparent 1px ${(100 * beat) / ticks}%)` }}
    />
  );
}

/** Червона лінія, від якої грає ▶ (`PLAY-72`), — на тіку `at` такту. Прапорець угорі відрізняє її від голки. */
export function StartLine({ at, ticks, height }: { at: number; ticks: number; height: number }) {
  return (
    <div data-start-line="" aria-hidden className="pointer-events-none absolute w-[2px] -translate-x-1/2 bg-red-600" style={{ left: x(at, ticks), top: 4, height }}>
      <div className="absolute top-0 left-1/2 -translate-x-1/2 border-x-[6px] border-t-[9px] border-x-transparent border-t-red-600" />
    </div>
  );
}

/** Скільки фон виходить за крайні лінії стану — пів підкладки ладу. */
const BLEED = 7;

const beam: CSSProperties = { height: 3, background: INK };

/**
 * Ребра груп і прапорці окремих нот такту (штилі вниз — посередині клітинки
 * ноти, прапорці йдуть угору від низу штиля): `beamY(k)` — верх k-го ребра (з 1).
 */
export function Beams({ notes, groups, ticks, beamY }: { notes: RhythmNote[]; groups: number[][]; ticks: number; beamY: (k: number) => number }) {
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
  return (
    <>
      {Array.from({ length: maxBeams }, (_, i) => i + 1).flatMap((k) =>
        beamsAt(k).map((b) => (
          <div
            key={`b${k}-${b.from}-${b.to ?? b.side}`}
            className="absolute"
            style={{
              ...beam,
              top: beamY(k),
              ...(b.to !== undefined ? { left: mid(b.from, ticks), width: w(b.to - b.from, ticks) } : { left: mid(b.from, ticks, b.side === 1 ? 0 : -7), width: 7 }),
            }}
          />
        )),
      )}
      {groups
        .filter((g) => g.length === 1)
        .flatMap(([i]) =>
          Array.from({ length: notes[i].beams }, (_, k) => (
            <div
              key={`f${notes[i].time}-${k}`}
              className="absolute origin-left"
              style={{ ...beam, height: 2, width: 8, left: mid(notes[i].time, ticks), top: beamY(k + 1), transform: "rotate(-35deg)" }}
            />
          )),
        )}
    </>
  );
}

/** Знак повтору на краю такту: товста й тонка риски на висоту стану, дві крапки всередину (на висотах `dots`). */
export function RepeatSign({ side, top, height, dots }: { side: "start" | "end"; top: number; height: number; dots: readonly number[] }) {
  const at = (px: number): CSSProperties => (side === "start" ? { left: GUT + px } : { right: px });
  return (
    <>
      <div aria-hidden className="absolute" style={{ ...at(0), width: 3, top, height, background: INK }} />
      <div aria-hidden className="absolute" style={{ ...at(4.5), width: 1, top, height, background: INK }} />
      {dots.map((y) => (
        <div key={y} aria-hidden className="absolute size-[4px] rounded-full" style={{ ...at(7), top: y - 2, background: INK }} />
      ))}
    </>
  );
}

/**
 * Пауза класичним знаком (`SONG-149`) у полі 16×28 з серединою на 14: ціла —
 * брусок під лінією на висоті 7, половинна — на лінії 21 (на стані табів —
 * струни G і D), чверть — злам, коротші — прапорці (восьма — один); крапка —
 * праворуч. `ledger` — намалювати й ту лінію (значок на клавіатурі, де стану
 * немає).
 */
export function RestGlyph({ base, dotted, ledger }: { base: number; dotted: boolean; ledger?: boolean }) {
  const flags = base >= 96 ? 0 : Math.min(3, Math.round(Math.log2(96 / base)));
  return (
    <svg viewBox="0 0 16 28" width={16} height={28} className="block overflow-visible" fill={INK} stroke="none" aria-hidden>
      {base >= 384 && <rect x={3} y={WHOLE_Y} width={9} height={4.5} />}
      {base >= 192 && base < 384 && <rect x={3} y={HALF_Y - 4.5} width={9} height={4.5} />}
      {ledger && base >= 192 && <line x1={0.5} x2={14.5} y1={base >= 384 ? WHOLE_Y : HALF_Y} y2={base >= 384 ? WHOLE_Y : HALF_Y} stroke={INK} strokeWidth={1.2} />}
      {base === 96 && <path d="M5.5 4 L10.2 9.6 L6.2 14 L10.6 19.2 Q4.6 17 7.6 24.5" fill="none" stroke={INK} strokeWidth={2.1} strokeLinecap="round" strokeLinejoin="round" />}
      {flags > 0 && <FlagRest flags={flags} />}
      {dotted && <circle cx={14.5} cy={base >= 192 ? 12 : 11} r={1.4} />}
    </svg>
  );
}

/** Висоти паузи в полі знака: ціла — під лінією 7, половинна — на лінії 21. */
const [WHOLE_Y, HALF_Y] = [7, 21];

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
