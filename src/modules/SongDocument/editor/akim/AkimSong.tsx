/**
 * Редактор для Акіма (`SONG-135`–`SONG-142`) — завжди вертикальний, для
 * телефона: та сама пісня, а правиться в ній доріжка табів. Відкривається з
 * «⋯» (`SONG-124`) і стоїть, як горизонтальний, поверх звичайних барів.
 *
 *   [←] [Назва]                 [⋯] [📖|✏️]   ← шапка — завжди згори
 *   [Таби|Таби 2]                              ← кілька доріжок табів — вибір
 *   Приспів (8)                                ← «де ми»: частина, скільки в ній тактів,
 *   | Am | F |                                   рядок, чий такт зараз згори (`SONG-141`);
 *   Ти святий, Господь                           липне під шапкою
 *   ────────────────────────────────────
 *   1 e ┤──10──8───────── │                  ← такти пісні підряд, такт — стан на
 *   2 e ┤──────────────── │                    всю ширину (`SONG-137`)
 *   - - - - - - - - - - - - - - - - - -        ← межа рядків
 *   3 e ┤──────────────── │
 *   ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━       ← межа частин
 *   4 e ┤──────────────── │
 *   [клавіатура]                               ← лише в правці (`TabKeypad`)
 *
 * Пише в доріжку табів пісні (ADR-0008) — ту саму, що показує смуга; тривалість
 * нот — `lengths` слота (`model/tabs.ts`, ADR-0015).
 */
import { Fragment, useEffect, useLayoutEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { useCanEditContent } from "#modules/SingleSong/mode";
import { SongActions } from "#modules/SingleSong/components/SongControls/SongActions";
import {
  addLane,
  clearTabColumn,
  clearTabRange,
  EIGHTH_TICKS,
  layout,
  lengthShort,
  lineKind,
  linesOf,
  lineTicks,
  readMeta,
  readTabRange,
  setTabColumnLength,
  Song,
  songLanes,
  tabBarTicks,
  tabBeatTicks,
  tabColumns,
  tabDurOf,
  tabLengthAt,
  tabRepeats,
  tabSlotForWrite,
  tabStepLeft,
  tabStepRight,
  tapTabFret,
  toggleTabEffect,
  toggleTabRepeat,
  undo,
  undoable,
  writeTabRange,
  type Line,
  type LineAt,
  type TabClip,
  type TabColumn,
  type TabEffect,
} from "../../model";
import { chordRuns, chordInk } from "../chordInk";
import { BackButton, ModeToggle } from "../strip/StripSong";
import { useDocVersion } from "../useLinesDoc";
import { useSongSession } from "../useSongSession";
import { TabKeypad } from "./TabKeypad";
import { PAPER, TabStaff } from "./TabStaff";

/** Кнопки меню пісні в шапці менші, як у горизонтальному. */
const SMALL_TILES = "[&_.size-13]:size-10 [&_.size-13]:rounded-[14px] [&_svg]:max-h-6 [&_svg]:max-w-6";
const DEFAULT_DUR = 48;

/** Рядок пісні з тактами: `ticks` — довжина, `start` — початок у пісні (тіки), `part` — частина пісні, `repeats` — повтори його тактів. */
type Row = { at: LineAt; ticks: number; start: number; columns: TabColumn[]; part: number; repeats: ReturnType<typeof tabRepeats> };
/** Частина пісні — від структурної примітки до наступної; `ticks` — скільки тривають її рядки. */
type Part = { label: string | null; ticks: number };
/** Курсор: рядок, тік від його початку, вибрана струна (з 0; `null` — не вибрана). */
type Cursor = { line: Line; pos: number; string: number | null };

/** Скопійований такт — на весь застосунок, до перезавантаження: вставляється й в іншу пісню. */
let copiedBar: TabClip | null = null;
const NO_REPEATS = { start: false, end: false };

export function AkimSong({ song }: { song: Song }) {
  const canEdit = useCanEditContent();
  useDocVersion(song.doc);
  useSongSession(song);
  const meta = readMeta(song.doc);
  const ts = meta.timeSignature;
  const perBar = tabBarTicks(ts);
  const beat = tabBeatTicks(ts);

  const tabLanes = songLanes(song.doc).filter((l) => l.kind === "tab");
  const [laneId, setLaneId] = useState<string | null>(null);
  const lane = tabLanes.find((l) => l.id === laneId) ?? tabLanes[0] ?? null;

  const [cursor, setCursor] = useState<Cursor | null>(null);
  const [dur, setDur] = useState(DEFAULT_DUR);
  const [keypad, setKeypad] = useState(true);
  const [clip, setClip] = useState(copiedBar);

  // Рядки з тактами — підряд (`SONG-137`); структурна примітка відкриває частину, рядки без тактів тактів не дають.
  const parts: Part[] = [{ label: null, ticks: 0 }];
  const rows: Row[] = [];
  let start = 0;
  layout(song).forEach((at) => {
    const kind = lineKind(at);
    if (kind === "note") return void parts.push({ label: at.words.replace(/^\/+\s*/, "").replace(/:\s*$/, ""), ticks: 0 });
    const ticks = kind === "segment" ? lineTicks(at.line, ts) : 0;
    if (!ticks) return;
    const part = parts.length - 1;
    parts[part].ticks += ticks;
    const slot = lane ? at.line.get(lane.id) : undefined;
    rows.push({ at, ticks, start, part, columns: tabColumns(slot, ts, ticks), repeats: tabRepeats(slot) });
    start += ticks;
  });
  const rowOf = (line: Line) => rows.find((r) => r.at.line === line) ?? null;

  // Курсор — на маркері рядка: чужі правки вище не зсувають його. Рядок зник чи вкоротився — курсора немає.
  const cursorRow = cursor && rowOf(cursor.line);
  const live = cursor && cursorRow && cursor.pos < cursorRow.ticks ? cursor : null;
  const column = live && cursorRow ? (cursorRow.columns.find((c) => c.time === live.pos) ?? null) : null;

  /** Курсор сюди; струна — та сама, якщо не сказано іншої. */
  const moveTo = (next: { line: Line; pos: number; string?: number | null }) => {
    setCursor({ ...next, string: next.string === undefined ? (cursor?.string ?? null) : next.string });
    const length = rowOf(next.line)?.columns.find((c) => c.time === next.pos)?.length;
    if (length) setDur(tabDurOf(length)); // стали на ноту — клавіатура показує її тривалість
  };
  // Поза правкою курсора немає.
  useEffect(() => {
    if (!canEdit) setCursor(null);
  }, [canEdit]);

  const right = () => {
    if (!live || !cursorRow) return rows[0] && moveTo({ line: rows[0].at.line, pos: 0 });
    const to = tabStepRight(cursorRow.columns, live.pos, dur, perBar, cursorRow.ticks);
    if (to !== null) return moveTo({ line: live.line, pos: to });
    const next = rows[rows.indexOf(cursorRow) + 1];
    if (next) moveTo({ line: next.at.line, pos: 0 });
  };
  const left = () => {
    if (!live || !cursorRow) return;
    const to = tabStepLeft(cursorRow.columns, live.pos, dur, perBar);
    if (to !== null) return moveTo({ line: live.line, pos: to });
    const prev = rows[rows.indexOf(cursorRow) - 1];
    if (prev) moveTo({ line: prev.at.line, pos: tabStepLeft(prev.columns, prev.ticks, dur, perBar) ?? 0 });
  };

  /** Правка доріжки табів у рядку курсора; табів у пісні ще немає — доріжка з'являється тим самим кроком undo. */
  const write = (fn: (slot: ReturnType<typeof tabSlotForWrite>, pos: number) => void) => {
    if (!live) return;
    let id = lane?.id ?? null;
    undoable(song, () => {
      if (!id) id = addLane(song, "tab", linesOf(song));
      fn(tabSlotForWrite(live.line, id), live.pos);
    });
    if (!lane) setLaneId(id);
  };
  const onFret = (string: number, fret: string) => {
    write((slot, pos) => tapTabFret(slot, ts, pos, string, fret, tabLengthAt(dur, pos, perBar)));
    if (live) setCursor({ ...live, string }); // струна ладу — вибрана нота для прийомів
  };
  const onDel = () => column && write((slot, pos) => clearTabColumn(slot, ts, pos));
  const onDur = (ticks: number) => {
    setDur(ticks);
    if (column) write((slot, pos) => setTabColumnLength(slot, ts, pos, tabLengthAt(ticks, pos, perBar)));
  };

  // Функції (`SONG-143`–`SONG-145`): такт курсора — `[from, to)` його рядка, `bar` — номер у рядку з 0.
  const bar = live ? Math.floor(live.pos / perBar) : 0;
  const from = bar * perBar;
  const to = cursorRow ? Math.min(from + perBar, cursorRow.ticks) : from;
  const prevRow = cursorRow ? rows[rows.indexOf(cursorRow) - 1] : undefined;
  /** Попередній такт пісні: у цьому рядку чи останній — у попередньому. */
  const prevBar = !live ? null : bar > 0 ? { line: live.line, from: from - perBar, to: from } : prevRow ? { line: prevRow.at.line, from: Math.floor((prevRow.ticks - 1) / perBar) * perBar, to: prevRow.ticks } : null;
  const picked = live && live.string !== null ? (column?.notes.find((n) => n.string === live.string) ?? null) : null;
  const tools = {
    bar: !!live,
    canPaste: !!clip,
    canRepeatPrev: !!prevBar && !!lane,
    effects: picked ? (picked.effects ?? []) : null,
    repeats: cursorRow?.repeats.get(bar) ?? NO_REPEATS,
    onCopy: () => {
      if (!live) return;
      copiedBar = readTabRange(lane ? live.line.get(lane.id) : undefined, ts, from, to);
      setClip(copiedBar);
    },
    onPaste: () => clip && write((slot) => writeTabRange(slot, ts, from, to - from, clip)),
    onClear: () => lane && write((slot) => clearTabRange(slot, ts, from, to)),
    onRepeatPrev: () => {
      if (!prevBar || !lane) return;
      const copy = readTabRange(prevBar.line.get(lane.id), ts, prevBar.from, prevBar.to);
      write((slot) => writeTabRange(slot, ts, from, to - from, copy));
    },
    onEffect: (effect: TabEffect) => {
      const string = live?.string;
      if (string != null) write((slot, pos) => toggleTabEffect(slot, ts, pos, string, effect));
    },
    onRepeat: (side: "start" | "end") => write((slot) => toggleTabRepeat(slot, bar, side)),
  };

  // Клавіші на ПК: стрілки й стирання (undo/redo — `useSongSession`).
  useEffect(() => {
    if (!canEdit) return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t?.closest("input, textarea, [contenteditable=true]") || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "ArrowRight") right();
      else if (e.key === "ArrowLeft") left();
      else if (e.key === "Backspace" || e.key === "Delete") onDel();
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // Курсор пішов за край видимого — гортаємо до нього (зона «де ми» — `scroll-margin` курсора).
  useEffect(() => {
    document.querySelector("[data-tab-cursor]")?.scrollIntoView({ block: "nearest" });
  }, [live?.line, live?.pos]);

  // Сторінка під цим виглядом не гортається: гортається сама пісня.
  useEffect(() => {
    const html = document.documentElement;
    const was = html.style.overflow;
    html.style.overflow = "hidden";
    return () => void (html.style.overflow = was);
  }, []);

  const hint = !rows.length
    ? "У пісні немає тактів, а таби пишуться в такти рядка акордів. Розмітьте такти «|» в акордах у вертикальному редакторі."
    : canEdit && !lane
      ? "Торкніться такту й виберіть лад — доріжка табів з'явиться в пісні."
      : !canEdit && !lane
        ? "Табів у пісні ще немає. Писати їх — у режимі правки."
        : null;

  return (
    <div className="fixed inset-0 z-50 flex flex-col" style={{ background: PAPER, paddingTop: "env(safe-area-inset-top)", paddingLeft: "env(safe-area-inset-left)", paddingRight: "env(safe-area-inset-right)" }}>
      {/* Шапка — завжди згори, поза прокруткою (Герман 2026-12-13). */}
      <header className="mx-auto w-full max-w-xl shrink-0 border-b border-stone-300">
        <div className={cn("flex items-center gap-1.5 px-1.5 py-1", SMALL_TILES)}>
          <BackButton />
          <span className="min-w-0 flex-1 truncate text-base font-bold text-[#1e3a8a]">{meta.name || "Без назви"}</span>
          <SongActions />
          <ModeToggle />
        </div>
        {tabLanes.length > 1 && (
          <div className="flex gap-1 overflow-x-auto px-1.5 pb-1" role="radiogroup" aria-label="Доріжка табів">
            {tabLanes.map((l) => (
              <button
                key={l.id}
                type="button"
                role="radio"
                aria-checked={l.id === lane?.id}
                onClick={() => (setLaneId(l.id), setCursor(null))}
                className={cn("shrink-0 rounded-lg px-2.5 py-1 text-sm", l.id === lane?.id ? "bg-primary text-primary-foreground" : "text-stone-600 hover:bg-black/5")}
              >
                {l.name}
              </button>
            ))}
          </div>
        )}
      </header>
      <div data-akim-scroller="" className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <div className="mx-auto w-full max-w-xl pb-8">
          {rows.length > 0 && <NowZone rows={rows} parts={parts} ts={ts} />}
          {hint && <p className="mx-3 my-2 rounded-lg bg-black/5 px-3 py-2 text-sm text-stone-600">{hint}</p>}
          <div className="pl-1 pr-2 pt-1">
            {rows.map((row, i) => (
              <Fragment key={`${row.at.first}:${row.at.at}`}>
                {/* Межі між тактами різних рядків — пунктир, різних частин — товста риска. */}
                {i > 0 &&
                  (rows[i - 1].part !== row.part ? (
                    <div aria-hidden data-akim-part-rule="" className="mx-1 my-2 h-[3px] rounded-full bg-stone-600" />
                  ) : (
                    <div aria-hidden data-akim-line-rule="" className="mx-3 my-0.5 border-t border-dashed border-stone-400" />
                  ))}
                <RowStaves
                  index={i}
                  row={row}
                  perBar={perBar}
                  beat={beat}
                  dur={dur}
                  canEdit={canEdit}
                  cursor={live && live.line === row.at.line ? live.pos : null}
                  cursorSpan={column?.length ?? dur}
                  cursorString={live?.string ?? null}
                  onPick={(pos, string) => moveTo({ line: row.at.line, pos, string })}
                />
              </Fragment>
            ))}
          </div>
        </div>
      </div>
      {canEdit && (
        <TabKeypad
          open={keypad}
          setOpen={setKeypad}
          dur={dur}
          onDur={onDur}
          frets={live ? [0, 1, 2, 3, 4, 5].map((s) => column?.notes.find((n) => n.string === s)?.fret ?? null) : null}
          onFret={onFret}
          onDel={onDel}
          onLeft={left}
          onRight={right}
          onUndo={() => undo(song)}
          tools={tools}
        />
      )}
    </div>
  );
}

/**
 * Зона «де ми» (`SONG-141`): частина й рядок, чий такт першим видно під нею.
 * Стан — тут, а не в `AkimSong`: прокрутка перемальовує лише зону, а не всі
 * такти пісні (інакше на зміні рядка кадр ішов до 100 мс і шапка рвалась).
 * Рядки зони однорядкові — висота стала, пісня під нею не стрибає; рядка
 * частин чи слів немає, коли в пісні немає жодної частини чи жодного слова.
 */
function NowZone({ rows, parts, ts }: { rows: Row[]; parts: Part[]; ts: string }) {
  const zone = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  const measure = () => {
    const el = zone.current;
    if (!el) return;
    const bottom = el.getBoundingClientRect().bottom;
    const staves = el.closest("[data-akim-scroller]")?.querySelectorAll<HTMLElement>("[data-tab-row]") ?? [];
    // Перший такт, що здебільшого видно під зоною: такти йдуть згори вниз — двійковий пошук.
    let [lo, hi] = [0, staves.length];
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      const r = staves[mid].getBoundingClientRect();
      if (r.top + r.height / 2 > bottom) hi = mid;
      else lo = mid + 1;
    }
    const hit = staves[Math.min(lo, staves.length - 1)];
    if (hit) setIndex(Number(hit.dataset.tabRow));
  };
  useLayoutEffect(measure);
  useEffect(() => {
    const scroller = zone.current?.closest("[data-akim-scroller]");
    if (!scroller) return;
    let frame = 0;
    const onScroll = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    };
    scroller.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      scroller.removeEventListener("scroll", onScroll);
      cancelAnimationFrame(frame);
    };
  }, []);
  const now = rows[Math.min(index, rows.length - 1)];
  const part = parts[now.part];
  const labels = parts.some((p) => p.label !== null && p.ticks > 0);
  const words = rows.some((r) => r.at.words.trim());
  return (
    <div ref={zone} data-akim-now="" aria-live="polite" className="sticky top-0 z-20 border-b border-stone-300 px-3 py-1" style={{ background: PAPER }}>
      {labels && (
        <div className="truncate text-base font-bold leading-6 text-stone-700">
          {part.label ?? "\u00a0"}
          {part.label !== null && <span className="font-semibold text-stone-500"> ({lengthShort(part.ticks / EIGHTH_TICKS, ts)})</span>}
        </div>
      )}
      <div className="truncate text-lg font-bold leading-6">{chordsInk(now.at.chords)}</div>
      {words && <div className="truncate text-lg font-medium leading-6 text-[#1e3a8a]">{now.at.words || "\u00a0"}</div>}
    </div>
  );
}

type StavesProps = {
  /** Номер рядка серед рядків з тактами — по ньому зона «де ми» знає, чий такт згори. */
  index: number;
  row: Row;
  perBar: number;
  beat: number;
  dur: number;
  canEdit: boolean;
  /** Курсор у цьому рядку — тік від його початку. */
  cursor: number | null;
  cursorSpan: number;
  cursorString: number | null;
  onPick: (pos: number, string: number) => void;
};

/** Такти рядка — стан за станом, без слів: їх показує зона «де ми». */
function RowStaves({ index, row, perBar, beat, dur, canEdit, cursor, cursorSpan, cursorString, onPick }: StavesProps) {
  const { ticks, start, columns } = row;
  const bars = Array.from({ length: Math.ceil(ticks / perBar) }, (_, b) => ({ from: b * perBar, ticks: Math.min(perBar, ticks - b * perBar) }));
  return bars.map((bar) => {
    const abs = start + bar.from;
    const rest = abs % perBar;
    return (
      <div key={bar.from} data-tab-row={index}>
        <TabStaff
          label={`${Math.floor(abs / perBar) + 1}${rest ? `.${+(rest / EIGHTH_TICKS).toFixed(2)}` : ""}`}
          ticks={bar.ticks}
          perBar={perBar}
          beat={beat}
          dur={dur}
          columns={columns.filter((c) => c.time >= bar.from && c.time < bar.from + bar.ticks).map((c) => ({ ...c, time: c.time - bar.from }))}
          cursor={cursor !== null && cursor >= bar.from && cursor < bar.from + bar.ticks ? { time: cursor - bar.from, span: Math.min(cursorSpan, bar.ticks - (cursor - bar.from)), string: cursorString } : null}
          repeats={row.repeats.get(bar.from / perBar)}
          onPick={canEdit ? (time, string) => onPick(bar.from + time, string) : undefined}
        />
      </div>
    );
  });
}

/** Акорди: такти, що займають час, — яскраві, решта — бліді (`SONG-132`). */
const chordsInk = (text: string) =>
  text
    ? chordRuns(text).map(({ from, to, timed }) => (
        <span key={from} style={{ color: chordInk(timed) }}>
          {text.slice(from, to)}
        </span>
      ))
    : " ";
