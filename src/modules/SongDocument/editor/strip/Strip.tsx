/**
 * Пісня смугою, як треки в DAW (`SONG-98`, `SONG-97`): сітка, де колонка —
 * рядок пісні, ряд — доріжка. Рядки йдуть один за одним уздовж осі часу,
 * кожна доріжка — один довгий трек через усю пісню. Той самий вигляд на
 * телефоні лежачи й на ПК (з 2026-12-05 знову однією смугою, а не розрізаною
 * по рядках).
 *
 *     | 1    2    | 3    4      (таймлайн під самою панеллю: такти пісні наскрізно)
 *     | Приспів ───────────────▶ (структурна примітка пливе, поки триває)
 *   ◎ | [тихо, клавіші]  [▓▓▓▓]  (динаміка: загальна доріжка задумів)
 *   ОЛ| [арпеджіо        ]       (далі — учасників: примітки їм, ADR-0022)
 *   ♪ | [Am ][F  ]| [C  ][G  ]  (доріжки — іконкою; акорди — блоками своєї тривалості)
 *   … | Ти святий | Господь
 *
 * Ширина колонки — такти рядка, а в часі рядок триває стільки, скільки його
 * такти акордів (`lineLength`, `SONG-131`). Рядок без тактів часу не займає —
 * це мертва зона (`SONG-133`): заштрихована колонка завширшки його тексту.
 * Межа рядків — як межа тактів, а порожній рядок у смузі місця не займає;
 * структурна примітка колонки не має — вона заголовок усього, що за нею, до
 * наступної.
 *
 * Доріжки смуги — лише текстові: слова, акорди й текстові доріжки, далі
 * задуми й доріжки учасників. Клітинкових (таби, кахон, піаніно,
 * прямокутники) тут немає (з 2026-12-18): таби й кахон — у своїх редакторах.
 */
import { cn } from "@/lib/utils";
import { memo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { transposeChordTextForCapo } from "#modules/SingleSong/components/SlateLyricsPlayground/transposition/transposeChords";
import type { SongKeyValue } from "#modules/SingleSong/components/SlateLyricsPlayground/transposition/model";
import { highlightBg, isStrike, STRIKE_INK } from "#modules/SingleSong/components/SlateLyricsPlayground/comments/colors";
import {
  allLanes,
  barSizes,
  byAge,
  chordBlocks,
  DynamicsLayer,
  eighthsPerBar,
  isTimeRange,
  laneNotes,
  LaneKind,
  laneText,
  layout,
  lineKind,
  lineLength,
  lineTicks,
  type Line,
  LineAt,
  NoteView,
  readMeta,
  replaceIn,
  resolvePlans,
  stepsPerBeat,
  textLines,
  planLaneName,
  pulseTicks,
  scaleOf,
  Song,
  undoable,
} from "../../model";
import { LANE_ICON, SECTION_ICON, TIMELINE_ICON } from "../laneIcons";
import { PlanBlock, PlanRow, type BlockProps, type RowProps } from "./PlanLane";
import { ghostView, layerKey, noteBlock, PLAN_ROW_PX, planGeometry, planKey, type LaneBlock, type PlanEdit, type PlanSpan } from "./planGeometry";
import { sameProps } from "./sameProps";
import { useNameOf } from "#modules/SingleSong/components/SlateLyricsPlayground/comments/useBandMembers";
import { chordBlockInk, chordInk, chordRuns } from "../chordInk";

/**
 * Поле зліва — не прокручується, і воно вузьке, щоб пісні лишалось місце:
 * доріжки — іконкою, як у шапці пісні (`LANE_ICON`; назва — підказкою).
 */
export const STRIP_GUTTER = 22;
const SECTION_PX = 24;
const RULER_PX = 16;
const PAPER = "#f8f5eb";
const GUTTER_EDGE = "inset -1px 0 0 rgba(120, 95, 50, 0.22)";
const RULE = "inset 0 -1px 0 0 rgba(120, 95, 50, 0.14)";
/**
 * Розділювач тактів таймлайну (і початок частини) — на самому початку такту:
 * межі задумів збігаються з рисками (Герман 2026-12-06). Власного місця риска
 * не має (2026-12-10): такт — рівно його комірки, тож долі однакові.
 */
const RULER_TICK = "linear-gradient(#a8a29e, #a8a29e) 0 0 / 1px 100% no-repeat";
/**
 * Сітка за доріжками — риски тактів (як на таймлайні), долі й кроки. Це тло
 * колонки рядка: лінії — CSS-градієнт на один такт, що повторюється вбік, тож
 * браузер малює плитку раз і не тримає жодного елемента на лінію.
 */
const GRID_BAR = "#a8a29e";
const GRID_BEAT = "rgba(120, 95, 50, 0.22)";
const GRID_STEP = "rgba(120, 95, 50, 0.08)";
/** Кроки дрібніші — не малювати: зливаються в сіре тло (лишаються долі). */
const GRID_STEP_MIN_PX = 8;

/** Плитка сітки на один такт геометрії таймлайну: риска на початку, далі долі й кроки. */
function gridTile(timeSignature: string, zoom: number | undefined, stepPx: number): string {
  const hits = scaleOf("tab", timeSignature, zoom);
  const beat = (stepsPerBeat(timeSignature) * (hits.grid / 16)) / hits.tick;
  const beatCells = Number.isInteger(beat) && beat < hits.cells ? beat : 0;
  const stops = [`${GRID_BAR} 0 1px`];
  let prev = 1;
  for (let j = 1; j < hits.cells; j++) {
    const ink = beatCells && j % beatCells === 0 ? GRID_BEAT : stepPx >= GRID_STEP_MIN_PX ? GRID_STEP : null;
    if (!ink) continue;
    const x = j * stepPx;
    stops.push(`transparent ${prev}px ${x}px`, `${ink} ${x}px ${x + 1}px`);
    prev = x + 1;
  }
  stops.push(`transparent ${prev}px`);
  return `linear-gradient(to right, ${stops.join(", ")}) 0 0 / ${hits.cells * stepPx}px 100% repeat-x`;
}
const TEXT_INK: Record<string, string> = { words: "#1e3a8a", text: "#7c3aed" };

/** Колонка смуги: `empty` — порожній рядок (місця не займає), `dead` — відрізок без тактів (мертва зона, `SONG-133`). */
type Column = { ln: number; at: LineAt; empty: boolean; dead: boolean; start: number };
type Section = { name: string; from: number; to: number };

/** Колонки смуги й структурні примітки над ними; `start` — початок рядка у вісімках від початку пісні. */
function columnsOf(song: Song, timeSignature: string) {
  const cols: Column[] = [];
  const sections: Section[] = [];
  let open: Section | null = null;
  let start = 0;
  layout(song).forEach((at, ln) => {
    const kind = lineKind(at);
    if (kind === "note") {
      if (open) open.to = cols.length;
      open = { name: at.words.replace(/^\/+\s*/, ""), from: cols.length, to: -1 };
      sections.push(open);
      return;
    }
    const length = kind === "segment" ? lineLength(at.line, timeSignature) : 0;
    cols.push({ ln, at, empty: kind === "empty", dead: kind === "segment" && !length, start });
    start += length;
  });
  if (open) (open as Section).to = cols.length;
  return { cols, sections: sections.filter((s) => s.to > s.from) };
}

type Props = {
  song: Song;
  me: string | null;
  /** Доріжки, які людина бачить, — згори донизу. */
  lanes: string[];
  zoom: number | undefined;
  /** Розмір кроку — ширина комірки сітки на таймлайні й доріжках динаміки (`stepSize`). */
  stepPx: number;
  /** Капо, що діє (акорди транспоновані). */
  capo: number;
  notes: NoteView[];
  /** Режим правки: слова й акорди правляться на місці (`SONG-130`). */
  edit?: boolean;
  /** Доріжки під акордами й словами, які людина бачить, — згори донизу: загальна (`null`) і учасників. */
  dynamics: DynamicsLayer[];
  /** Правка блоків на цих доріжках (`usePlanEdit`); без неї — лише показ. */
  plans?: PlanEdit;
};

export function Strip({ song, me, lanes, dynamics, zoom, stepPx, capo, notes, edit = false, plans }: Props) {
  const { timeSignature, key } = readMeta(song.doc);
  const { cols, sections } = columnsOf(song, timeSignature);
  const defs = allLanes(song.doc);
  const kindOf = (id: string) => (id === "words" || id === "chords" ? id : defs.find((l) => l.id === id)?.kind);
  // Блоки — по доріжках: на загальній задуми, на доріжці учасника — примітки, де він серед адресатів,
  // хоч би чиїми очима дивились (ADR-0022). Блоки доріжки можуть налазити — видно новіший (`SONG-105`).
  // Той, що зараз тягнуть чи переносять, — уже на місці показу до запису.
  const preview = plans?.preview;
  const ghost = plans?.ghost;
  const onLanes = dynamics.some((layer) => layer !== null) ? laneNotes(song) : [];
  const planData = Object.fromEntries(
    dynamics.map((layer) => {
      const blocks: LaneBlock[] = layer === null ? resolvePlans(song) : onLanes.filter((n) => n.note.visibleFor.includes(layer)).map((n) => noteBlock(n, layer));
      const views = blocks.map(
        (v): ShownPlan =>
          preview?.id === v.plan.id ? { ...v, start: preview.start, end: preview.end, moving: preview.moving } : v,
      );
      // Показане місце нового задуму — серед задумів своєї доріжки (`SONG-107`).
      if (ghost && ghost.layer === layer) views.push(ghostView(ghost));
      return [layerKey(layer), views];
    }),
  );
  // Де задум видно: перший і останній рядки з часом у його межах (порожні й примітки — без колонки). Раз на задум.
  const segments = cols.filter((c) => !c.empty).map((c) => c.ln);
  const spans = new Map<LaneBlock, { first: number; last: number }>();
  const shownSpan = (v: LaneBlock) => {
    let span = spans.get(v);
    if (!span) {
      const inside = segments.filter((ln) => ln >= v.start.ln && ln <= v.end.ln);
      spans.set(v, (span = { first: inside[0] ?? -1, last: inside[inside.length - 1] ?? -1 }));
    }
    return span;
  };
  const ctx: Ctx = { song, me, lanes, dynamics, zoom, stepPx, capo, notes, timeSignature, key, defs, kindOf, edit, planData, shownSpan, plans };
  return <StripGrid ctx={ctx} cols={cols} sections={sections} className="pb-6" />;
}

/** Блок, яким його видно зараз: із показом до запису (`moving` — його переносять). */
type ShownPlan = LaneBlock & { moving?: boolean };

type Ctx = {
  me: string | null;
  lanes: string[];
  dynamics: DynamicsLayer[];
  zoom: number | undefined;
  stepPx: number;
  capo: number;
  notes: NoteView[];
  timeSignature: string;
  key: string;
  defs: ReturnType<typeof allLanes>;
  kindOf: (id: string) => string | undefined;
  song: Song;
  edit: boolean;
  planData: Record<string, ShownPlan[]>;
  shownSpan: (v: LaneBlock) => { first: number; last: number };
  plans: PlanEdit | undefined;
};

/** Місце клітинки в сітці смуги: колонка рядка `col` (за полем доріжок) і ряд `row`. */
const place = (col: number, row: number, extra: CSSProperties = {}): CSSProperties => ({ gridColumn: col + 2, gridRow: row, ...extra });
/** Клітинка доріжки: лінія під нею; останній рядок — з відступом після риски, що його закриває. */
const cellStyle = (col: number, row: number, closes: boolean) => place(col, row, { boxShadow: RULE, paddingRight: closes ? 8 : 0 });
/**
 * Текст колонку не розширює: ширина рядка — лише його такти, тож такти завжди
 * однакові, а задуми крізь рядки — суцільні (Герман 2026-12-08). Довше за
 * рядок — обрізане по його краю (`clip`, а не `hidden`: липке всередині пливе далі).
 */
const NO_GROW: CSSProperties = { width: 0, minWidth: "100%", overflow: "clip" };

/** Текстова доріжка рядка (слова, акорди, вигуки): що показати й як. */
type TextLook = { lane: string; kind: string | undefined; raw: string; shown: string; transposed: boolean };
/** Шрифт текстових доріжок смуги — більший, ніж в аркуші: смугу читають здалеку (Герман 2026-12-18). */
const TEXT_PX = 20;
const textStyle = ({ lane, kind, transposed }: TextLook): CSSProperties => ({
  fontSize: TEXT_PX,
  lineHeight: 1.6,
  // Акорди — бліді, а такти, що займають час, — яскраві (`SONG-132`, `ChordText`).
  color: lane === "chords" ? chordInk(false, transposed) : TEXT_INK[kind === "text" ? "text" : lane],
  fontWeight: lane === "chords" ? 700 : 500,
  fontStyle: kind === "text" ? "italic" : undefined,
});
const textKey = (t: TextLook) => `${t.lane}\u0001${t.kind}\u0001${t.transposed ? 1 : 0}\u0001${t.shown}`;
/** Відбиток позначок приміток — усе, що з них видно на доріжці. */
const marksKey = (marks: readonly NoteView[]) => marks.map((n) => `${n.note.id}:${n.note.color}:${n.at?.from}:${n.at?.to}:${isTimeRange(n.note) ? 1 : 0}`).join(",");

/**
 * Клітинки смуги нижче — `memo`: смуга — тисячі клітинок, а правка, протяг чи
 * виділення міняє одну-дві. Кожна отримує все, від чого залежить її вигляд,
 * значеннями (числа, рядки, сталі об'єкти Yjs); масиви, що щоразу нові, — разом
 * із відбитком (`sameProps`).
 */

/**
 * Такти рядка на таймлайні: такти пісні наскрізно. За рядком таймлайну
 * (`data-strip-line`, такти — його діти) автоскрол знаходить, де мить пісні.
 */
const RulerCell = memo(function RulerCell(p: { col: number; ln: number; start: number; length: number; timeSignature: string; zoom: number | undefined; stepPx: number }) {
  const { col, ln, start, length, timeSignature, zoom, stepPx } = p;
  const hits = scaleOf("tab", timeSignature, zoom);
  const per = eighthsPerBar(timeSignature);
  const sizes = barSizes(length, timeSignature, hits);
  return (
    <div className="relative" style={place(col, 1, { position: "sticky", top: 0, zIndex: 1, height: RULER_PX, background: PAPER })}>
      <div data-strip-line={ln} data-bar-ticks={hits.ticks} className="flex h-full items-stretch text-left text-xs text-stone-600">
        {sizes.map((size, b) => {
          const eighth = start + b * per;
          return (
            // Номер такту — посередині по висоті (над ним відступ, як під ним; нижня лінія — 1px).
            // Риска — перед кожним тактом, в одну вертикаль із рискою такту доріжок.
            <span key={b} className="relative flex shrink-0 items-center pb-px leading-none" style={{ width: size * stepPx, paddingLeft: 4, background: RULER_TICK }}>
              {Math.floor(eighth / per) + 1}
              {eighth % per ? `.${+(eighth % per).toFixed(2)}` : ""}
            </span>
          );
        })}
      </div>
    </div>
  );
});

/**
 * Мертва зона (`SONG-133`): рядок без тактів часу не займає — його колонка
 * заштрихована від таймлайну до останньої доріжки, без номерів тактів і
 * кроків, завширшки його тексту. Штрих — тло колонки, як і сітка тактів.
 */
const DEAD_HATCH = "repeating-linear-gradient(-45deg, rgba(120, 95, 50, 0.16) 0 1px, transparent 1px 7px)";
/** Найвужча мертва зона — коли тексту не видно (доріжки слів і акордів сховані). */
const DEAD_MIN_PX = 16;

const DeadCell = memo(function DeadCell({ col, rows }: { col: number; rows: string }) {
  return <div aria-hidden data-strip-dead="" className="pointer-events-none" style={place(col, 0, { gridRow: rows, minWidth: DEAD_MIN_PX, background: `${RULER_TICK}, ${DEAD_HATCH}` })} />;
});

/** Таймлайн мертвої зони — той самий штрих, липкий разом із таймлайном. */
const DeadRuler = memo(function DeadRuler({ col }: { col: number }) {
  return (
    <div
      aria-hidden
      title="Рядок без тактів — часу не займає"
      style={place(col, 1, { position: "sticky", top: 0, zIndex: 1, height: RULER_PX, minWidth: DEAD_MIN_PX, background: `${RULER_TICK}, ${DEAD_HATCH}, ${PAPER}` })}
    />
  );
});

/** Тло доріжки динаміки в рядку (`PlanRow`); `length` — щоб перемалюватись, коли рядок подовшав чи покоротшав. */
const PlanCell = memo(function PlanCell({ col, row, closes, ...rest }: RowProps & { col: number; row: number; closes: boolean; length: number }) {
  return (
    <div style={cellStyle(col, row, closes)}>
      <PlanRow {...rest} />
    </div>
  );
});

/** Задум на доріжці (`PlanBlock`); перемальовується, лише коли змінилось видне в ньому (`planKey`): `view` щоразу новий. */
const PlanBlockCell = memo(function PlanBlockCell(props: BlockProps & { planKey: string }) {
  return <PlanBlock {...props} />;
}, sameProps<BlockProps & { planKey: string }>("view", "span"));

type TextCellProps = {
  col: number;
  row: number;
  closes: boolean;
  own: TextLook;
  others: TextLook[];
  marks: NoteView[];
  looksKey: string;
  marksKey: string;
  song: Song;
  /** Маркер рядка тексту, що стоїть за цим текстом, — у правці його слова чи акорди правляться тут (`SONG-130`); `null` — ні. */
  target: Line | null;
  /** Мертва зона (`SONG-133`): тактів немає, тож колонку розширює сам текст. */
  dead: boolean;
};

/**
 * Правка слів чи акордів рядка на місці (`SONG-130`): `start` відкриває поле з
 * текстом рядка там само, де клітинка (`cell` — її стиль); Enter чи тап поза
 * полем — записати, Esc — скасувати. Без маркера (`target`) правки немає.
 */
function useLineEdit(song: Song, target: Line | null, own: TextLook, cell: CSSProperties) {
  const [value, setValue] = useState<string | null>(null);
  // Esc знімає поле, а браузер при цьому ще може кинути blur — тоді не записувати.
  const cancelled = useRef(false);
  const start = target ? () => ((cancelled.current = false), setValue(own.raw)) : undefined;
  const field =
    value !== null && target ? (
      <div style={{ ...cell, overflow: "visible", zIndex: 3 }}>
        <input
          autoFocus
          value={value}
          aria-label={own.lane === "words" ? "Слова рядка" : "Акорди рядка"}
          onChange={(e) => setValue(e.target.value)}
          onBlur={() => {
            if (!cancelled.current) writeLineText(song, target, value);
            setValue(null);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.currentTarget.blur();
            if (e.key === "Escape") {
              cancelled.current = true;
              e.currentTarget.blur();
            }
          }}
          className="sticky rounded-sm px-1.5 outline outline-2 outline-blue-500"
          style={{ ...textStyle(own), left: STRIP_GUTTER, width: `max(100%, ${value.length + 3}ch)`, background: PAPER }}
        />
      </div>
    ) : null;
  return { start, field };
}

/**
 * Текст доріжки рядка пливе за людиною вздовж свого рядка, як напис структурної
 * примітки (`SONG-98`). Усі текстові доріжки рядка — однакової ширини (невидимі
 * копії сусідніх), тож пливуть разом.
 *
 * У правці тап по словах чи акордах рядка — поле з його текстом на тому ж місці
 * (`SONG-130`).
 */
const TextCell = memo(function TextCell({ col, row, closes, own, others, marks, song, target, dead }: TextCellProps) {
  const cell = { ...cellStyle(col, row, closes), ...(dead ? {} : NO_GROW) };
  const { start, field } = useLineEdit(song, target, own, cell);
  if (field) return field;
  return (
    <div style={cell} onClick={start}>
      <div className={cn("sticky w-max whitespace-pre px-1.5", target && "cursor-text")} style={{ ...textStyle(own), left: STRIP_GUTTER, minHeight: "1.6em" }}>
        <Marked
          text={own.transposed ? own.shown : own.raw}
          marks={own.transposed ? NO_MARKS : marks.filter((n) => !isTimeRange(n.note))}
          chords={own.lane === "chords" ? { transposed: own.transposed } : undefined}
        />
        {others.map((t) => (
          <div key={t.lane} aria-hidden className="pointer-events-none invisible h-0 overflow-hidden" style={textStyle(t)}>
            {t.shown}
          </div>
        ))}
      </div>
    </div>
  );
}, sameProps<TextCellProps>("own", "others", "marks"));

/** Висота ряду блоків акордів — як рядок тексту доріжки. */
const CHORDS_ROW_PX = Math.round(TEXT_PX * 1.6);

type ChordsCellProps = {
  col: number;
  row: number;
  closes: boolean;
  own: TextLook;
  /** Відбиток `own` (`textKey`). */
  lookKey: string;
  marks: NoteView[];
  marksKey: string;
  song: Song;
  target: Line | null;
  line: Line;
  timeSignature: string;
  zoom: number | undefined;
  stepPx: number;
  /** Тональність і капо — назви блоків транспоновані, коли `own.transposed`. */
  songKey: string;
  capo: number;
};
/**
 * Акорди рядка з тактами — блоками в часі (Герман 2026-12-18), як прямокутники:
 * блок — акорд із крапками, що його тягнуть, завширшки його тривалість на
 * таймлайні (`chordBlocks`); тиша — порожнє місце. Акорди поза тактами тут не
 * видно — вони в аркуші; рядок без тактів — текстом (`TextCell`, мертва зона).
 * Назва пливе вздовж свого блоку, як слова вздовж рядка. Позначка примітки на
 * акорді — заливкою блоку. У правці тап — поле з текстом рядка, як у словах
 * (`SONG-130`).
 */
const ChordsCell = memo(function ChordsCell(p: ChordsCellProps) {
  const { col, row, closes, own, marks, song, target, line, timeSignature, zoom, stepPx, songKey, capo } = p;
  const cell = { ...cellStyle(col, row, closes), ...NO_GROW };
  const { start, field } = useLineEdit(song, target, own, cell);
  if (field) return field;
  const { xOf, width } = planGeometry(line, timeSignature, zoom, stepPx);
  const ticks = pulseTicks(timeSignature);
  const ink = chordBlockInk(own.transposed);
  return (
    <div style={cell} onClick={start} className={cn(target && "cursor-text")}>
      <div className="relative" style={{ width, height: CHORDS_ROW_PX }}>
        {chordBlocks(own.raw, timeSignature).map((b) => {
          const left = xOf(b.from * ticks);
          const on = marks.filter((n) => !isTimeRange(n.note) && n.at!.from < b.charTo && n.at!.to > b.charFrom);
          const colors = on.map((n) => n.note.color);
          const fills = colors.filter((c) => !isStrike(c)).map(highlightBg);
          const name = own.transposed ? transposeChordTextForCapo(b.name, songKey as SongKeyValue, capo) : b.name;
          return (
            <span
              key={b.charFrom}
              title={name}
              data-notes={on.map((n) => n.note.id).join(" ") || undefined}
              // `clip`, а не `hidden`: назва всередині пливе далі (липка).
              className="absolute overflow-clip whitespace-nowrap rounded-[3px] font-bold"
              style={{
                left: left + 1,
                width: Math.max(2, xOf(b.to * ticks) - left - 2),
                top: 2,
                bottom: 2,
                fontSize: TEXT_PX,
                lineHeight: `${CHORDS_ROW_PX - 6}px`,
                color: ink.text,
                border: `1px solid ${ink.edge}`,
                backgroundColor: ink.fill,
                backgroundImage: fills.map((c) => `linear-gradient(${c}, ${c})`).join(", ") || undefined,
                ...(colors.some(isStrike) ? { textDecoration: "line-through", textDecorationColor: STRIKE_INK, textDecorationThickness: 2 } : {}),
              }}
            >
              <span className="sticky inline-block px-1" style={{ left: STRIP_GUTTER }}>
                {name}
              </span>
            </span>
          );
        })}
      </div>
    </div>
  );
}, sameProps<ChordsCellProps>("own", "marks"));

/**
 * Записати правку слів чи акордів зі смуги: рядок тексту знаходимо за маркером
 * (поки правили, рядки могли зсунутись), пишемо лише різницю (`replaceIn`).
 * Структурну примітку («/» на початку) тут не почати (`SONG-130`) — це у
 * вертикальному редакторі.
 */
function writeLineText(song: Song, target: Line, text: string) {
  const ln = textLines(song).findIndex((t) => t.line === target);
  if (ln < 0 || text.startsWith("/") || textLines(song)[ln].text === text) return;
  undoable(song, () => replaceIn(song, ln, text));
}

/**
 * Рядок тексту, що стоїть за словами чи акордами рядка пісні: акорди — перший
 * рядок тексту, якщо він рядок акордів; слова — рядок слів пари чи сам рядок
 * слів. Чого в тексті немає (рядок без акордів, давні акорди доріжкою) — `null`.
 */
function textTarget(song: Song, at: LineAt, lane: string): Line | null {
  const first = textLines(song)[at.first];
  if (!first) return null;
  if (lane === "chords") return first.kind === "chords" ? first.line : null;
  if (lane === "words") return at.texts === 2 ? textLines(song)[at.first + 1].line : first.kind === "words" ? first.line : null;
  return null;
}

/**
 * Сітка колонки рядка — під усіма доріжками (`rows`): звичайний елемент сітки
 * без позиціонування, першим у смузі, тож малюється під клітинками й задумами
 * і шару не створює. Завширшки рівно такти рядка (`width`): неповний останній
 * такт не тягне за собою кроків наступного; останній рядок — ще з рискою кінця.
 */
const GridCell = memo(function GridCell({ col, rows, width, closes, tile }: { col: number; rows: string; width: number; closes: boolean; tile: string }) {
  return (
    <div
      aria-hidden
      className="pointer-events-none"
      style={{
        gridColumn: col + 2,
        gridRow: rows,
        justifySelf: "start",
        width: closes ? width + 1 : width,
        background: closes ? `linear-gradient(${GRID_BAR}, ${GRID_BAR}) ${width}px 0 / 1px 100% no-repeat, ${tile}` : tile,
      }}
    />
  );
});

const NO_MARKS: NoteView[] = [];

/** Сітка смуги з колонок `cols` — однієї на всю пісню чи однієї на рядок. */
function StripGrid({ ctx, cols, sections, className }: { ctx: Ctx; cols: Column[]; sections: Section[]; className: string }) {
  const { song, me, lanes, dynamics, zoom, capo, notes, timeSignature, key, defs, kindOf } = ctx;
  const nameOf = useNameOf();

  // Поле доріжок: межа з піснею — його права лінія, тож при прокрутці вбік вона лишається.
  const sticky = (extra: CSSProperties = {}): CSSProperties => ({ position: "sticky", left: 0, zIndex: 3, background: PAPER, boxShadow: GUTTER_EDGE, ...extra });
  const items: ReactNode[] = [];
  /**
   * Межа рядків — як межа тактів (2026-10-31): рядок не закриває себе рискою —
   * нею стає риска на початку наступного. Порожній рядок (межа частин) місця не
   * займає; частини видно з ряду структурних приміток. Закриває лише останній.
   */
  let lastCol = -1;
  cols.forEach((c, col) => !c.empty && (lastCol = col));
  const closes = (col: number) => col === lastCol;
  // Згори вниз: таймлайн під самою панеллю, під ним ряд структурних приміток —
  // лише коли вони є; далі доріжки динаміки й решта доріжок.
  const sectionPx = sections.length ? SECTION_PX : 0;
  /** Висота всього, що тримається згори: таймлайн і примітка. */
  const headPx = RULER_PX + sectionPx;

  // Таймлайн і ряд структурних приміток у полі — як доріжки: іконка й лінія під нею.
  items.push(
    <div key="gruler" style={{ gridColumn: 1, gridRow: 1, height: RULER_PX, ...sticky({ top: 0, zIndex: 5, boxShadow: `${GUTTER_EDGE}, ${RULE}` }) }}>
      <RowMark Icon={TIMELINE_ICON} name="Таймлайн" height={RULER_PX} />
    </div>,
  );
  if (sectionPx)
    items.push(
      <div key="gsections" style={{ gridColumn: 1, gridRow: 2, height: SECTION_PX, ...sticky({ top: RULER_PX, zIndex: 5, boxShadow: `${GUTTER_EDGE}, ${RULE}` }) }}>
        <RowMark Icon={SECTION_ICON} name="Структурні примітки" height={SECTION_PX} />
      </div>,
    );

  // Підкладка під примітки й таймлайн на всю ширину: де примітки немає (до першої,
  // порожній рядок), між таймлайном і панеллю згори не просвічує пісня.
  items.push(
    <div
      key="backdrop"
      style={{ gridColumn: "2 / -1", gridRow: "1 / 3", position: "sticky", top: 0, zIndex: 1, height: headPx, background: PAPER }}
    />,
  );

  // Структурні примітки: напис пливе вздовж своїх колонок, поки вони на екрані.
  sections.forEach((s, i) =>
    items.push(
      <div
        key={`s${i}`}
        // Початок частини — риска в одну вертикаль із рисками тактів, як на таймлайні.
        style={{ gridColumn: `${s.from + 2} / ${s.to + 2}`, gridRow: 2, position: "sticky", top: RULER_PX, zIndex: 2, height: SECTION_PX, background: `${RULER_TICK}, ${PAPER}`, ...NO_GROW }}
      >
        <span className="sticky inline-block whitespace-nowrap pr-1.5 text-sm font-bold text-stone-700" style={{ left: STRIP_GUTTER, paddingLeft: 4, lineHeight: `${SECTION_PX}px` }}>
          {s.name}
        </span>
      </div>,
    ),
  );
  // Лінії під таймлайном і рядом приміток — самих рядів, а не окремих рядків чи
  // приміток: суцільні й там, де нічого немає (порожній рядок, до першої примітки).
  items.push(
    <div
      key="ruler-rule"
      className="pointer-events-none"
      style={{ gridColumn: "2 / -1", gridRow: 1, position: "sticky", top: 0, zIndex: 2, height: RULER_PX, boxShadow: RULE }}
    />,
  );
  if (sectionPx)
    items.push(
      <div
        key="sections-rule"
        className="pointer-events-none"
        style={{ gridColumn: "2 / -1", gridRow: 2, position: "sticky", top: RULER_PX, zIndex: 2, height: SECTION_PX, boxShadow: RULE }}
      />,
    );

  cols.forEach((c, col) => {
    if (c.empty) return;
    // Мертва зона тактів не має: її таймлайн — штрих (`SONG-133`).
    if (c.dead) return void items.push(<DeadRuler key={`r${col}`} col={col} />);
    items.push(
      <RulerCell
        key={`r${col}`}
        col={col}
        ln={c.ln}
        start={c.start}
        length={lineLength(c.at.line, timeSignature)}
        timeSignature={timeSignature}
        zoom={zoom}
        stepPx={ctx.stepPx}
      />,
    );
  });

  // Доріжки задумів — по ряду, в особистому порядку (`SONG-111`, `SONG-129`).
  // Порядок рядів під структурними примітками: акорди, слова (завжди першими, коли видимі),
  // далі доріжки динаміки, далі решта доріжок пісні в особистому порядку (Герман 2026-12-06).
  const head = ["chords", "words"].filter((id) => lanes.includes(id));
  const rest = lanes.filter((id) => !head.includes(id));
  const dynamicsRow = 3 + head.length;
  const rowOf = new Map([...head.map((id, r) => [id, 3 + r] as const), ...rest.map((id, r) => [id, dynamicsRow + dynamics.length + r] as const)]);
  const editing = ctx.plans?.editing ?? null;
  const selected = ctx.plans?.selected ?? null;

  // Сітка — від першої доріжки до останньої, по колонці на рядок; плитка однакова для всіх рядків.
  const endRow = dynamicsRow + dynamics.length + rest.length;
  const grid: ReactNode[] = [];
  if (endRow > 3) {
    const tile = gridTile(timeSignature, zoom, ctx.stepPx);
    cols.forEach((c, col) => {
      if (c.empty) return;
      // Мертва зона — штрих через усі доріжки (`SONG-133`).
      if (c.dead) return void grid.push(<DeadCell key={`grid${col}`} col={col} rows={`3 / ${endRow}`} />);
      const width = planGeometry(c.at.line, timeSignature, zoom, ctx.stepPx).width;
      grid.push(<GridCell key={`grid${col}`} col={col} rows={`3 / ${endRow}`} width={width} closes={closes(col)} tile={tile} />);
    });
  }

  /**
   * Де на сітці задум `v` — колонки від першого до останнього рядка, де його
   * видно, і відступи в них (`PlanSpan`). Колонка рядка — рівно його такти
   * (`NO_GROW`), тож відступ — геометрія рядка.
   */
  const spanOf = (v: LaneBlock): PlanSpan | null => {
    const { first, last } = ctx.shownSpan(v);
    const a = cols.findIndex((c) => c.ln === first);
    const b = cols.findIndex((c) => c.ln === last);
    if (a < 0 || b < 0) return null;
    // Мертву зону задум покриває цілою (`SONG-134`): з її початку й до її кінця.
    const xs = cols[a].dead ? 0 : planGeometry(cols[a].at.line, timeSignature, zoom, ctx.stepPx).xOf(v.start.ln === first ? v.start.tick : 0);
    if (cols[b].dead) return { a, b, xs, xe: null };
    const gl = planGeometry(cols[b].at.line, timeSignature, zoom, ctx.stepPx);
    const xe = gl.xOf(v.end.ln === last ? v.end.tick : gl.length);
    return a === b && xe <= xs ? null : { a, b, xs, xe };
  };

  dynamics.forEach((layer, r) => {
    const row = dynamicsRow + r;
    const label = planLaneName(layer, nameOf);
    const name = layer === null ? "Загальна динаміка" : `Примітки: ${label}`;
    items.push(
      // Підпис — словом, вертикально згори вниз: «Загальна» чи ім'я повністю; не влазить — «…», повністю — підказкою (Герман 2026-12-09).
      <div key={`gd${layerKey(layer)}`} title={name} className="flex justify-center pt-1" style={{ gridColumn: 1, gridRow: row, ...sticky({ boxShadow: `${GUTTER_EDGE}, ${RULE}` }) }}>
        <span
          aria-label={name}
          className={cn("overflow-hidden text-ellipsis whitespace-nowrap font-sans text-[10px] font-semibold leading-none", layer === me ? "text-stone-800" : "text-stone-500")}
          style={{ writingMode: "vertical-rl", maxHeight: PLAN_ROW_PX - 1 }}
        >
          {label}
        </span>
      </div>,
    );
    cols.forEach((c, col) => {
      if (c.empty) return;
      // У мертвій зоні задуму не почати й не скінчити (`SONG-134`) — ряд лише з лінією.
      if (c.dead) return void items.push(<div key={`d${layerKey(layer)}:${col}`} style={cellStyle(col, row, closes(col))} />);
      items.push(
        <PlanCell
          key={`d${layerKey(layer)}:${col}`}
          col={col}
          row={row}
          closes={closes(col)}
          length={lineTicks(c.at.line, timeSignature)}
          layer={layer}
          ln={c.ln}
          line={c.at.line}
          timeSignature={timeSignature}
          zoom={zoom}
          stepPx={ctx.stepPx}
          edit={ctx.plans?.actions}
        />,
      );
    });
    // Задуми — над тлом рядків, по одному елементу крізь рядки. Хто зверху — порядком малювання, без z-index
    // (z-index дав би блоку свій контекст накладання, і поле з ручками опинились би під липкими шапкою й підписами):
    // налізли — новіший (`SONG-105`), а активний — над усіма: виділений, з полем, той, що тягнуть, і найвище — той, що переносять.
    const rank = (v: ShownPlan) => (v.moving ? 2 : v.plan.id === selected || v.plan.id === editing ? 1 : 0);
    [...ctx.planData[layerKey(layer)]]
      .sort((x, y) => rank(x) - rank(y) || byAge(x.plan, y.plan))
      .forEach((v) => {
        const span = spanOf(v);
        if (!span) return;
        const moving = !!v.moving;
        items.push(
          <PlanBlockCell
            key={`dp${v.plan.id}`}
            planKey={planKey(v, span, moving)}
            song={song}
            view={v}
            moving={moving}
            span={span}
            row={row}
            gutter={STRIP_GUTTER}
            edit={ctx.plans?.actions}
            editing={editing === v.plan.id}
            selected={selected === v.plan.id}
          />,
        );
      });
  });

  // Позначки приміток (свої, видимі) — по рядку й доріжці; крізь рядки — у кожному свій шматок.
  const marksOf = new Map<string, NoteView[]>();
  const addMark = (n: NoteView) => {
    const k = `${n.line}\u0001${n.lane}`;
    const list = marksOf.get(k);
    if (list) list.push(n);
    else marksOf.set(k, [n]);
  };
  notes.forEach((n) => {
    if (n.status !== "visible" || !n.at) return;
    if (n.pieces.length > 1) n.pieces.forEach((p) => lanes.includes(p.lane) && addMark({ ...n, line: p.line, lane: p.lane, at: { line: p.line, from: p.from, to: p.to } }));
    else addMark(n);
  });
  // Доріжки рядка — що в кожній показати; раз на колонку, бо кожна клітинка тексту несе й копії сусідніх.
  const looksOf = new Map<number, TextLook[]>();
  const looks = (c: Column) => {
    let out = looksOf.get(c.ln);
    if (!out) {
      out = lanes.map((lane): TextLook => {
        const raw = lane === "words" ? c.at.words : lane === "chords" ? c.at.chords : (laneText(c.at.line, lane)?.toString() ?? "");
        const transposed = lane === "chords" && capo > 0;
        return { lane, kind: kindOf(lane), raw, shown: transposed ? transposeChordTextForCapo(raw, key as SongKeyValue, capo) : raw, transposed };
      });
      looksOf.set(c.ln, out);
    }
    return out;
  };

  // Кожна доріжка — ряд: слова, акорди й текстові доріжки; іконка — в полі.
  lanes.forEach((id) => {
    const row = rowOf.get(id)!;
    const kind = kindOf(id);
    const name = id === "words" ? "Слова" : id === "chords" ? "Акорди" : (defs.find((l) => l.id === id)?.name ?? "");
    const Icon = kind ? LANE_ICON[kind as LaneKind] : null;
    items.push(
      <div key={`g${id}`} title={name} className="flex justify-end pr-1" style={{ gridColumn: 1, gridRow: row, ...sticky({ boxShadow: `${GUTTER_EDGE}, ${RULE}` }) }}>
        {Icon && <Icon aria-label={name} className="mt-2.5 size-3.5 shrink-0 text-stone-400" />}
      </div>,
    );
    cols.forEach((c, col) => {
      if (c.empty) return;
      const marks = marksOf.get(`${c.ln}\u0001${id}`) ?? NO_MARKS;
      if (id === "chords" && !c.dead) {
        const own = looks(c).find((t) => t.lane === id)!;
        items.push(
          <ChordsCell
            key={`${id}:${col}`}
            col={col}
            row={row}
            closes={closes(col)}
            own={own}
            lookKey={textKey(own)}
            marks={marks}
            marksKey={marksKey(marks)}
            song={song}
            target={ctx.edit && !own.transposed ? textTarget(song, c.at, id) : null}
            line={c.at.line}
            timeSignature={timeSignature}
            zoom={zoom}
            stepPx={ctx.stepPx}
            songKey={key}
            capo={capo}
          />,
        );
        return;
      }
      // Акорди з тактами — блоками (`ChordsCell`), тож разом із рештою тексту пливуть лише в мертвій зоні.
      const all = looks(c).filter((t) => t.lane === id || c.dead || t.lane !== "chords");
      const own = all.find((t) => t.lane === id)!;
      items.push(
        <TextCell
          key={`${id}:${col}`}
          col={col}
          row={row}
          closes={closes(col)}
          own={own}
          others={all.filter((t) => t !== own)}
          marks={marks}
          looksKey={`${id}\u0002${all.map(textKey).join("\u0002")}`}
          marksKey={marksKey(marks)}
          song={song}
          target={ctx.edit && !own.transposed ? textTarget(song, c.at, id) : null}
          dead={c.dead}
        />,
      );
    });
  });

  return (
    <div
      data-strip=""
      // `isolate` — смуга сама собі контекст накладання: інакше кожен позиціонований елемент у прокрутці належить
      // зовнішньому контейнеру, і Safari тримає його окремим шаром (замір WebKit: 1085 шарів → 322).
      className={cn("relative isolate grid w-max min-w-full content-start", className)}
      // Ряди примітки й таймлайну — сталої висоти: на них стоять липкі відступи (`top`).
      style={{ gridTemplateColumns: `${STRIP_GUTTER}px repeat(${cols.length}, max-content)`, gridTemplateRows: `${RULER_PX}px ${sectionPx}px`, gridAutoRows: "auto" }}
    >
      {grid}
      {items}
    </div>
  );
}

/**
 * Текст доріжки з позначками приміток — шарами їхніх кольорів, закреслення —
 * рисою. Акорди (`chords`) — ще й такти, що займають час, яскравіше
 * (`SONG-132`).
 */
function Marked({ text, marks, chords }: { text: string; marks: readonly NoteView[]; chords?: { transposed: boolean } }) {
  const runs = chords ? chordRuns(text) : [];
  const cuts = [...new Set([0, text.length, ...marks.flatMap((n) => [n.at!.from, n.at!.to]), ...runs.map((r) => r.from)])]
    .filter((x) => x >= 0 && x <= text.length)
    .sort((a, b) => a - b);
  return (
    <>
      {cuts.slice(0, -1).map((from, i) => {
        const to = cuts[i + 1];
        const on = marks.filter((n) => n.at!.from < to && n.at!.to > from);
        const colors = on.map((n) => n.note.color);
        const fills = colors.filter((c) => !isStrike(c)).map(highlightBg);
        const style: CSSProperties = {};
        if (chords && runs.some((r) => r.timed && r.from <= from && to <= r.to)) style.color = chordInk(true, chords.transposed);
        if (fills.length) style.background = fills.map((c) => `linear-gradient(${c}, ${c})`).join(", ");
        if (colors.some(isStrike)) Object.assign(style, { textDecoration: "line-through", textDecorationColor: STRIKE_INK, textDecorationThickness: 2 });
        return (
          <span key={from} style={style} data-notes={on.map((n) => n.note.id).join(" ") || undefined}>
            {text.slice(from, to)}
          </span>
        );
      })}
    </>
  );
}

/** Іконка ряду смуги, що не доріжка (таймлайн, структурні примітки), у полі доріжок. */
function RowMark({ Icon, name, height }: { Icon: typeof SECTION_ICON; name: string; height: number }) {
  return (
    <span title={name} className="flex shrink-0 items-center justify-end pr-1" style={{ width: STRIP_GUTTER, height }}>
      <Icon aria-label={name} className={cn("text-stone-400", height < SECTION_PX ? "size-3" : "size-3.5")} />
    </span>
  );
}
