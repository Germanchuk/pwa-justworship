/**
 * Редактор для Акіма (`SONG-135`–`SONG-142`) — завжди вертикальний, для
 * телефона: та сама пісня, а правиться в ній доріжка табів. Відкривається з
 * «⋯» (`SONG-124`) і стоїть, як горизонтальний, поверх звичайних барів.
 *
 *   [←] [Назва]        [↻] [▶] [⋯] [📖|✏️]   ← шапка — завжди згори; ↻ ▶ — програвання табів (`AkimPlay`)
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
 * Довгий тап по такту виділяє його чи знімає (`SONG-147`): виділені такти
 * копіюються й очищаються разом і крутяться по колу. Виділення — лише на цьому
 * пристрої; знімає його «✕» на плашці внизу.
 *
 * Пише в доріжку табів пісні (ADR-0008) — ту саму, що показує смуга; тривалість
 * нот — `lengths` слота, паузи — `rests` (`model/tabs.ts`, ADR-0015, ADR-0017).
 */
import { Fragment, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import { useCurrentUsername } from "#modules/SingleSong/components/SlateLyricsPlayground/elements/hooks";
import { useCanEditContent } from "#modules/SingleSong/mode";
import { SongActions } from "#modules/SingleSong/components/SongControls/SongActions";
import {
  addLane,
  clearTabColumn,
  clearTabRange,
  clipFits,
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
  writeTabRest,
  type Line,
  type LineAt,
  type TabClip,
  type TabColumn,
  type TabEffect,
} from "../../model";
import { lanePlayer } from "../../playback/player";
import type { Span } from "../../playback/timeline";
import { chordRuns, chordInk } from "../chordInk";
import { BackButton, ModeToggle } from "../strip/StripSong";
import { useDocVersion } from "../useLinesDoc";
import { useSongSession } from "../useSongSession";
import { AkimPlay, type AkimPlan } from "./AkimPlay";
import { barsWord } from "./shared";
import { TabKeypad } from "./TabKeypad";
import { PAPER, TabStaff } from "./TabStaff";

/** Кнопки меню пісні в шапці менші, як у горизонтальному. */
const SMALL_TILES = "[&_.size-13]:size-10 [&_.size-13]:rounded-[14px] [&_svg]:max-h-6 [&_svg]:max-w-6";
const DEFAULT_DUR = 48;

/**
 * Рядок пісні з тактами: `ln` — номер у пісні (`layout`, ним рядок знає
 * програвач), `ticks` — довжина, `start` — початок у пісні (тіки), `part` —
 * частина пісні, `repeats` — повтори його тактів.
 */
type Row = { at: LineAt; ln: number; ticks: number; start: number; columns: TabColumn[]; part: number; repeats: ReturnType<typeof tabRepeats> };
/** Такт пісні: рядок, початок у ньому, довжина (останній у рядку буває коротший). */
type Bar = { row: Row; from: number; ticks: number };
/** Частина пісні — від структурної примітки до наступної; `ticks` — скільки тривають її рядки. */
type Part = { label: string | null; ticks: number };
/** Курсор: рядок, тік від його початку, вибрана струна (з 0; `null` — не вибрана). */
type Cursor = { line: Line; pos: number; string: number | null };

/** Скопійовані такти — на весь застосунок, до перезавантаження: вставляються й в іншу пісню. */
let copiedBars: TabClip[] | null = null;
const NO_REPEATS = { start: false, end: false };
const spanOf = (b: Bar, from = b.from): Span => ({ line: b.row.ln, from, to: b.from + b.ticks });
/** Такт, у якому тік `tick` рядка `ln`. */
const barAt = (bars: readonly Bar[], ln: number, tick: number) => bars.findIndex((b) => b.row.ln === ln && tick >= b.from && tick < b.from + b.ticks);

export function AkimSong({ song }: { song: Song }) {
  const canEdit = useCanEditContent();
  const me = useCurrentUsername() ?? null;
  useDocVersion(song.doc);
  useSongSession(song);
  const playing = useSyncExternalStore(lanePlayer.listen, lanePlayer.getState) !== "idle";
  const meta = readMeta(song.doc);
  const ts = meta.timeSignature;
  const perBar = tabBarTicks(ts);
  const beat = tabBeatTicks(ts);

  const tabLanes = songLanes(song.doc).filter((l) => l.kind === "tab");
  const [laneId, setLaneId] = useState<string | null>(null);
  const lane = tabLanes.find((l) => l.id === laneId) ?? tabLanes[0] ?? null;
  // Програвач читає доріжку на кожному такті — бере ту, що на екрані зараз.
  const laneRef = useRef(lane?.id);
  laneRef.current = lane?.id;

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
    const kind = lineKind(at);
    if (kind === "note") return void parts.push({ label: at.words.replace(/^\/+\s*/, "").replace(/:\s*$/, ""), ticks: 0 });
    const ticks = kind === "segment" ? lineTicks(at.line, ts) : 0;
    if (!ticks) return;
    const part = parts.length - 1;
    parts[part].ticks += ticks;
    const slot = lane ? at.line.get(lane.id) : undefined;
    rows.push({ at, ln, ticks, start, part, columns: tabColumns(slot, ts, ticks), repeats: tabRepeats(slot) });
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

  /** Правка доріжки табів одним кроком undo; табів у пісні ще немає — доріжка з'являється тим самим кроком. */
  const writeAll = (fn: (slotOf: (line: Line) => ReturnType<typeof tabSlotForWrite>) => void) => {
    let id = lane?.id ?? null;
    undoable(song, () => {
      if (!id) id = addLane(song, "tab", linesOf(song));
      const laneId = id;
      fn((line) => tabSlotForWrite(line, laneId));
    });
    if (!lane) setLaneId(id);
  };
  /** Правка в рядку курсора, на його місці. */
  const write = (fn: (slot: ReturnType<typeof tabSlotForWrite>, pos: number) => void) => {
    if (live) writeAll((slotOf) => fn(slotOf(live.line), live.pos));
  };
  const onFret = (string: number, fret: string) => {
    write((slot, pos) => tapTabFret(slot, ts, pos, string, fret, tabLengthAt(dur, pos, perBar)));
    if (live) setCursor({ ...live, string }); // струна ладу — вибрана нота для прийомів
  };
  const onDel = () => column && write((slot, pos) => clearTabColumn(slot, ts, pos));
  const onRest = () => write((slot, pos) => writeTabRest(slot, ts, pos, tabLengthAt(dur, pos, perBar)));
  const onDur = (ticks: number) => {
    setDur(ticks);
    if (column) write((slot, pos) => setTabColumnLength(slot, ts, pos, tabLengthAt(ticks, pos, perBar)));
  };

  // Функції (`SONG-143`–`SONG-148`): такт курсора — `bars[at]`, `bar` — його номер у рядку з 0.
  const bar = live ? Math.floor(live.pos / perBar) : 0;
  const at = live && cursorRow ? bars.findIndex((b) => b.row === cursorRow && b.from === bar * perBar) : -1;
  const cursorBar = bars[at] ?? null;
  /** Попередній такт пісні: у цьому рядку чи останній — у попередньому. */
  const prevBar = at > 0 ? bars[at - 1] : null;
  /** З чим дії «копіювати» й «очистити»: виділені такти, без них — такт курсора. */
  const acted = selected.length ? selected : cursorBar ? [cursorBar] : [];
  const picked = live && live.string !== null ? (column?.notes.find((n) => n.string === live.string) ?? null) : null;
  const readBar = (b: Bar) => readTabRange(lane ? b.row.at.line.get(lane.id) : undefined, ts, b.from, b.from + b.ticks);

  // Перепитування — про місце, де стояв курсор: зрушив — питання геть.
  useEffect(() => setConfirm(null), [live?.line, live?.pos, lane?.id]);

  /**
   * Такти `clips` підряд з такту курсора, через рядки (`SONG-148`). Там ноти,
   * такт коротший чи пісня скінчиться раніше — спершу перепитати.
   */
  const pasteBars = (clips: TabClip[]) => {
    if (at < 0) return;
    const targets = bars.slice(at, at + clips.length);
    const run = () => writeAll((slotOf) => targets.forEach((b, k) => writeTabRange(slotOf(b.row.at.line), ts, b.from, b.ticks, clips[k])));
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
    clipBars: clip?.length ?? 0,
    canPaste: !!clip?.length,
    canRepeatPrev: !!prevBar && !!lane,
    effects: picked ? (picked.effects ?? []) : null,
    repeats: cursorRow?.repeats.get(bar) ?? NO_REPEATS,
    confirm: confirm && { text: confirm.text, onYes: confirm.yes, onNo: () => setConfirm(null) },
    onCopy: () => {
      if (!acted.length) return;
      copiedBars = acted.map(readBar);
      setClip(copiedBars);
    },
    onPaste: () => clip && pasteBars(clip),
    onClear: () => lane && acted.length > 0 && writeAll((slotOf) => acted.forEach((b) => clearTabRange(slotOf(b.row.at.line), ts, b.from, b.from + b.ticks))),
    onRepeatPrev: () => prevBar && lane && pasteBars([readBar(prevBar)]),
    onEffect: (effect: TabEffect) => {
      const string = live?.string;
      if (string != null) write((slot, pos) => toggleTabEffect(slot, ts, pos, string, effect));
    },
    onRepeat: (side: "start" | "end") => write((slot) => toggleTabRepeat(slot, bar, side)),
  };

  /** Такт під зоною «де ми» — звідки грати в читанні (чи без курсора). */
  const barUnderZone = () => {
    const key = topBar();
    const [ln, from] = (key ?? "").split(":").map(Number);
    return key ? bars.findIndex((b) => b.row.ln === ln && b.from === from) : -1;
  };
  /** Програвання (`SONG-150`): від курсора чи такту під зоною; по колу — виділені чи такт, що звучить. */
  const plan: AkimPlan = {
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
          {/* Під час гри кнопок більше — назва поступається їм місцем. */}
          <span className={cn("min-w-0 flex-1 truncate text-base font-bold text-[#1e3a8a]", playing && "invisible")}>{meta.name || "Без назви"}</span>
          {lane && <AkimPlay song={song} me={me} perBar={perBar} plan={plan} selectionKey={selected.map(barNo).join(",")} hidden={hidden} />}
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
                onClick={() => (setLaneId(l.id), setCursor(null), lanePlayer.stop())}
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
                  selected={selected.filter((b) => b.row === row).map((b) => b.from)}
                  onToggle={(from) => toggleBar(row.at.line, from)}
                />
              </Fragment>
            ))}
          </div>
        </div>
      </div>
      {/* Є виділені такти — рядок над клавіатурою (у читанні — внизу): скільки й «зняти». */}
      {selected.length > 0 && (
        <div data-akim-selection="" className="shrink-0 border-t border-stone-300" style={{ background: PAPER, paddingBottom: canEdit ? undefined : "env(safe-area-inset-bottom)" }}>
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
        <TabKeypad
          open={keypad}
          setOpen={setKeypad}
          dur={dur}
          onDur={onDur}
          frets={live ? [0, 1, 2, 3, 4, 5].map((s) => column?.notes.find((n) => n.string === s)?.fret ?? null) : null}
          onFret={onFret}
          rest={!!column?.rest}
          onRest={onRest}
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
  /** Початки виділених тактів рядка. */
  selected: readonly number[];
  /** Довгий тап по такту, що починається з `from`. */
  onToggle: (from: number) => void;
};

/** Такти рядка — стан за станом, без слів: їх показує зона «де ми». `data-tab-bar` — «рядок:початок», по ньому програвач знаходить такт. */
function RowStaves({ index, row, perBar, beat, dur, canEdit, cursor, cursorSpan, cursorString, onPick, selected, onToggle }: StavesProps) {
  const { ticks, start, columns } = row;
  const bars = Array.from({ length: Math.ceil(ticks / perBar) }, (_, b) => ({ from: b * perBar, ticks: Math.min(perBar, ticks - b * perBar) }));
  return bars.map((bar) => {
    const abs = start + bar.from;
    const rest = abs % perBar;
    return (
      <div key={bar.from} className="relative" data-tab-row={index} data-tab-bar={`${row.ln}:${bar.from}`} data-ticks={bar.ticks}>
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
          selected={selected.includes(bar.from)}
          onSelect={() => onToggle(bar.from)}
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

/** Перший такт, що здебільшого видно під зоною «де ми»: його `data-tab-bar`. Такти йдуть згори вниз — двійковий пошук. */
function topBar(): string | null {
  const bottom = document.querySelector("[data-akim-now]")?.getBoundingClientRect().bottom ?? 0;
  const staves = document.querySelectorAll<HTMLElement>("[data-akim-scroller] [data-tab-bar]");
  let [lo, hi] = [0, staves.length];
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    const r = staves[mid].getBoundingClientRect();
    if (r.top + r.height / 2 > bottom) hi = mid;
    else lo = mid + 1;
  }
  return staves[Math.min(lo, staves.length - 1)]?.dataset.tabBar ?? null;
}
