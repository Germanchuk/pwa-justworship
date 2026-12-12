/**
 * Редактор для Акіма (`SONG-135`–`SONG-142`) — завжди вертикальний, для
 * телефона: та сама пісня, а правиться в ній доріжка табів. Відкривається з
 * «⋯» (`SONG-124`) і стоїть, як горизонтальний, поверх звичайних барів.
 *
 *   [←] [Назва]  [Таби|Таби 2]                [⋯] [📖|✏️]
 *   /Приспів                         ← липне згори, поки триває частина
 *   | Am      | F       |           ← акорди й слова рядка — під нею, поки
 *   Ти святий, Господь                  триває зона рядка
 *   1 ┌────────────────────────┐
 *   e ┤──10──8──────────────── │     ← зона табів: такт — стан на всю ширину,
 *   … └────────────────────────┘       рядок триває свої такти (`SONG-93`)
 *     |__|  |__|  |                  ← ритм
 *   [клавіатура]                     ← лише в правці (`TabKeypad`)
 *
 * Пише в доріжку табів пісні (ADR-0008) — ту саму, що показує смуга; тривалість
 * нот — `lengths` слота (`model/tabs.ts`, ADR-0015).
 */
import { useEffect, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { useCanEditContent } from "#modules/SingleSong/mode";
import { SongActions } from "#modules/SingleSong/components/SongControls/SongActions";
import {
  addLane,
  clearTabColumn,
  EIGHTH_TICKS,
  layout,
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

/** Висота липкої структурної примітки — під нею липнуть слова рядка. */
const SECTION_PX = 30;
/** Кнопки меню пісні в панелі менші, як у горизонтальному. */
const SMALL_TILES = "[&_.size-13]:size-10 [&_.size-13]:rounded-[14px] [&_svg]:max-h-6 [&_svg]:max-w-6";
const DEFAULT_DUR = 48;

/** Рядок пісні в цьому редакторі: `ticks` — довжина (0 — без тактів), `start` — початок у пісні, тіки. */
type Row = { at: LineAt; kind: "segment" | "empty"; ticks: number; start: number; columns: TabColumn[] };
type Part = { label: string | null; rows: Row[] };
type Cursor = { line: Line; pos: number };

export function AkimSong({ song }: { song: Song }) {
  const canEdit = useCanEditContent();
  useDocVersion(song.doc);
  useSongSession(song);
  const { timeSignature: ts } = readMeta(song.doc);
  const perBar = tabBarTicks(ts);
  const beat = tabBeatTicks(ts);

  const tabLanes = songLanes(song.doc).filter((l) => l.kind === "tab");
  const [laneId, setLaneId] = useState<string | null>(null);
  const lane = tabLanes.find((l) => l.id === laneId) ?? tabLanes[0] ?? null;

  const [cursor, setCursor] = useState<Cursor | null>(null);
  const [dur, setDur] = useState(DEFAULT_DUR);
  const [keypad, setKeypad] = useState(true);

  // Рядки й частини (структурна примітка відкриває частину).
  const parts: Part[] = [{ label: null, rows: [] }];
  let start = 0;
  layout(song).forEach((at) => {
    const kind = lineKind(at);
    if (kind === "note") return void parts.push({ label: at.words.replace(/^\/+\s*/, ""), rows: [] });
    const ticks = kind === "segment" ? lineTicks(at.line, ts) : 0;
    const columns = lane && ticks ? tabColumns(at.line.get(lane.id), ts, ticks) : [];
    parts[parts.length - 1].rows.push({ at, kind, ticks, start, columns });
    start += ticks;
  });
  const timed = parts.flatMap((p) => p.rows).filter((r) => r.ticks > 0);
  const rowOf = (line: Line) => timed.find((r) => r.at.line === line) ?? null;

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
    if (!live || !cursorRow) return timed[0] && moveTo({ line: timed[0].at.line, pos: 0 });
    const to = tabStepRight(cursorRow.columns, live.pos, dur, perBar, cursorRow.ticks);
    if (to !== null) return moveTo({ line: live.line, pos: to });
    const next = timed[timed.indexOf(cursorRow) + 1];
    if (next) moveTo({ line: next.at.line, pos: 0 });
  };
  const left = () => {
    if (!live || !cursorRow) return;
    const to = tabStepLeft(cursorRow.columns, live.pos, dur, perBar);
    if (to !== null) return moveTo({ line: live.line, pos: to });
    const prev = timed[timed.indexOf(cursorRow) - 1];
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

  // Курсор пішов за край видимого — гортаємо до нього (липкі рядки згори — `scroll-margin` курсора).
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

  const meta = readMeta(song.doc);
  const hint = !timed.length
    ? "У пісні немає тактів, а таби пишуться в такти рядка акордів. Розмітьте такти «|» в акордах у вертикальному редакторі."
    : canEdit && !lane
      ? "Торкніться такту й виберіть лад — доріжка табів з'явиться в пісні."
      : !canEdit && !lane
        ? "Табів у пісні ще немає. Писати їх — у режимі правки."
        : null;

  return (
    <div className="fixed inset-0 z-50 flex flex-col" style={{ background: PAPER, paddingLeft: "env(safe-area-inset-left)", paddingRight: "env(safe-area-inset-right)" }}>
      <header
        className={cn("relative z-30 flex shrink-0 items-center gap-1.5 border-b border-stone-300 px-1.5 py-1", SMALL_TILES)}
        style={{ background: PAPER, paddingTop: "max(0.25rem, env(safe-area-inset-top))" }}
      >
        <BackButton />
        <span className="min-w-0 flex-1 truncate text-base font-bold text-[#1e3a8a]">{meta.name || "Без назви"}</span>
        <SongActions />
        <ModeToggle />
      </header>
      {tabLanes.length > 1 && (
        <div className="flex shrink-0 gap-1 overflow-x-auto border-b border-stone-300 px-1.5 py-1" role="radiogroup" aria-label="Доріжка табів">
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
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <div className="mx-auto w-full max-w-xl pb-8">
          {hint && <p className="mx-3 my-2 rounded-lg bg-black/5 px-3 py-2 text-sm text-stone-600">{hint}</p>}
          {parts.map((part, i) =>
            part.label === null && !part.rows.length ? null : (
              // Частина пісні: її примітка липне згори, поки на екрані її рядки.
              <section key={i}>
                {part.label !== null && (
                  <div className="sticky top-0 z-20 flex items-center border-b border-stone-300 px-3 text-sm font-bold text-stone-700" style={{ height: SECTION_PX, background: PAPER }}>
                    <span className="truncate">{part.label}</span>
                  </div>
                )}
                {part.rows.map((row) => (
                  <RowView
                    key={rowKey(row)}
                    row={row}
                    top={part.label !== null ? SECTION_PX : 0}
                    perBar={perBar}
                    beat={beat}
                    dur={dur}
                    canEdit={canEdit}
                    cursor={live && live.line === row.at.line ? live.pos : null}
                    cursorSpan={column?.length ?? dur}
                    onPick={(pos) => moveTo({ line: row.at.line, pos })}
                  />
                ))}
              </section>
            ),
          )}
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

const rowKey = (row: Row) => `${row.at.first}:${row.at.at}`;

type RowProps = {
  row: Row;
  /** Під чим липнуть слова рядка: під структурною приміткою частини чи під самим верхом. */
  top: number;
  perBar: number;
  beat: number;
  dur: number;
  canEdit: boolean;
  /** Курсор у цьому рядку — тік від його початку. */
  cursor: number | null;
  cursorSpan: number;
  onPick: (pos: number) => void;
};

/** Рядок пісні: акорди й слова (липнуть, поки триває рядок) і під ними — зона табів, такт за тактом. */
function RowView({ row, top, perBar, beat, dur, canEdit, cursor, cursorSpan, onPick }: RowProps) {
  const { at, ticks, start, columns } = row;
  if (row.kind === "empty") return <div className="h-3" />;
  const bars = Array.from({ length: Math.ceil(ticks / perBar) }, (_, b) => ({ from: b * perBar, ticks: Math.min(perBar, ticks - b * perBar) }));
  return (
    <div>
      <div className={cn("z-10 px-3 pb-0.5 pt-1", ticks > 0 && "sticky shadow-[0_1px_0_0_rgba(120,95,50,0.18)]")} style={{ top, background: PAPER }}>
        {at.chords && <TextLine color={chordInk(false)} bold>{chordsInk(at.chords)}</TextLine>}
        {at.words && <TextLine color="#1e3a8a">{at.words}</TextLine>}
      </div>
      {ticks > 0 ? (
        <div className="pl-1 pr-2">
          {bars.map((bar) => {
            const abs = start + bar.from;
            const rest = abs % perBar;
            return (
              <TabStaff
                key={bar.from}
                label={`${Math.floor(abs / perBar) + 1}${rest ? `.${+(rest / EIGHTH_TICKS).toFixed(2)}` : ""}`}
                ticks={bar.ticks}
                perBar={perBar}
                beat={beat}
                dur={dur}
                columns={columns.filter((c) => c.time >= bar.from && c.time < bar.from + bar.ticks).map((c) => ({ ...c, time: c.time - bar.from }))}
                cursor={cursor !== null && cursor >= bar.from && cursor < bar.from + bar.ticks ? { time: cursor - bar.from, span: Math.min(cursorSpan, bar.ticks - (cursor - bar.from)) } : null}
                onPick={canEdit ? (time) => onPick(bar.from + time) : undefined}
              />
            );
          })}
        </div>
      ) : (
        canEdit && <p className="px-3 pb-1 text-xs text-stone-400">Рядок без тактів — табів у ньому немає</p>
      )}
    </div>
  );
}

function TextLine({ children, color, bold = false }: { children: ReactNode; color: string; bold?: boolean }) {
  return (
    <div className="whitespace-pre-wrap break-words" style={{ color, fontSize: 16, lineHeight: 1.45, fontWeight: bold ? 700 : 500 }}>
      {children}
    </div>
  );
}

/** Акорди: такти, що займають час, — яскраві, решта — бліді (`SONG-132`). */
const chordsInk = (text: string) =>
  chordRuns(text).map(({ from, to, timed }) => (
    <span key={from} style={{ color: chordInk(timed) }}>
      {text.slice(from, to)}
    </span>
  ));
