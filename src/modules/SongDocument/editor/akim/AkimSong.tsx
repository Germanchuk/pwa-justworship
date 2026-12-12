/**
 * Редактор для Акіма (`SONG-135`–`SONG-142`) — завжди вертикальний, для
 * телефона: та сама пісня, а правиться в ній доріжка табів. Відкривається з
 * «⋯» (`SONG-124`) і стоїть, як горизонтальний, поверх звичайних барів.
 *
 *   [←] [Назва]                 [⋯] [📖|✏️]   ← шапка — лише на початку, гортається
 *   [Таби|Таби 2]                              ← кілька доріжок табів — вибір
 *   ┌ Приспів (8) ───────────────────────┐
 *   │ | Am      | F       |              │    ← «де ми»: частина, скільки в ній тактів,
 *   │ Ти святий, Господь                 │      рядок, чий такт зараз згори (`SONG-141`)
 *   └────────────────────────────────────┘
 *   1 e ┤──10──8───────── │                  ← такти пісні підряд, такт — стан на
 *   2 e ┤──────────────── │                    всю ширину (`SONG-137`)
 *   ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━       ← межа частин
 *   3 e ┤──────────────── │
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
  EIGHTH_TICKS,
  layout,
  lengthShort,
  lineKind,
  linesOf,
  lineTicks,
  readMeta,
  setTabColumnLength,
  Song,
  songLanes,
  tabBarTicks,
  tabBeatTicks,
  tabColumns,
  tabSlotForWrite,
  tabStepLeft,
  tabStepRight,
  tapTabFret,
  undo,
  undoable,
  type Line,
  type LineAt,
  type TabColumn,
} from "../../model";
import { chordRuns, chordInk } from "../chordInk";
import { BackButton, ModeToggle } from "../strip/StripSong";
import { useDocVersion } from "../useLinesDoc";
import { useSongSession } from "../useSongSession";
import { TabKeypad } from "./TabKeypad";
import { PAPER, TabStaff } from "./TabStaff";

/**
 * Висота зони «де ми» — стала, щоб пісня під нею не стрибала, коли міняється
 * рядок: частина, рядок акордів і два рядки слів.
 */
const NOW_PX = 92;
/** Кнопки меню пісні в шапці менші, як у горизонтальному. */
const SMALL_TILES = "[&_.size-13]:size-10 [&_.size-13]:rounded-[14px] [&_svg]:max-h-6 [&_svg]:max-w-6";
const DEFAULT_DUR = 48;

/** Рядок пісні з тактами: `ticks` — довжина, `start` — початок у пісні (тіки), `part` — частина пісні. */
type Row = { at: LineAt; ticks: number; start: number; columns: TabColumn[]; part: number };
/** Частина пісні — від структурної примітки до наступної; `ticks` — скільки тривають її рядки. */
type Part = { label: string | null; ticks: number };
type Cursor = { line: Line; pos: number };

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
    rows.push({ at, ticks, start, part, columns: lane ? tabColumns(at.line.get(lane.id), ts, ticks) : [] });
    start += ticks;
  });
  const rowOf = (line: Line) => rows.find((r) => r.at.line === line) ?? null;

  // Курсор — на маркері рядка: чужі правки вище не зсувають його. Рядок зник чи вкоротився — курсора немає.
  const cursorRow = cursor && rowOf(cursor.line);
  const live = cursor && cursorRow && cursor.pos < cursorRow.ticks ? cursor : null;
  const column = live && cursorRow ? (cursorRow.columns.find((c) => c.time === live.pos) ?? null) : null;

  const moveTo = (next: Cursor | null) => {
    setCursor(next);
    const length = next && rowOf(next.line)?.columns.find((c) => c.time === next.pos)?.length;
    if (length) setDur(length); // стали на ноту — клавіатура показує її тривалість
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
  const onFret = (string: number, fret: string) => write((slot, pos) => tapTabFret(slot, ts, pos, string, fret, dur));
  const onDel = () => column && write((slot, pos) => clearTabColumn(slot, ts, pos));
  const onDur = (ticks: number) => {
    setDur(ticks);
    if (column) write((slot, pos) => setTabColumnLength(slot, ts, pos, ticks));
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

  // «Де ми» (`SONG-141`): рядок, чий такт першим видно під зоною. Вимір — лише при прокрутці й після перемальовування.
  const scroller = useRef<HTMLDivElement>(null);
  const zone = useRef<HTMLDivElement>(null);
  const [nowRow, setNowRow] = useState(0);
  const measure = () => {
    const bottom = zone.current?.getBoundingClientRect().bottom;
    if (bottom === undefined) return;
    const staves = scroller.current?.querySelectorAll<HTMLElement>("[data-tab-row]") ?? [];
    for (const el of staves) {
      const r = el.getBoundingClientRect();
      // Перший такт, що здебільшого видно під зоною.
      if (r.top + r.height / 2 > bottom) return setNowRow(Number(el.dataset.tabRow));
    }
  };
  useLayoutEffect(measure);
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    let frame = 0;
    const onScroll = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      el.removeEventListener("scroll", onScroll);
      cancelAnimationFrame(frame);
    };
  }, []);
  const now = rows[Math.min(nowRow, rows.length - 1)] ?? null;
  const nowPart = now ? parts[now.part] : null;

  const hint = !rows.length
    ? "У пісні немає тактів, а таби пишуться в такти рядка акордів. Розмітьте такти «|» в акордах у вертикальному редакторі."
    : canEdit && !lane
      ? "Торкніться такту й виберіть лад — доріжка табів з'явиться в пісні."
      : !canEdit && !lane
        ? "Табів у пісні ще немає. Писати їх — у режимі правки."
        : null;

  return (
    <div className="fixed inset-0 z-50 flex flex-col" style={{ background: PAPER, paddingTop: "env(safe-area-inset-top)", paddingLeft: "env(safe-area-inset-left)", paddingRight: "env(safe-area-inset-right)" }}>
      <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <div className="mx-auto w-full max-w-xl pb-8">
          {/* Шапка — лише на початку пісні: гортається разом із нею. */}
          <header className={cn("flex items-center gap-1.5 px-1.5 py-1", SMALL_TILES)}>
            <BackButton />
            <span className="min-w-0 flex-1 truncate text-base font-bold text-[#1e3a8a]">{meta.name || "Без назви"}</span>
            <SongActions />
            <ModeToggle />
          </header>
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
          {now && nowPart && (
            <div
              ref={zone}
              data-akim-now=""
              aria-live="polite"
              className="sticky top-0 z-20 overflow-hidden border-y border-stone-300 px-3 py-1"
              style={{ height: NOW_PX, background: PAPER }}
            >
              <div className="truncate text-sm font-bold leading-5 text-stone-700">
                {nowPart.label ?? " "}
                {nowPart.label !== null && <span className="font-semibold text-stone-500"> ({lengthShort(nowPart.ticks / EIGHTH_TICKS, ts)})</span>}
              </div>
              <div className="truncate whitespace-pre text-[15px] font-bold leading-5">{chordsInk(now.at.chords)}</div>
              <div className="line-clamp-2 whitespace-pre-wrap break-words text-[15px] font-medium leading-5 text-[#1e3a8a]">{now.at.words}</div>
            </div>
          )}
          {hint && <p className="mx-3 my-2 rounded-lg bg-black/5 px-3 py-2 text-sm text-stone-600">{hint}</p>}
          <div className="pl-1 pr-2 pt-1">
            {rows.map((row, i) => (
              <Fragment key={`${row.at.first}:${row.at.at}`}>
                {/* Межа частин пісні — риска між їхніми тактами. */}
                {i > 0 && rows[i - 1].part !== row.part && <div aria-hidden className="mx-1 my-1.5 h-0.5 rounded-full bg-stone-500/70" />}
                <RowStaves
                  index={i}
                  row={row}
                  perBar={perBar}
                  beat={beat}
                  dur={dur}
                  canEdit={canEdit}
                  cursor={live && live.line === row.at.line ? live.pos : null}
                  cursorSpan={column?.length ?? dur}
                  onPick={(pos) => moveTo({ line: row.at.line, pos })}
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
        />
      )}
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
  onPick: (pos: number) => void;
};

/** Такти рядка — стан за станом, без слів: їх показує зона «де ми». */
function RowStaves({ index, row, perBar, beat, dur, canEdit, cursor, cursorSpan, onPick }: StavesProps) {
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
          cursor={cursor !== null && cursor >= bar.from && cursor < bar.from + bar.ticks ? { time: cursor - bar.from, span: Math.min(cursorSpan, bar.ticks - (cursor - bar.from)) } : null}
          onPick={canEdit ? (time) => onPick(bar.from + time) : undefined}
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
