/**
 * Редактор доріжки на нотному стані — завжди вертикальний, для телефона: та
 * сама пісня, а правиться в ній одна доріжка, вибрана в «⋯» → «Редактор»
 * (`SONG-124`). Доріжка табів — редактор для Акіма (`SONG-135`–`SONG-150`):
 * шість струн, лади, тривалості й паузи; доріжка кахона — редактор ударних
 * (`SONG-155`–`SONG-159`): сітка кроків 1/32 (рядок — удар набору, `kits.ts`),
 * пади, без тривалостей. Решта в них спільна: такти, курсор, функції,
 * виділення, програвання. Стоїть, як горизонтальний, поверх звичайних барів.
 *
 *   [←] [Назва ⌄ / Таби · Акім]  [⋯] [📖|✏️]  ← шапка, як у кожного редактора (`SongTopBar`, `SONG-151`)
 *   Приспів (8)                          [↻]   ← «де ми»: частина, скільки в ній тактів,
 *                                        [▶]     ↻ ▶ — програвання доріжки, плитками справа (`StaffPlay`)
 *   | Am | F |                                   рядок, чий такт зараз згори (`SONG-141`);
 *   Ти святий, Господь                           липне під шапкою
 *   ────────────────────────────────────
 *   1 e ┤──10──8───────── │                  ← такти пісні підряд, такт — стан на
 *   2 e ┤──────────────── │                    всю ширину (`SONG-137`)
 *   - - - - - - - - - - - - - - - - - -        ← межа рядків
 *   3 e ┤──────────────── │
 *   ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━       ← межа частин
 *   4 e ┤──────────────── │
 *   [клавіатура]                               ← лише в правці (`StaffKeypad`): лади чи пади
 *
 * Довгий тап по такту виділяє його чи знімає (`SONG-147`), а поки є виділені,
 * — і звичайний тап (курсор тоді стоїть): виділені такти копіюються й
 * очищаються разом і крутяться по колу. Виділення — суцільною смугою від краю
 * до краю екрана, лише на цьому пристрої; знімає його «✕» на плашці внизу.
 *
 * Пише в доріжку пісні (ADR-0008) — ту саму, що показує смуга; тривалість
 * нот — `lengths` слота, паузи — `rests` (`model/staff.ts`, ADR-0015, ADR-0017,
 * ADR-0018).
 */
import { Fragment, useEffect, useLayoutEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { useCurrentUsername } from "#modules/SingleSong/components/SlateLyricsPlayground/elements/hooks";
import { useCanEditContent, useCanPlay, useCapoApplies } from "#modules/SingleSong/mode";
import {
  addLane,
  barRepeats,
  clearColumn,
  clearRange,
  clipFits,
  durOf,
  EIGHTH_TICKS,
  layout,
  lengthAt,
  lengthShort,
  lineKind,
  linesOf,
  lineTicks,
  readMeta,
  readRange,
  setColumnLength,
  Song,
  songLanes,
  staffBarTicks,
  staffBeatTicks,
  staffColumns,
  staffSlotForWrite,
  stepLeft,
  stepRight,
  tapNote,
  toggleHit,
  toggleRepeat,
  toggleTabEffect,
  undo,
  undoable,
  writeRange,
  writeRest,
  type BarClip,
  type Line,
  type LineAt,
  type StaffColumn,
  type StaffKind,
  type TabEffect,
} from "../../model";
import { AutoscrollButton, AutoscrollFollow, CountInToggle, CuesToggle } from "../../autoscroll/Autoscroll";
import { lanePlayer } from "../../playback/player";
import type { Span } from "../../playback/timeline";
import { chordRuns, chordInk } from "../chordInk";
import { SongTopBar } from "../header/SongTopBar";
import { chooseSongEditor, useChosenLane } from "../useSongFormat";
import { useDocVersion } from "../useLinesDoc";
import { useSongSession } from "../useSongSession";
import { DrumGrid } from "./DrumGrid";
import { DrumPads } from "./DrumPads";
import { drumPadsPx, kitOf, type Kit } from "./kits";
import { barsWord, GRID_STEP, PAPER, SELECTED_BLEED, staffLane } from "./shared";
import { StaffKeypad } from "./StaffKeypad";
import { StaffPlay, type StaffPlan } from "./StaffPlay";
import { TAB_FRETS_PX, TabFrets } from "./TabFrets";
import { TabStaff } from "./TabStaff";

/** Плитки автоскролу — розміру плиток програвання (`STRIP_BUTTON`). */
const STAFF_TILE = "size-10 rounded-[14px] [&_svg]:size-5";

/** Тривалість, вибрана на клавіатурі спершу, — восьма. */
const DEFAULT_DUR = 48;

/**
 * Рядок пісні з тактами: `ln` — номер у пісні (`layout`, ним рядок знає
 * програвач), `ticks` — довжина, `start` — початок у пісні (тіки), `part` —
 * частина пісні, `repeats` — повтори його тактів.
 */
type Row = { at: LineAt; ln: number; ticks: number; start: number; columns: StaffColumn[]; part: number; repeats: ReturnType<typeof barRepeats> };
/** Такт пісні: рядок, початок у ньому, довжина (останній у рядку буває коротший). */
type Bar = { row: Row; from: number; ticks: number };
/** Частина пісні — від структурної примітки до наступної; `ticks` — скільки тривають її рядки. */
type Part = { label: string | null; ticks: number };
/** Курсор: рядок, тік від його початку, вибрана лінія — струна табів (з 0; `null` — не вибрана; в ударних — завжди `null`). */
type Cursor = { line: Line; pos: number; string: number | null };

/** Скопійовані такти — на весь застосунок, до перезавантаження: вставляються й в іншу пісню (у доріжку того ж виду). */
let copiedBars: BarClip[] | null = null;
const NO_REPEATS = { start: false, end: false };
const spanOf = (b: Bar, from = b.from): Span => ({ line: b.row.ln, from, to: b.from + b.ticks });
/** Такт, у якому тік `tick` рядка `ln`. */
const barAt = (bars: readonly Bar[], ln: number, tick: number) => bars.findIndex((b) => b.row.ln === ln && tick >= b.from && tick < b.from + b.ticks);

/** Що редактор каже про вид доріжки: як назвати те, що пишуть, і що грає. */
const WORDS: Record<StaffKind, { what: string; empty: string; first: string; keypad: string }> = {
  tab: { what: "таби", empty: "Табів у пісні ще немає", first: "Торкніться такту й виберіть лад — доріжка табів з'явиться в пісні.", keypad: "Клавіатура табів" },
  cajon: { what: "кахон", empty: "Кахона в пісні ще немає", first: "Торкніться такту й виберіть удар — доріжка кахона з'явиться в пісні.", keypad: "Клавіатура кахона" },
};

export function StaffSong({ song }: { song: Song }) {
  const canEdit = useCanEditContent();
  const me = useCurrentUsername() ?? null;
  useDocVersion(song.doc);
  useSongSession(song);
  const capoApplies = useCapoApplies();
  const reading = useCanPlay();
  const scroller = useRef<HTMLDivElement>(null);
  const meta = readMeta(song.doc);
  const ts = meta.timeSignature;
  const perBar = staffBarTicks(ts);
  const beat = staffBeatTicks(ts);

  // Яку доріжку правити — з вибору редактора (`SONG-136`, `SONG-155`); не вибрано чи її прибрали — першу того ж виду.
  const { lane, kind } = staffLane(song.doc, useChosenLane());
  const kit = kitOf(kind);
  const words = WORDS[kind];
  // Програвач читає доріжку на кожному такті — бере ту, що на екрані зараз.
  const laneRef = useRef(lane?.id);
  laneRef.current = lane?.id;
  // Іншу доріжку вибрали в «⋯» → «Редактор» — курсор і звук тієї, що була, не переносяться.
  // Перша доріжка, що з'явилась від першої ноти, курсора не скидає.
  const shownLane = useRef(lane?.id);
  useEffect(() => {
    if (shownLane.current === lane?.id) return;
    if (shownLane.current !== undefined) {
      setCursor(null);
      lanePlayer.stop();
    }
    shownLane.current = lane?.id;
  }, [lane?.id]);

  const [cursor, setCursor] = useState<Cursor | null>(null);
  const [dur, setDur] = useState(DEFAULT_DUR);
  const [keypad, setKeypad] = useState(true);
  const [clip, setClip] = useState(copiedBars);
  /** Виділені такти (`SONG-147`): маркер рядка й початок такту в ньому. */
  const [selection, setSelection] = useState<{ line: Line; from: number }[]>([]);
  const [confirm, setConfirm] = useState<{ text: string; yes: () => void } | null>(null);

  // Рядки з тактами — підряд (`SONG-137`); структурна примітка відкриває частину, рядки без тактів тактів не дають.
  const parts: Part[] = [{ label: null, ticks: 0 }];
  const rows: Row[] = [];
  let start = 0;
  layout(song).forEach((at, ln) => {
    const lk = lineKind(at);
    if (lk === "note") return void parts.push({ label: at.words.replace(/^\/+\s*/, "").replace(/:\s*$/, ""), ticks: 0 });
    const ticks = lk === "segment" ? lineTicks(at.line, ts) : 0;
    if (!ticks) return;
    const part = parts.length - 1;
    parts[part].ticks += ticks;
    const slot = lane ? at.line.get(lane.id) : undefined;
    rows.push({ at, ln, ticks, start, part, columns: staffColumns(kind, slot, ts, ticks), repeats: barRepeats(slot) });
    start += ticks;
  });
  const rowOf = (line: Line) => rows.find((r) => r.at.line === line) ?? null;
  const bars: Bar[] = rows.flatMap((row) => Array.from({ length: Math.ceil(row.ticks / perBar) }, (_, b) => ({ row, from: b * perBar, ticks: Math.min(perBar, row.ticks - b * perBar) })));
  const barNo = (b: Bar) => Math.floor((b.row.start + b.from) / perBar) + 1;
  // Виділені — живі (рядок є й такт у ньому), по порядку пісні.
  const selected = bars.filter((b) => selection.some((p) => p.line === b.row.at.line && p.from === b.from));
  const toggleBar = (line: Line, from: number) =>
    setSelection((sel) => (sel.some((p) => p.line === line && p.from === from) ? sel.filter((p) => !(p.line === line && p.from === from)) : [...sel, { line, from }]));

  // Курсор — на маркері рядка: чужі правки вище не зсувають його. Рядок зник чи вкоротився — курсора немає.
  const cursorRow = cursor && rowOf(cursor.line);
  const live = cursor && cursorRow && cursor.pos < cursorRow.ticks ? cursor : null;
  const column = live && cursorRow ? (cursorRow.columns.find((c) => c.time === live.pos) ?? null) : null;
  // Ударні: курсор — клітинка сітки 1/32 (`SONG-158`); її удари — з колонок, що в неї припадають (і не на її початку).
  const cellHits = kit && live && cursorRow ? cursorRow.columns.filter((c) => c.time >= live.pos && c.time < live.pos + GRID_STEP).flatMap((c) => c.notes.map((n) => n.line)) : null;

  /** Курсор сюди; струна — та сама, якщо не сказано іншої. */
  const moveTo = (next: { line: Line; pos: number; string?: number | null }) => {
    setCursor({ ...next, string: next.string === undefined ? (cursor?.string ?? null) : next.string });
    const length = rowOf(next.line)?.columns.find((c) => c.time === next.pos)?.length;
    if (length && !kit) setDur(durOf(length)); // стали на ноту — клавіатура показує її тривалість
  };
  // Поза правкою курсора немає.
  useEffect(() => {
    if (!canEdit) setCursor(null);
  }, [canEdit]);

  const right = () => {
    if (!live || !cursorRow) return rows[0] && moveTo({ line: rows[0].at.line, pos: 0 });
    // Ударні — на клітинку, таби — на тривалість (`SONG-139`).
    const to = kit ? (live.pos + GRID_STEP < cursorRow.ticks ? live.pos + GRID_STEP : null) : stepRight(cursorRow.columns, live.pos, dur, perBar, cursorRow.ticks);
    if (to !== null) return moveTo({ line: live.line, pos: to });
    const next = rows[rows.indexOf(cursorRow) + 1];
    if (next) moveTo({ line: next.at.line, pos: 0 });
  };
  const left = () => {
    if (!live || !cursorRow) return;
    const to = kit ? (live.pos > 0 ? live.pos - GRID_STEP : null) : stepLeft(cursorRow.columns, live.pos, dur, perBar);
    if (to !== null) return moveTo({ line: live.line, pos: to });
    const prev = rows[rows.indexOf(cursorRow) - 1];
    if (prev) moveTo({ line: prev.at.line, pos: kit ? Math.ceil(prev.ticks / GRID_STEP) * GRID_STEP - GRID_STEP : (stepLeft(prev.columns, prev.ticks, dur, perBar) ?? 0) });
  };

  /** Правка доріжки одним кроком undo; доріжки цього виду в пісні ще немає — вона з'являється тим самим кроком. */
  const writeAll = (fn: (slotOf: (line: Line) => ReturnType<typeof staffSlotForWrite>) => void) => {
    let id = lane?.id ?? null;
    undoable(song, () => {
      if (!id) id = addLane(song, kind, linesOf(song));
      const laneId = id;
      fn((line) => staffSlotForWrite(kind, line, laneId));
    });
    if (!lane) chooseSongEditor("lane", id);
  };
  /** Правка в рядку курсора, на його місці. */
  const write = (fn: (slot: ReturnType<typeof staffSlotForWrite>, pos: number) => void) => {
    if (live) writeAll((slotOf) => fn(slotOf(live.line), live.pos));
  };
  /** Лад табів на струну `line` у колонку курсора; той самий ще раз — стертий. */
  const onNote = (line: number, value: string) => {
    write((slot, pos) => tapNote(slot, ts, pos, line, value, lengthAt(dur, pos, perBar)));
    if (live) setCursor({ ...live, string: line }); // струна ладу — вибрана нота для прийомів
  };
  /** Удар у клітинку курсора (`SONG-158`): той самий ще раз — стертий; тривалості немає. */
  const onHit = (line: number) => write((slot, pos) => toggleHit(kind, slot, ts, pos, line, GRID_STEP));
  const onDel = () => {
    if (kit) return cellHits?.length && write((slot, pos) => clearRange(kind, slot, ts, pos, pos + GRID_STEP));
    if (column) write((slot, pos) => clearColumn(slot, ts, pos));
  };
  const onRest = () => write((slot, pos) => writeRest(slot, ts, pos, lengthAt(dur, pos, perBar)));
  const onDur = (ticks: number) => {
    setDur(ticks);
    if (column) write((slot, pos) => setColumnLength(slot, ts, pos, lengthAt(ticks, pos, perBar)));
  };

  // Функції (`SONG-143`–`SONG-148`): такт курсора — `bars[at]`, `bar` — його номер у рядку з 0.
  const bar = live ? Math.floor(live.pos / perBar) : 0;
  const at = live && cursorRow ? bars.findIndex((b) => b.row === cursorRow && b.from === bar * perBar) : -1;
  const cursorBar = bars[at] ?? null;
  /** Попередній такт пісні: у цьому рядку чи останній — у попередньому. */
  const prevBar = at > 0 ? bars[at - 1] : null;
  /** З чим дії «копіювати» й «очистити»: виділені такти, без них — такт курсора. */
  const acted = selected.length ? selected : cursorBar ? [cursorBar] : [];
  const picked = live && live.string !== null ? (column?.notes.find((n) => n.line === live.string) ?? null) : null;
  const readBar = (b: Bar) => readRange(kind, lane ? b.row.at.line.get(lane.id) : undefined, ts, b.from, b.from + b.ticks);
  /** Скопійоване вставляється лише в доріжку того ж виду. */
  const pastable = clip?.length && clip.every((c) => c.kind === kind) ? clip : null;

  // Перепитування — про місце, де стояв курсор: зрушив — питання геть.
  useEffect(() => setConfirm(null), [live?.line, live?.pos, lane?.id]);

  /**
   * Такти `clips` підряд з такту курсора, через рядки (`SONG-148`). Там ноти,
   * такт коротший чи пісня скінчиться раніше — спершу перепитати.
   */
  const pasteBars = (clips: BarClip[]) => {
    if (at < 0) return;
    const targets = bars.slice(at, at + clips.length);
    const run = () => writeAll((slotOf) => targets.forEach((b, k) => writeRange(slotOf(b.row.at.line), ts, b.from, b.ticks, clips[k])));
    const busy = targets.filter((b) => b.row.columns.some((c) => c.time >= b.from && c.time < b.from + b.ticks));
    const cut = targets.filter((b, k) => !clipFits(clips[k], b.ticks));
    const list = (bs: Bar[]) => `${bs.length > 1 ? "Такти" : "Такт"} ${bs.map(barNo).join(", ")}`;
    const text = [
      busy.length > 0 && `${list(busy)} не ${busy.length > 1 ? "порожні — їхні" : "порожній — його"} ноти заміняться.`,
      cut.length > 0 && `${list(cut)} ${cut.length > 1 ? "коротші" : "коротший"} — кінець скопійованого не влізе.`,
      targets.length < clips.length && `До кінця пісні влізе ${targets.length} з ${clips.length} тактів.`,
    ].filter(Boolean);
    if (!text.length) return run();
    setConfirm({ text: `${text.join(" ")} Вставити?`, yes: () => (setConfirm(null), run()) });
  };

  const tools = {
    bar: !!cursorBar,
    selected: selected.length,
    clipBars: pastable?.length ?? 0,
    canPaste: !!pastable,
    canRepeatPrev: !!prevBar && !!lane,
    // Прийоми — лише в табів (`SONG-144`); в ударних їхніх рядів у панелі немає.
    effects: kind === "tab" ? (picked ? (picked.effects ?? []) : null) : undefined,
    repeats: cursorRow?.repeats.get(bar) ?? NO_REPEATS,
    confirm: confirm && { text: confirm.text, onYes: confirm.yes, onNo: () => setConfirm(null) },
    onCopy: () => {
      if (!acted.length) return;
      copiedBars = acted.map(readBar);
      setClip(copiedBars);
    },
    onPaste: () => pastable && pasteBars(pastable),
    onClear: () => lane && acted.length > 0 && writeAll((slotOf) => acted.forEach((b) => clearRange(kind, slotOf(b.row.at.line), ts, b.from, b.from + b.ticks))),
    onRepeatPrev: () => prevBar && lane && pasteBars([readBar(prevBar)]),
    onEffect: (effect: TabEffect) => {
      const string = live?.string;
      if (string != null) write((slot, pos) => toggleTabEffect(slot, ts, pos, string, effect));
    },
    onRepeat: (side: "start" | "end") => write((slot) => toggleRepeat(slot, bar, side)),
  };

  /** Такт під зоною «де ми» — звідки грати в читанні (чи без курсора). */
  const barUnderZone = () => {
    const key = topBar();
    const [ln, from] = (key ?? "").split(":").map(Number);
    return key ? bars.findIndex((b) => b.row.ln === ln && b.from === from) : -1;
  };
  /** Програвання (`SONG-150`): від курсора чи такту під зоною; по колу — виділені чи такт, що звучить. */
  const plan: StaffPlan = {
    toEnd: () => {
      const i = at >= 0 && live ? at : Math.max(0, barUnderZone());
      return bars.slice(i).map((b, k) => spanOf(b, k === 0 && i === at && live ? live.pos : b.from));
    },
    loop: (last) => {
      if (selected.length) return selected.map((b) => spanOf(b));
      const i = last ? barAt(bars, last.line, last.from) : at >= 0 ? at : barUnderZone();
      return bars[i] ? [spanOf(bars[i])] : [];
    },
    after: (last) => {
      const i = barAt(bars, last.line, last.from);
      return i < 0 ? [] : bars.slice(i + 1).map((b) => spanOf(b));
    },
  };
  const hidden = () => songLanes(song.doc).filter((l) => l.id !== laneRef.current).map((l) => l.id);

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
    document.querySelector("[data-staff-cursor]")?.scrollIntoView({ block: "nearest" });
  }, [live?.line, live?.pos]);

  // Сторінка під цим виглядом не гортається: гортається сама пісня.
  useEffect(() => {
    const html = document.documentElement;
    const was = html.style.overflow;
    html.style.overflow = "hidden";
    return () => void (html.style.overflow = was);
  }, []);

  const hint = !rows.length
    ? `У пісні немає тактів, а ${words.what} пишуться в такти рядка акордів. Розмітьте такти «|» в акордах в Аркуші.`
    : canEdit && !lane
      ? words.first
      : !canEdit && !lane
        ? `${words.empty}. Писати — у режимі правки.`
        : null;

  return (
    <div className="fixed inset-0 z-50 flex flex-col" style={{ background: PAPER, paddingLeft: "env(safe-area-inset-left)", paddingRight: "env(safe-area-inset-right)" }}>
      {/* Шапка — завжди згори, поза прокруткою (Герман 2026-12-13), та сама, що в Аркуші (`SONG-151`). */}
      <SongTopBar song={song} me={me} canEdit={canEdit} capoApplies={capoApplies} className="mx-auto w-full max-w-xl shrink-0" />
      {/* ↻ ▶ — плитками під шапкою справа (`SONG-150`): місце нульової висоти, плитки висять над піснею. */}
      {/* Автоскрол гурту — під ними, лише в читанні (`SCROLL-4`, `SCROLL-5`): ті самі правила, що в Аркуші й смузі (JUS-60). */}
      {(lane || (reading && rows.length > 0)) && (
        <div className="relative z-30 mx-auto h-0 w-full max-w-xl shrink-0">
          <div className="absolute top-2 right-2 flex flex-col items-end gap-1.5">
            {lane && <StaffPlay song={song} me={me} perBar={perBar} plan={plan} what={words.what} selectionKey={selected.map(barNo).join(",")} hidden={hidden} />}
            {reading && rows.length > 0 && <AutoscrollButton song={song} where="staff" scroller={scroller} className={STAFF_TILE} />}
            {reading && rows.length > 0 && <CountInToggle song={song} className={STAFF_TILE} />}
            {reading && rows.length > 0 && <CuesToggle song={song} className={STAFF_TILE} />}
          </div>
        </div>
      )}
      <AutoscrollFollow song={song} where="staff" scroller={scroller} />
      <div ref={scroller} data-staff-scroller="" className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <div className="mx-auto w-full max-w-xl pb-8">
          {rows.length > 0 && <NowZone rows={rows} parts={parts} ts={ts} />}
          {hint && <p className="my-2 mr-14 ml-3 rounded-lg bg-black/5 px-3 py-2 text-sm text-stone-600">{hint}</p>}
          <div className="pl-1 pr-2 pt-1">
            {rows.map((row, i) => (
              <Fragment key={`${row.at.first}:${row.at.at}`}>
                {/* Межі між тактами різних рядків — пунктир, різних частин — товста риска; між двома виділеними — теж виділена. */}
                {i > 0 && (
                  <div aria-hidden className="relative" data-staff-part-rule={rows[i - 1].part !== row.part ? "" : undefined} data-staff-line-rule={rows[i - 1].part !== row.part ? undefined : ""}>
                    {/* Відступи — всередині обгортки (не `my-*`): виділення заливає й їх. */}
                    {rows[i - 1].part !== row.part ? (
                      <div className="py-2">
                        <div className="mx-1 h-[3px] rounded-full bg-stone-600" />
                      </div>
                    ) : (
                      <div className="py-0.5">
                        <div className="mx-3 border-t border-dashed border-stone-400" />
                      </div>
                    )}
                    {selected.some((b) => b.row === rows[i - 1] && b.from + b.ticks === rows[i - 1].ticks) && selected.some((b) => b.row === row && b.from === 0) && (
                      <div className="pointer-events-none absolute inset-0 mix-blend-multiply" style={SELECTED_BLEED} />
                    )}
                  </div>
                )}
                <RowStaves
                  index={i}
                  row={row}
                  kit={kit}
                  perBar={perBar}
                  beat={beat}
                  dur={dur}
                  canEdit={canEdit}
                  cursor={live && live.line === row.at.line ? live.pos : null}
                  cursorSpan={kit ? GRID_STEP : (column?.length ?? dur)}
                  cursorString={live?.string ?? null}
                  onPick={(pos, string) => moveTo({ line: row.at.line, pos, string })}
                  selected={selected.filter((b) => b.row === row).map((b) => b.from)}
                  selecting={selected.length > 0}
                  onToggle={(from) => toggleBar(row.at.line, from)}
                />
              </Fragment>
            ))}
          </div>
        </div>
      </div>
      {/* Є виділені такти — рядок над клавіатурою (у читанні — внизу): скільки й «зняти». */}
      {selected.length > 0 && (
        <div data-staff-selection="" className="shrink-0 border-t border-stone-300" style={{ background: PAPER, paddingBottom: canEdit ? undefined : "env(safe-area-inset-bottom)" }}>
          <div className="mx-auto flex w-full max-w-xl items-center gap-2 py-0.5 pl-3 pr-1 text-sm text-stone-700">
            <span aria-hidden className="size-3 rounded-sm bg-blue-500/40" />
            <span className="flex-1">Виділено: {barsWord(selected.length)}</span>
            <button type="button" onClick={() => setSelection([])} aria-label="Зняти виділення" title="Зняти виділення" className="flex h-9 items-center gap-1 rounded-lg px-2 active:bg-black/10">
              Зняти
              <X className="size-4" />
            </button>
          </div>
        </div>
      )}
      {canEdit && (
        <StaffKeypad
          label={words.keypad}
          input={
            kit ? (
              <DrumPads kit={kit} hits={cellHits} onHit={onHit} />
            ) : (
              <TabFrets frets={live ? [0, 1, 2, 3, 4, 5].map((s) => column?.notes.find((n) => n.line === s)?.value ?? null) : null} onFret={onNote} />
            )
          }
          inputPx={kit ? drumPadsPx(kit) : TAB_FRETS_PX}
          open={keypad}
          setOpen={setKeypad}
          durations={kit ? undefined : { dur, onDur, onRest }}
          picked={!!live}
          filled={kit ? !!cellHits?.length : !!column}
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
 * Стан — тут, а не в `StaffSong`: прокрутка перемальовує лише зону, а не всі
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
    const staves = el.closest("[data-staff-scroller]")?.querySelectorAll<HTMLElement>("[data-staff-row]") ?? [];
    // Перший такт, що здебільшого видно під зоною: такти йдуть згори вниз — двійковий пошук.
    let [lo, hi] = [0, staves.length];
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      const r = staves[mid].getBoundingClientRect();
      if (r.top + r.height / 2 > bottom) hi = mid;
      else lo = mid + 1;
    }
    const hit = staves[Math.min(lo, staves.length - 1)];
    if (hit) setIndex(Number(hit.dataset.staffRow));
  };
  useLayoutEffect(measure);
  useEffect(() => {
    const scroller = zone.current?.closest("[data-staff-scroller]");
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
    <div ref={zone} data-staff-now="" aria-live="polite" className="sticky top-0 z-20 border-b border-stone-300 py-1 pr-14 pl-3" style={{ background: PAPER }}>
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
  /** Набір ударних — такти станом ударних; `null` — таби. */
  kit: Kit | null;
  perBar: number;
  beat: number;
  dur: number;
  canEdit: boolean;
  /** Курсор у цьому рядку — тік від його початку. */
  cursor: number | null;
  cursorSpan: number;
  cursorString: number | null;
  /** Тап по такту: курсор сюди; `string` — струна табів під пальцем (ударні — `null`). */
  onPick: (pos: number, string: number | null) => void;
  /** Початки виділених тактів рядка. */
  selected: readonly number[];
  /** Є виділені такти — звичайний тап теж виділяє й знімає. */
  selecting: boolean;
  /** Довгий тап по такту, що починається з `from` (а поки `selecting` — і звичайний). */
  onToggle: (from: number) => void;
};

/** Такти рядка — стан за станом, без слів: їх показує зона «де ми». `data-staff-bar` — «рядок:початок», по ньому програвач знаходить такт. */
function RowStaves({ index, row, kit, perBar, beat, dur, canEdit, cursor, cursorSpan, cursorString, onPick, selected, selecting, onToggle }: StavesProps) {
  const { ticks, start, columns } = row;
  const bars = Array.from({ length: Math.ceil(ticks / perBar) }, (_, b) => ({ from: b * perBar, ticks: Math.min(perBar, ticks - b * perBar) }));
  return bars.map((bar) => {
    const abs = start + bar.from;
    const rest = abs % perBar;
    const props = {
      label: `${Math.floor(abs / perBar) + 1}${rest ? `.${+(rest / EIGHTH_TICKS).toFixed(2)}` : ""}`,
      ticks: bar.ticks,
      perBar,
      beat,
      columns: columns.filter((c) => c.time >= bar.from && c.time < bar.from + bar.ticks).map((c) => ({ ...c, time: c.time - bar.from })),
      repeats: row.repeats.get(bar.from / perBar),
      selected: selected.includes(bar.from),
      selecting,
      onSelect: () => onToggle(bar.from),
    };
    const at = cursor !== null && cursor >= bar.from && cursor < bar.from + bar.ticks ? { time: cursor - bar.from, span: Math.min(cursorSpan, bar.ticks - (cursor - bar.from)) } : null;
    return (
      <div key={bar.from} className="relative" data-staff-row={index} data-staff-bar={`${row.ln}:${bar.from}`} data-ticks={bar.ticks}>
        {kit ? (
          <DrumGrid {...props} kit={kit} cursor={at && at.time} onPick={canEdit ? (time) => onPick(bar.from + time, null) : undefined} />
        ) : (
          <TabStaff {...props} dur={dur} cursor={at && { ...at, line: cursorString }} onPick={canEdit ? (time, string) => onPick(bar.from + time, string) : undefined} />
        )}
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

/** Перший такт, що здебільшого видно під зоною «де ми»: його `data-staff-bar`. Такти йдуть згори вниз — двійковий пошук. */
function topBar(): string | null {
  const bottom = document.querySelector("[data-staff-now]")?.getBoundingClientRect().bottom ?? 0;
  const staves = document.querySelectorAll<HTMLElement>("[data-staff-scroller] [data-staff-bar]");
  let [lo, hi] = [0, staves.length];
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    const r = staves[mid].getBoundingClientRect();
    if (r.top + r.height / 2 > bottom) hi = mid;
    else lo = mid + 1;
  }
  return staves[Math.min(lo, staves.length - 1)]?.dataset.staffBar ?? null;
}
