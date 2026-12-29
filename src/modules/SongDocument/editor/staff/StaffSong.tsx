/**
 * Редактор доріжки на нотному стані — завжди вертикальний, для телефона: та
 * сама пісня, а правиться в ній одна доріжка, вибрана в «⋯» → «Редактор»
 * (`SONG-124`). Доріжка табів — редактор для Акіма (`SONG-135`–`SONG-150`):
 * шість струн, лади, тривалості й паузи; доріжка кахона — редактор ударних
 * (`SONG-155`–`SONG-159`): сітка кроків 1/32 (рядок — удар набору, `kits.ts`),
 * курсор на цілу чверть, а на клавіатурі — та чверть великими клітинками. Решта в них спільна: такти, курсор, функції,
 * виділення, програвання. Стоїть, як горизонтальний, поверх звичайних барів.
 *
 *   [←] [Назва ⌄]                [⋯] [📖|✏️]  ← шапка екрана, одна на всі вигляди (`SONG-151`)
 *   ┌ Аркуш / Смуга ─────────────[📄|≡]┐ [↻]   ← сама пісня над тактами (`SONG-173`): у читанні —
 *   │ | Am | F |                       │ [▶]     пів екрана, у правці — рядок і картка над ним;
 *   │ Ти святий, Господь               │         ↻ ▶ — у стовпчику плиток екрана (`StaffPlay`)
 *   └──────────────────────────────────┘
 *   1 e ┤──10──8───────── │                  ← такти пісні підряд, такт — стан на
 *   2 e ┤──────────────── │                    всю ширину (`SONG-137`); меж рядків не видно,
 *   3 e ┤──────────────── │                    такт крізь кінець рядка — один стан (`SONG-174`)
 *   ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━       ← межа частин
 *   4 e ┤──────────────── │
 *   [клавіатура]                               ← лише в правці (`StaffKeypad`): лади чи чверть;
 *                                                ↻ ▶ кахона — в її нижньому ряду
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
import { Fragment, useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { useCurrentUsername } from "#modules/SingleSong/components/SlateLyricsPlayground/elements/hooks";
import { useCanEditContent } from "#modules/SingleSong/mode";
import {
  addLane,
  barNumber,
  barRepeats,
  clearColumn,
  clearRange,
  clipFits,
  durOf,
  joinClips,
  layout,
  lengthAt,
  lineKind,
  linesOf,
  readMeta,
  readRange,
  setColumnLength,
  sliceClip,
  Song,
  songBars,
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
  type BarPart,
  type LaneDef,
  type Line,
  type LineAt,
  type StaffColumn,
  type StaffKind,
  type TabEffect,
} from "../../model";
import { AutoscrollPane } from "../../autoscroll/Autoscroll";
import { usePane, usePaneScroller } from "../../views/pane";
import { momentNow, useIsBarNow } from "../../views/moment";
import { leadPane } from "../../views/place";
import { CompanionPane, PaneTiles } from "../../views/SongScreen";
import { loadCajon } from "../../playback/instruments";
import { lanePlayer } from "../../playback/player";
import { cajonPlan } from "../../playback/timeline";
import { click, countIn } from "../playback/flags";
import { chooseSongEditor } from "../useSongFormat";
import { useDocVersion } from "../useLinesDoc";
import { DrumGrid } from "./DrumGrid";
import { BeatGrid } from "./BeatGrid";
import { beatGridPx, kitOf, type Kit } from "./kits";
import { barAtTick, barsPlan, nearBeat, spotOf, topBar } from "./bars";
import { BarFrame } from "./parts";
import { barsWord, GRID_STEP, NOW_BLEED, PAPER, SELECTED_BLEED } from "./shared";
import { StaffKeypad } from "./StaffKeypad";
import { StaffPlay } from "./StaffPlay";
import { TAB_FRETS_PX, TabFrets } from "./TabFrets";
import { TabStaff } from "./TabStaff";
import { useMoment } from "./useMoment";

/** Тривалість, вибрана на клавіатурі спершу, — восьма. */
const DEFAULT_DUR = 48;

/** Рядок пісні з тактами: `start` — початок у пісні (тіки), `section` — частина пісні, `repeats` — повтори його тактів. */
type Row = { at: LineAt; start: number; columns: StaffColumn[]; section: number; repeats: ReturnType<typeof barRepeats> };
/**
 * Такт пісні — один стан, хоч би у скількох рядках був записаний (`SONG-174`).
 * `line` і `from` — рядок і тік, де він починається (адреса такту), `index` —
 * котрий він серед тих, що починаються в рядку (ключ повторів), `columns` — ноти
 * всіх його частин із часом від початку такту, `start` — тік пісні.
 */
type Bar = { row: Row; from: number; index: number; ticks: number; start: number; parts: BarPart[]; columns: StaffColumn[] };
/** Курсор: рядок, тік від його початку, вибрана лінія — струна табів (з 0; `null` — не вибрана; в ударних — завжди `null`). */
type Cursor = { line: Line; pos: number; string: number | null };

/** Скопійовані такти — на весь застосунок, до перезавантаження: вставляються й в іншу пісню (у доріжку того ж виду). */
let copiedBars: BarClip[] | null = null;
const NO_REPEATS = { start: false, end: false };
/** Що редактор каже про вид доріжки: як назвати те, що пишуть, і що грає. */
const WORDS: Record<StaffKind, { what: string; empty: string; first: string; keypad: string }> = {
  tab: { what: "таби", empty: "Табів у пісні ще немає", first: "Торкніться такту й виберіть лад — доріжка табів з'явиться в пісні.", keypad: "Клавіатура табів" },
  cajon: { what: "кахон", empty: "Кахона в пісні ще немає", first: "Торкніться такту й виберіть удар — доріжка кахона з'явиться в пісні.", keypad: "Клавіатура кахона" },
};

export function StaffSong({ song, lane, kind }: { song: Song; lane: LaneDef | null; kind: StaffKind }) {
  const canEdit = useCanEditContent();
  const me = useCurrentUsername() ?? null;
  useDocVersion(song.doc);
  const pane = usePane();
  const paneScroller = usePaneScroller("staff");
  const scroller = useRef<HTMLDivElement>(null);
  const meta = readMeta(song.doc);
  const ts = meta.timeSignature;
  const perBar = staffBarTicks(ts);
  const beat = staffBeatTicks(ts);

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
  /** Червона лінія, від якої грає ▶ (`PLAY-72`), — тік від початку пісні; лише в ударних. */
  const [start, setStart] = useState<number | null>(null);
  const [clip, setClip] = useState(copiedBars);
  /** Виділені такти (`SONG-147`): маркер рядка й початок такту в ньому. */
  const [selection, setSelection] = useState<{ line: Line; from: number }[]>([]);
  const [confirm, setConfirm] = useState<{ text: string; yes: () => void } | null>(null);

  // Такти пісні підряд (`SONG-137`): справжні, з рядків акордів; структурна примітка відкриває частину, рядки без тактів тактів не дають.
  const rows = new Map<number, Row>();
  const bars: Bar[] = [];
  const lines = layout(song);
  const lineTimes = songBars(song, ts);
  let section = 0;
  let from = 0;
  lines.forEach((at, ln) => {
    if (lineKind(at) === "note") section++;
    const { ticks } = lineTimes[ln];
    if (!ticks) return;
    const slot = lane ? at.line.get(lane.id) : undefined;
    rows.set(ln, { at, start: from, section, columns: staffColumns(kind, slot, ts, ticks), repeats: barRepeats(slot) });
    from += ticks;
  });
  rows.forEach((row, ln) => {
    lineTimes[ln].parts
      .filter((p) => p === p.bar.parts[0])
      .forEach(({ at, bar }, index) => {
        const columns = bar.parts.flatMap((p) =>
          rows.get(p.ln)!.columns.filter((c) => c.time >= p.at && c.time < p.at + p.to - p.from).map((c) => ({ ...c, time: p.from + c.time - p.at })),
        );
        bars.push({ row, from: at, index, ticks: bar.ticks, start: row.start + at, parts: bar.parts, columns });
      });
  });
  const lineOf = (p: BarPart) => lines[p.ln].line;
  const barNo = (b: Bar) => barNumber(b.start, ts);
  // Виділені — живі (рядок є й такт у ньому), по порядку пісні.
  const selected = bars.filter((b) => selection.some((p) => p.line === b.row.at.line && p.from === b.from));
  const toggleBar = (line: Line, from: number) =>
    setSelection((sel) => (sel.some((p) => p.line === line && p.from === from) ? sel.filter((p) => !(p.line === line && p.from === from)) : [...sel, { line, from }]));

  // Курсор — на маркері рядка: чужі правки вище не зсувають його. Рядок зник чи вкоротився — курсора немає.
  const spot = cursor && spotOf(bars, lines.findIndex((l) => l.line === cursor.line), cursor.pos);
  const live = spot ? cursor : null;
  const cursorBar = spot?.bar ?? null;
  /** Тік курсора від початку такту: рух, тривалості й сітка — у ньому, хоч би з якого рядка. */
  const time = kit ? Math.floor((spot?.time ?? 0) / beat) * beat : (spot?.time ?? 0);
  const column = cursorBar?.columns.find((c) => c.time === time) ?? null;
  // Ударні: курсор — чверть (`SONG-158`); її удари — за клітинками 1/32, у які припадають (і не на їхньому початку).
  const beatTicks = cursorBar ? Math.min(beat, cursorBar.ticks - time) : beat;
  const hits =
    kit && cursorBar
      ? new Set(cursorBar.columns.filter((c) => c.time >= time && c.time < time + beatTicks).flatMap((c) => c.notes.map((n) => `${n.line}:${Math.floor((c.time - time) / GRID_STEP)}`)))
      : null;

  /** Курсор у такт `b` на його тік `to`; струна — та сама, якщо не сказано іншої. */
  const moveTo = (b: Bar, to: number, string = cursor?.string ?? null) => {
    const p = b.parts.find((x) => to < x.to) ?? b.parts[b.parts.length - 1];
    setCursor({ line: lineOf(p), pos: p.at + to - p.from, string });
    const length = b.columns.find((c) => c.time === to)?.length;
    if (length && !kit) setDur(durOf(length)); // стали на ноту — клавіатура показує її тривалість
  };
  // Поза правкою курсора немає.
  useEffect(() => {
    if (!canEdit) setCursor(null);
  }, [canEdit]);

  const right = () => {
    if (!spot) {
      // Курсора ще немає — у підсвічений такт, а не на початок пісні.
      const now = bars.find((b) => `${b.parts[0].ln}:${b.parts[0].at}` === momentNow()?.bar) ?? bars[0];
      return now && moveTo(now, 0);
    }
    // Ударні — на чверть, таби — на тривалість (`SONG-139`).
    const to = kit ? (time + beat < spot.bar.ticks ? time + beat : null) : stepRight(spot.bar.columns, time, dur, perBar, spot.bar.ticks);
    if (to !== null) return moveTo(spot.bar, to);
    const next = bars[spot.i + 1];
    if (next) moveTo(next, 0);
  };
  const left = () => {
    if (!spot) return;
    const to = kit ? (time > 0 ? time - beat : null) : stepLeft(spot.bar.columns, time, dur, perBar);
    if (to !== null) return moveTo(spot.bar, Math.max(0, to));
    const prev = bars[spot.i - 1];
    if (prev) moveTo(prev, kit ? (Math.ceil(prev.ticks / beat) - 1) * beat : (stepLeft(prev.columns, prev.ticks, dur, perBar) ?? 0));
  };

  /** Правка доріжки одним кроком undo; доріжки цього виду в пісні ще немає — вона з'являється тим самим кроком. */
  const writeAll = (fn: (slotOf: (line: Line) => ReturnType<typeof staffSlotForWrite>) => void) => {
    let id = lane?.id ?? null;
    undoable(song, () => {
      if (!id) id = addLane(song, kind, linesOf(song));
      const laneId = id;
      fn((line) => staffSlotForWrite(kind, line, laneId));
    });
    if (!lane) chooseSongEditor("lane", id, pane?.pane.id);
  };
  /** Правка в рядку курсора, на його місці. */
  const write = (fn: (slot: ReturnType<typeof staffSlotForWrite>, pos: number) => void) => {
    if (live) writeAll((slotOf) => fn(slotOf(live.line), live.pos));
  };
  /** Лад табів на струну `line` у колонку курсора; той самий ще раз — стертий. */
  const onNote = (line: number, value: string) => {
    write((slot, pos) => tapNote(slot, ts, pos, line, value, lengthAt(dur, time, perBar)));
    if (live) setCursor({ ...live, string: line }); // струна ладу — вибрана нота для прийомів
  };
  /** Удар у клітинку чверті курсора (`SONG-158`): той самий ще раз — стертий; тривалості немає. Чверть може лежати у двох рядках. */
  const onHit = (line: number, cell: number) => {
    const t = time + cell * GRID_STEP;
    const p = cursorBar?.parts.find((x) => t < x.to);
    if (p) writeAll((slotOf) => toggleHit(kind, slotOf(lineOf(p)), ts, p.at + t - p.from, line, GRID_STEP));
  };
  const onDel = () => {
    if (kit) return cursorBar && hits?.size && writeAll((slotOf) => clearIn(slotOf, cursorBar, time, time + beatTicks));
    if (column) write((slot, pos) => clearColumn(slot, ts, pos));
  };
  const onRest = () => write((slot, pos) => writeRest(slot, ts, pos, lengthAt(dur, time, perBar)));
  const onDur = (ticks: number) => {
    setDur(ticks);
    if (column) write((slot, pos) => setColumnLength(slot, ts, pos, lengthAt(ticks, time, perBar)));
  };

  // Функції (`SONG-143`–`SONG-148`): такт курсора — `cursorBar`, `at` — котрий він у пісні.
  const at = spot?.i ?? -1;
  /** Попередній такт пісні. */
  const prevBar = at > 0 ? bars[at - 1] : null;
  /** З чим дії «копіювати» й «очистити»: виділені такти, без них — такт курсора. */
  const acted = selected.length ? selected : cursorBar ? [cursorBar] : [];
  const picked = live && live.string !== null ? (column?.notes.find((n) => n.line === live.string) ?? null) : null;
  // Такт може стояти у двох рядках, а доріжка — у кожному своя: читається, пишеться й очищається частинами.
  const readBar = (b: Bar) => joinClips(kind, b.parts.map((p) => readRange(kind, lane ? lineOf(p).get(lane.id) : undefined, ts, p.at, p.at + p.to - p.from)));
  const writeBar = (slotOf: (line: Line) => ReturnType<typeof staffSlotForWrite>, b: Bar, c: BarClip) =>
    b.parts.forEach((p) => writeRange(slotOf(lineOf(p)), ts, p.at, p.to - p.from, sliceClip(c, p.from, p.to)));
  /** Стерти тіки `[from, to)` такту. */
  const clearIn = (slotOf: (line: Line) => ReturnType<typeof staffSlotForWrite>, b: Bar, from: number, to: number) =>
    b.parts
      .filter((p) => p.from < to && p.to > from)
      .forEach((p) => clearRange(kind, slotOf(lineOf(p)), ts, p.at + Math.max(from, p.from) - p.from, p.at + Math.min(to, p.to) - p.from));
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
    const run = () => writeAll((slotOf) => targets.forEach((b, k) => writeBar(slotOf, b, clips[k])));
    const busy = targets.filter((b) => b.columns.length);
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
    repeats: cursorBar?.row.repeats.get(cursorBar.index) ?? NO_REPEATS,
    confirm: confirm && { text: confirm.text, onYes: confirm.yes, onNo: () => setConfirm(null) },
    onCopy: () => {
      if (!acted.length) return;
      copiedBars = acted.map(readBar);
      setClip(copiedBars);
    },
    onPaste: () => pastable && pasteBars(pastable),
    onClear: () => lane && acted.length > 0 && writeAll((slotOf) => acted.forEach((b) => clearIn(slotOf, b, 0, b.ticks))),
    onRepeatPrev: () => prevBar && lane && pasteBars([readBar(prevBar)]),
    onEffect: (effect: TabEffect) => {
      const string = live?.string;
      if (string != null) write((slot, pos) => toggleTabEffect(slot, ts, pos, string, effect));
    },
    // Повтор — у рядку, де такт починається.
    onRepeat: (side: "start" | "end") => cursorBar && writeAll((slotOf) => toggleRepeat(slotOf(cursorBar.row.at.line), cursorBar.index, side)),
  };

  const startAt = kit && start !== null ? barAtTick(bars, start) : null;
  /** Лінію — на найближчу долю; вона вже там — прибрати. */
  const mark = (i: number, time: number) => {
    const to = nearBeat(bars, i, time, beat);
    setStart(to === start ? null : to);
  };
  // Ударні грають від лінії, а без неї — такт курсора з початку, як у вокалі; таби — від самого курсора.
  const plan = barsPlan(bars, { at: startAt?.i ?? at, time: startAt?.time ?? (kit ? 0 : time), selected, first: () => topBar(scroller.current) });
  const hidden = () => songLanes(song.doc).filter((l) => l.id !== laneRef.current).map((l) => l.id);

  // Семпли кахона й роялю — наперед: перший ▶ на них не чекає. Не вийшло — спробує сам ▶.
  useEffect(() => void (kit && loadCajon().catch(() => {})), [kit]);

  useMoment(song, scroller, live && { ln: lines.findIndex((l) => l.line === live.line), tick: live.pos }, canEdit);

  // Клавіші на ПК: стрілки й стирання (undo/redo — `useSongSession`); виглядів кілька — лише тому, якого торкались останнім.
  useEffect(() => {
    if (!canEdit) return;
    const onKey = (e: KeyboardEvent) => {
      if (pane && pane.count > 1 && leadPane() !== pane.pane.id) return;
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

  // Курсор пішов за край видимого — гортаємо до нього.
  useEffect(() => {
    scroller.current?.querySelector("[data-staff-cursor]")?.scrollIntoView({ block: "nearest" });
  }, [live?.line, live?.pos]);

  const play = lane && (
    <StaffPlay
      song={song}
      me={me}
      plan={plan}
      what={words.what}
      selectionKey={selected.map(barNo).join(",")}
      hidden={hidden}
      scroller={scroller}
      // Функції програвача вокалу (`PLAY-74`): акорди тихо під ударами, відлік і метроном за бажанням.
      {...(kit && { sound: (ln: number) => cajonPlan(song, lane.id, ln), samples: loadCajon, countIn, click, aside: canEdit })}
    />
  );

  const hint = !bars.length
    ? `У пісні немає тактів, а ${words.what} пишуться в такти рядка акордів. Розмітьте такти «|» в акордах в Аркуші.`
    : canEdit && !lane
      ? words.first
      : !canEdit && !lane
        ? `${words.empty}. Писати — у режимі правки.`
        : null;

  return (
    <div className="flex min-h-0 flex-1 flex-col" style={{ background: PAPER }}>
      {/* Над тактами — сама пісня: Аркуш чи Смуга, пів екрана в читанні, рядок у правці (`SONG-173`).
          Лише коли вигляд один: поряд з іншими слова й акорди показують вони. */}
      {(!pane || pane.count === 1) && !pane?.companion && <CompanionPane song={song} size={canEdit ? "row" : "half"} />}
      {/* ↻ ▶ — у стовпчику плиток екрана (`SONG-150`, `SONG-171`), порталом; у правці кахона — на клавіатурі. */}
      {play && !(kit && canEdit) && <PaneTiles>{play}</PaneTiles>}
      <AutoscrollPane song={song} where="staff" scroller={scroller} />
      <div
        ref={(el) => {
          scroller.current = el;
          paneScroller(el);
        }}
        data-staff-scroller=""
        data-pane-box=""
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain"
      >
        <div className="mx-auto w-full max-w-xl pb-8">
          {hint && <p className="my-2 mr-14 ml-3 rounded-lg bg-black/5 px-3 py-2 text-sm text-stone-600">{hint}</p>}
          <div className="pl-1 pr-2 pt-1">
            {bars.map((b, i) => (
              <Fragment key={`${b.row.at.first}:${b.row.at.at}:${b.from}`}>
                {/* Межа частин — товста риска; між двома виділеними — теж виділена. Меж рядків не показуємо (Вова 2026-12-25). */}
                {i > 0 && bars[i - 1].row.section !== b.row.section && (
                  <div aria-hidden className="relative" data-staff-part-rule="">
                    {/* Відступи — всередині обгортки (не `my-*`): виділення заливає й їх. */}
                    <div className="py-2">
                      <div className="mx-1 h-[3px] rounded-full bg-stone-600" />
                    </div>
                    {selected.includes(b) && selected.includes(bars[i - 1]) && <div className="pointer-events-none absolute inset-0 mix-blend-multiply" style={SELECTED_BLEED} />}
                  </div>
                )}
                <Stave
                  bar={b}
                  label={barNo(b)}
                  kit={kit}
                  perBar={perBar}
                  beat={beat}
                  dur={dur}
                  cursor={b === cursorBar ? { time, span: kit ? beatTicks : Math.min(column?.length ?? dur, b.ticks - time), line: live?.string ?? null } : null}
                  onPick={canEdit ? (to, string) => moveTo(b, to, string) : undefined}
                  start={startAt?.i === i ? startAt.time : null}
                  onStart={(time) => mark(i, time)}
                  selected={selected.includes(b)}
                  selecting={selected.length > 0}
                  onSelect={() => toggleBar(b.row.at.line, b.from)}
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
              <BeatGrid kit={kit} cells={beat / GRID_STEP} count={Math.ceil(beatTicks / GRID_STEP)} hits={hits} onHit={onHit} />
            ) : (
              <TabFrets frets={live ? [0, 1, 2, 3, 4, 5].map((s) => column?.notes.find((n) => n.line === s)?.value ?? null) : null} onFret={onNote} />
            )
          }
          inputPx={kit ? beatGridPx(kit) : TAB_FRETS_PX}
          open={keypad}
          setOpen={setKeypad}
          durations={kit ? undefined : { dur, onDur, onRest }}
          picked={!!live}
          filled={kit ? !!hits?.size : !!column}
          onDel={onDel}
          onLeft={left}
          onRight={right}
          onUndo={() => undo(song)}
          tools={tools}
          play={kit && play}
        />
      )}
    </div>
  );
}

type StaveProps = {
  bar: Bar;
  /** Номер такту в пісні. */
  label: string;
  /** Набір ударних — такт сіткою ударних; `null` — таби. */
  kit: Kit | null;
  perBar: number;
  beat: number;
  dur: number;
  /** Курсор у цьому такті — тік від його початку, скільки тягнеться й вибрана струна. */
  cursor: { time: number; span: number; line: number | null } | null;
  /** Тап по такту: курсор сюди; `string` — струна табів під пальцем (ударні — `null`). Немає — читання. */
  onPick: ((time: number, string: number | null) => void) | undefined;
  /** Лінія старту в цьому такті й дотик, що її ставить, — лише в ударних. */
  start: number | null;
  onStart: (time: number) => void;
  selected: boolean;
  /** Є виділені такти — звичайний тап теж виділяє й знімає. */
  selecting: boolean;
  /** Довгий тап по такту (а поки `selecting` — і звичайний). */
  onSelect: () => void;
};

/** Такт — стан на всю ширину, без слів: їх показує вигляд пісні згори (`SONG-173`). */
function Stave({ bar, label, kit, perBar, beat, dur, cursor, onPick, start, onStart, selected, selecting, onSelect }: StaveProps) {
  const { row, ticks, columns, parts, index } = bar;
  const now = useIsBarNow(`${parts[0].ln}:${parts[0].at}`);
  const props = { label, ticks, perBar, beat, columns, repeats: row.repeats.get(index), selected, selecting, onSelect };
  return (
    <BarFrame parts={parts} ticks={ticks}>
      {kit ? (
        <DrumGrid {...props} kit={kit} cursor={cursor} onPick={onPick && ((time) => onPick(time, null))} start={start} onStart={onStart} />
      ) : (
        <TabStaff {...props} dur={dur} cursor={cursor} onPick={onPick} />
      )}
      {/* Той такт, чий акорд підсвічено в Аркуші (`SONG-205`). */}
      {now && <div aria-hidden data-staff-now="" className="pointer-events-none absolute inset-0 mix-blend-multiply" style={NOW_BLEED} />}
    </BarFrame>
  );
}
