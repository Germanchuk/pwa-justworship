/**
 * Редактор вокалу (`SONG-179`–`SONG-195`, прототип JUS-63): партія одного
 * голосу. Крок — склад слів, його час — з Аркуша; людина ділить слова на
 * склади, дає складу ноту й, де треба, зсуває чи розтягує його — в усіх голосах,
 * а Аркуш розсувається слідом (ADR-0028).
 *
 *   [←] [Вокал · Оля ⌄]            [⋯] [📖|✏️]
 *   │ Приспів                                     ← усі такти пісні в ряд, гортаються
 *   │1            │2            │3                   вбік; зліва — піаніно (`VocalRoll`)
 *   │Am    F      │C            │
 *   │▐Ти▌ ▐свя▌▐тий▔▔▔▌         │
 *   [клавіатура: слово, крок, піаніно]            ← лише в правці (`VocalKeypad`)
 *   [⌄  ●                    ↻ ⏱ ♩ ▶]             ← рядок програвача (`PlayRow`), у читанні теж; ● — у правці
 *
 * Склад, якому ноти ще не вибрали, стоїть у рядку ритму під висотами й
 * відстукує: ритм можна поставити ще до мелодії (`SONG-201`).
 *
 * Повторювану партію копіюють: дотик до назви частини чи довгий тап по складу
 * виділяє, рядок над клавіатурою копіює й вставляє (`SONG-215`, `useVocalZone`).
 *
 * У читанні — як у табів: зверху сама пісня. ▶ грає
 * партію голосно, акорди під нею тихо (`vocalPlan`), від червоної лінії
 * (`PLAY-72`), а без неї — з початку такту курсора; ⏱ — чи відлічувати перед тим
 * такт, метроном — чи клацати, поки грає. ● — запис ритму: наступний
 * склад стає під голку з кожним тапом чи Enter (`SONG-203`, `useTake`).
 *
 * Голосів у пісні кілька: решту видно під складами блідо (`SONG-214`) й чути
 * тихіше (`PLAY-76`). 🪄 будує голос цієї доріжки з мелодії іншої (`VoiceBuilder`).
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { WandSparkles } from "lucide-react";
import { cn } from "@/lib/utils";
import { useCurrentUsername } from "#modules/SingleSong/components/SlateLyricsPlayground/elements/hooks";
import { useCanEditContent } from "#modules/SingleSong/mode";
import {
  chordAt,
  hasSungTime,
  layout,
  lineStarts,
  nextGrid,
  readMeta,
  readTempo,
  removeVocalExtra,
  resetSungTime,
  setVocalNote,
  setVocalSilent,
  songLanes,
  splitVocalStep,
  staffBeatTicks,
  syllableOf,
  tappedVocal,
  toggleBorder,
  tonicNote,
  undo,
  undoable,
  untimedLines,
  vocalEdit,
  vocalLines,
  vocalStepsOf,
  wordOfSyllable,
  type LaneDef,
  type Song,
  type VocalChange,
  type VocalStep,
  type VocalSteps,
} from "../../model";
import { AutoscrollPane } from "../../autoscroll/Autoscroll";
import { focusStart } from "../../autoscroll/axes";
import { timedLines } from "../../autoscroll/run";
import { chordPitches, soundName } from "../../playback/chordPitches";
import { loadVocal, soundChord, soundKnock, soundNote } from "../../playback/instruments";
import { lanePlayer } from "../../playback/player";
import { takePlan, vocalPlan } from "../../playback/timeline";
import { usePane, usePaneScroller } from "../../views/pane";
import { leadPane } from "../../views/place";
import { melodiesFor } from "../../harmony/buildVoice";
import { CompanionPane } from "../../views/SongScreen";
import { click, countIn } from "../playback/flags";
import { barAtTick, barsPlan, nearBeat, spotOf } from "../staff/bars";
import { PlayRow } from "../staff/Keypad";
import { PAPER, useLongPress } from "../staff/shared";
import { StaffPlay } from "../staff/StaffPlay";
import { historyKey } from "../useUndoKeys";
import { tapTick, vocalBars } from "./bars";
import { pitchWindow, usesFlats } from "./pitch";
import { KEYS_PX, rowsIn } from "./roll";
import { useNoteDrag } from "./useNoteDrag";
import { useTake } from "./useTake";
import { useVocalZone } from "./useVocalZone";
import { VocalKeypad } from "./VocalKeypad";
import { VocalRoll } from "./VocalRoll";
import { VocalWord } from "./VocalWord";
import { VoiceBuilder } from "./VoiceBuilder";
import { ZoneBar } from "./ZoneBar";

const NOTHING_HIDDEN = () => [];

export function VocalSong({ song, lane }: { song: Song; lane: LaneDef | null }) {
  const canEdit = useCanEditContent();
  const me = useCurrentUsername() ?? null;
  const pane = usePane();
  const paneScroller = usePaneScroller("roll");
  const scroller = useRef<HTMLDivElement>(null);
  const { timeSignature: ts, key } = readMeta(song.doc);
  const steps = lane && vocalStepsOf(song.doc, lane.id);
  const sung = steps ? vocalLines(steps) : [];
  /** Крок за ключем — як він у пісні зараз: поки його тягнули, рядок могли змінити інші. */
  const stepOf = (key: string) => (steps ? vocalLines(steps) : []).flat().find((s) => s.key === key);

  /** Вибраний склад — ключем кроку: чужі правки його не зсувають. */
  const [cursor, setCursor] = useState<string | null>(null);
  /** Крок часу, тіки: ним рухають склад, його ж показує сітка. */
  const [grid, setGrid] = useState(48);
  const [keypad, setKeypad] = useState(true);
  /** Відкрито «Побудувати голос». */
  const [building, setBuilding] = useState(false);
  /**
   * Червона лінія, від якої грає ▶ (`PLAY-72`), — тік від початку пісні, а не
   * рядка: правка складів переносить акорди між рядками, але часу пісні не міняє.
   */
  const [start, setStart] = useState<number | null>(null);
  /** Скільки рядків вміщає вигляд: вищий показує більше висот. */
  const [fit, setFit] = useState(0);
  useLayoutEffect(() => {
    const box = scroller.current!;
    const measure = () => setFit(rowsIn(box.clientHeight));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    return () => observer.disconnect();
  }, []);
  const tonic = tonicNote(key);
  const others = lane ? songLanes(song.doc).flatMap((l) => (l.kind === "vocal" && l.id !== lane.id ? [vocalLines(vocalStepsOf(song.doc, l.id)!)] : [])) : [];
  const range = pitchWindow([...sung.flat(), ...others.flat(2)].flatMap((s) => s.midi ?? []), tonic, fit);
  const canBuild = canEdit && !!lane && melodiesFor(song, lane.id).length > 0;

  // Голос і рояль — наперед: ні ▶, ні перший дотик на них не чекають. Не вийшло — спробує сам дотик.
  useEffect(() => void loadVocal().catch(() => {}), []);

  /** Дати почути ноту; під час програвання її й так чути. */
  const sound = (midi: number) => {
    if (lanePlayer.getState() === "idle") soundNote(midi).catch((error) => console.warn("vocal note", error));
  };
  const knock = () => {
    if (lanePlayer.getState() === "idle") soundKnock().catch((error) => console.warn("vocal knock", error));
  };
  const strum = useCallback((name: string) => {
    if (lanePlayer.getState() === "idle") soundChord(soundName(name)).catch((error) => console.warn("vocal chord", error));
  }, []);
  /** Змінити час чи ноту кроку одним кроком undo. */
  const change = (at: VocalStep, to: VocalChange) => steps && undoable(song, () => vocalEdit(steps, at, to)?.write());
  const selection = useVocalZone(song, steps, sung);
  const zone = canEdit ? selection.zone : null;
  /** Вибрати склад — виділення знято. */
  const choose = (key: string) => {
    selection.clear();
    setCursor(key);
  };
  const { drag, onPointerDown } = useNoteDrag({
    song,
    stepOf,
    grid,
    range,
    onNote: sound,
    onDrop: ({ key, ...to }) => {
      const at = stepOf(key);
      if (!at) return;
      change(at, to);
      choose(key);
    },
  });
  const take = useTake(song);
  const { taps } = take;
  // Крок тягнуть мишею — вибрано його, а рядок видно таким, яким він стане. Так само й рядки, у яких пишуть ритм.
  const held = drag && stepOf(drag.key);
  const draft = steps && held && vocalEdit(steps, held, drag)?.line;
  const lines = steps && taps?.length ? tappedVocal(steps, taps) : draft ? sung.map((line, ln) => (ln === held.ln ? draft : line)) : sung;
  // Тапами ставлять склади, а розспіви їдуть з ними.
  const flat = lines.flat().filter((s) => !taps || !s.extra);
  const at = canEdit ? flat.findIndex((s) => s.key === (drag?.key ?? cursor)) : -1;
  const step: VocalStep | undefined = flat[at];
  /** Нота, біля якої шукати наступну: своя, а немає — остання перед складом, бо мелодія йде поруч. */
  const near = step?.midi ?? flat.slice(0, Math.max(at, 0)).reverse().find((s) => s.midi !== null)?.midi ?? tonic;

  const bars = vocalBars(song, lines, ts, step?.key ?? null, others, zone);
  // У читанні порожній рядок ритму лише забирав би місце; у правці він стоїть завжди — туди забирають ноту.
  const rhythm = canEdit || flat.some((s) => s.midi === null);
  const flats = usesFlats(layout(song).map((l) => l.chords));
  const startAt = start === null ? null : barAtTick(bars, start);
  const beat = staffBeatTicks(ts);
  const barsNow = useRef(bars);
  barsNow.current = bars;
  /** Лінію — на найближчу долю; вона вже там — прибрати. */
  const mark = useCallback(
    (i: number, time: number) => {
      const at = nearBeat(barsNow.current, i, time, beat);
      setStart((was) => (was === at ? null : at));
    },
    [beat],
  );
  // Затакт стоїть у такті попереднього рядка (`SONG-200`) — тож такт шукаємо за часом пісні.
  const barAt = step ? (barAtTick(bars, lineStarts(song)[step.ln] + step.from)?.i ?? -1) : -1;

  // ── Правки ───────────────────────────────────────────────────────────────
  /** Виділити до складу `key` — від початку виділення, а без нього — від вибраного складу; `anew` — лише його. */
  const extend = (key: string, anew = false) => {
    if (anew) selection.begin(key);
    else selection.extend(key, step?.key ?? null);
    setCursor(null);
  };
  // Такти перемальовуються лише змінені — дотик до них завжди веде до свіжого.
  const onTouch = useRef<(key: string, extend: boolean) => void>(() => {});
  onTouch.current = (key, more) => (zone || more ? extend(key) : choose(key));
  const pick = useCallback((key: string, more: boolean) => onTouch.current(key, more), []);
  const press = useLongPress(canEdit && !taps ? (target) => extend(target.closest<HTMLElement>("[data-syllable]")!.dataset.syllable!, true) : undefined);
  const paste = () => {
    const first = selection.paste(zone?.first ?? step!.key);
    if (first) setCursor(first);
  };
  const canPaste = selection.copied > 0 && !!(zone || step);
  const go = (dir: 1 | -1) => {
    if (taps?.length) return; // пишуть склади поспіль: вибрати інший можна лише перед першим тапом
    const next = step ? flat[at + dir] : zone ? flat.find((s) => s.key === zone.first) : flat[0];
    if (next) choose(next.key);
  };
  /** Правка вибраного складу одним кроком undo. */
  const edit = (fn: (steps: VocalSteps, step: VocalStep) => void) => {
    if (steps && step) undoable(song, () => fn(steps, step));
  };
  const note = (midi: number) => {
    sound(midi);
    edit((s, at) => setVocalNote(s, at, midi));
  };
  const erase = () => {
    if (taps) return untap();
    if (!step) return;
    if (step.extra) {
      go(-1);
      edit((s, at) => removeVocalExtra(s, at.key));
    } else if (step.midi !== null) edit((s, at) => setVocalNote(s, at, null));
    else edit((s, at) => setVocalSilent(s, at, !at.silent));
  };
  const eraseLabel = taps ? "Забрати останній тап" : step?.extra ? "Прибрати розспів" : step?.midi != null ? "Стерти ноту" : step?.silent ? "Склад знову звучить" : "Склад мовчить";
  const split = () =>
    edit((s, at) => {
      const added = splitVocalStep(s, at);
      if (added) setCursor(added);
    });
  /** Межа складів у слові вибраного складу; об'єднали його з попереднім — вибрано спільний. */
  const toggle = (letter: number) => {
    if (!steps || !step) return;
    let merged = "";
    undoable(song, () => (merged = toggleBorder(song, step.ln, letter)));
    if (!vocalLines(steps)[step.ln].some((s) => s.key === step.key)) setCursor(merged);
  };
  const move = (dir: 1 | -1) => step && change(step, { from: nextGrid(song, step.ln, step.from, grid, dir) });
  const stretch = (dir: 1 | -1) => step && change(step, { to: nextGrid(song, step.ln, step.to, grid, dir) });

  // ── Запис ритму (`SONG-203`) ─────────────────────────────────────────────
  /** Тапнули о `stamp` (час події): наступний склад — під голку, як вона стояла тоді, хоч би скільки екран був зайнятий. */
  const tap = (stamp: number) => {
    const ago = (performance.now() - stamp) / 1000;
    const needle = lanePlayer.tapped(ago > 0 && ago < 1 ? ago : 0); // буває, що подія йде за іншим годинником
    const spot = needle && spotOf(bars, needle.line, needle.tick);
    if (!taps || !step || !spot) return;
    take.setTaps([...taps, { key: syllableOf(step.key), at: tapTick(bars, spot, grid, taps[taps.length - 1]?.at ?? -1) }]);
    setCursor(flat[at + 1]?.key ?? null);
  };
  /** Забрати останній тап: той склад — знову наступний. */
  const untap = () => {
    if (!taps?.length) return;
    take.setTaps(taps.slice(0, -1));
    setCursor(taps[taps.length - 1].key);
  };

  /** Клавіші виділення: ⌘C, ⌘V — за місцем клавіші, бо розкладка буває й українська; Esc — зняти. */
  const zoneKey = (e: KeyboardEvent): (() => void) | null => {
    if (e.key === "Escape") return zone ? selection.clear : null;
    if (e.altKey || e.shiftKey || !(e.metaKey || e.ctrlKey)) return null;
    if (e.code === "KeyC") return zone ? selection.copy : null;
    return e.code === "KeyV" && canPaste ? paste : null;
  };

  // Клавіші на ПК: ← → склад, ↑ ↓ півтон, Shift+← → час, а в запису Enter — тап; виглядів кілька — лише тому, якого торкались останнім.
  useEffect(() => {
    if (!canEdit) return;
    const onKey = (e: KeyboardEvent) => {
      if (pane && pane.count > 1 && leadPane() !== pane.pane.id) return;
      const t = e.target as HTMLElement | null;
      if (t?.closest("input, textarea, [contenteditable=true]")) return;
      if (taps) {
        if (e.key === "Enter") {
          if (!e.repeat) tap(e.timeStamp);
        } else if (e.key === "Backspace" || e.key === "Delete" || historyKey(e) === "undo") untap();
        else if (e.key === "ArrowRight" || e.key === "ArrowLeft") go(e.key === "ArrowRight" ? 1 : -1);
        else return;
        return e.preventDefault();
      }
      const act = zoneKey(e);
      if (act) {
        act();
        return e.preventDefault();
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const dir = e.key === "ArrowRight" || e.key === "ArrowUp" ? 1 : -1;
      if (e.key === "ArrowRight" || e.key === "ArrowLeft") (e.shiftKey ? move : go)(dir);
      else if (e.key === "ArrowUp" || e.key === "ArrowDown") note(step?.midi == null ? near : step.midi + dir);
      else if (e.key === "Backspace" || e.key === "Delete") {
        if (!e.repeat) erase(); // затиснута перемикала б «мовчить / звучить» туди й назад
      } else return;
      e.preventDefault();
    };
    // Під час запису — першими: ⌘Z забирає тап, а не правку пісні (`useUndoKeys`).
    window.addEventListener("keydown", onKey, !!taps);
    return () => window.removeEventListener("keydown", onKey, !!taps);
  });

  // Склад пішов за край видимого — гортаємо до нього; під час запису рол веде голка.
  useEffect(() => {
    if (!taps) scroller.current?.querySelector("[data-staff-cursor]")?.scrollIntoView({ block: "nearest", inline: "nearest" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cursor]);

  /** Такт під міткою: без курсора ▶ грає звідти, звідки рушив би й автоскрол. */
  const underMark = () => {
    const at = focusStart("roll", scroller.current, timedLines(song));
    return at && `${at.line}:${at.tick}`;
  };

  const plan = barsPlan(bars, { at: startAt?.i ?? barAt, time: startAt?.time ?? 0, selected: [], first: underMark });
  /** ● — писати звідти, звідки грав би ▶. Перший — склад за червоною лінією, без неї — вибраний, а немає й його — перший, що там звучить. */
  const record = () => {
    if (taps) return take.stop();
    const spans = plan.toEnd();
    if (!lane || !spans.length) return;
    const starts = lineStarts(song);
    const from = starts[spans[0].line] + spans[0].from;
    const first = start === null && step ? step : flat.find((s) => !s.extra && starts[s.ln] + s.from >= from);
    if (!first) return;
    choose(syllableOf(first.key));
    take.start({
      song,
      from: spans[0],
      hidden: NOTHING_HIDDEN,
      percent: () => (me ? readTempo(song.doc, me) : 100),
      sequence: { spans, cycle: false },
      plan: (ln) => takePlan(song, lane.id, ln),
      samples: loadVocal,
      countIn: countIn.read(),
      click: click.read,
    });
  };

  const play = lane && (
    <StaffPlay
      song={song}
      me={me}
      plan={plan}
      sound={(ln) => vocalPlan(song, lane.id, ln)}
      samples={loadVocal}
      what="вокал"
      selectionKey=""
      scroller={scroller}
      roll
      recording={!!taps}
    />
  );
  const untimed = untimedLines(song, ts);
  const chord = step && chordAt(song, ts, step);

  const hint = !lane
    ? "Доріжки вокалу в пісні немає. Додати — «⋯» → «Редактор» → «Нова доріжка»."
    : !bars.length
      ? "У пісні немає тактів, а вокал пишеться на них. Розмітьте такти «|» в акордах в Аркуші."
      : !flat.length
        ? "Над словами немає тактів, тож ставити ноти нема на що. Розмітьте такти «|» в акордах над словами в Аркуші."
        : canEdit && !flat.some((s) => s.midi !== null)
          ? "Торкніться складу, щоб посунути його чи дати ноту. Поки ноти немає, він стоїть у нижньому рядку й відстукує ритм."
          : null;
  /** Голос ще порожній, а мелодія вже є — пропонуємо побудувати просто з підказки. */
  const offer = canBuild && flat.length > 0 && !flat.some((s) => s.midi !== null);

  return (
    <div className="flex min-h-0 flex-1 flex-col" style={{ background: PAPER }}>
      {/* У читанні — як над табами: сама пісня. У правці слова й акорди вже в тактах, а місця треба більше. */}
      {!canEdit && (!pane || pane.count === 1) && !pane?.companion && <CompanionPane song={song} size="half" />}
      <AutoscrollPane song={song} where="roll" scroller={scroller} />
      {/* Телефон лежачи: разом з клавіатурою підказка не лишила б місця тактам. */}
      {hint && <p className={cn("mx-2 my-2 shrink-0 rounded-lg bg-black/5 px-3 py-2 text-sm text-stone-600", bars.length > 0 && canEdit && keypad && "[@media(max-height:480px)]:hidden")}>{hint}</p>}
      {offer && (
        <button type="button" onClick={() => setBuilding(true)} className="mx-2 mb-2 flex h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-primary text-[15px] font-bold text-primary-foreground">
          <WandSparkles className="size-5" />
          Побудувати голос з мелодії
        </button>
      )}
      {building && lane && <VoiceBuilder song={song} lane={lane} flats={flats} onClose={() => setBuilding(false)} onBuilt={choose} />}
      <div
        ref={(el) => {
          scroller.current = el;
          paneScroller(el);
        }}
        data-staff-scroller=""
        data-pane-box=""
        className={cn(
          "min-h-0 flex-1 overflow-auto overscroll-contain",
          // Поки ноту тягнуть, такти миші не бачать: курсор скрізь один, чужі краї не підсвічуються, а клік наприкінці нічого не вибирає.
          drag && ["*:pointer-events-none", "to" in drag ? "cursor-ew-resize" : "cursor-grabbing"],
          // Під час запису тапають кнопкою: дотик повз неї ні складу не вибере, ні лінії не посуне.
          taps && "*:pointer-events-none",
        )}
        // Піаніно зліва складу не закриває: гортання до нього рахує від краю піаніно.
        style={{ scrollPaddingLeft: KEYS_PX }}
        onPointerDown={(e) => {
          if (!canEdit) return;
          onPointerDown(e);
          // Мишею склад тягнуть, тож довгий тап — лише пальцем.
          if (e.pointerType !== "mouse" && (e.target as Element).closest("[data-syllable]")) press.handlers.onPointerDown(e);
        }}
        onPointerMove={press.handlers.onPointerMove}
        onPointerUp={press.handlers.onPointerUp}
        onPointerCancel={press.handlers.onPointerCancel}
        onPointerLeave={press.handlers.onPointerLeave}
        onContextMenu={press.handlers.onContextMenu}
        // Палець підняли після довгого тапу — це ще не дотик до складу.
        onClickCapture={(e) => press.fired() && e.stopPropagation()}
        // Вгору й вниз гортати нічого — колесо миші веде пісню вбік.
        onWheel={({ currentTarget: box, deltaX, deltaY }) => {
          if (!deltaX && box.scrollHeight <= box.clientHeight) box.scrollLeft += deltaY;
        }}
      >
        {lane && bars.length > 0 && (
          <VocalRoll
            bars={bars}
            range={range}
            beat={beat}
            grid={grid}
            tonic={tonic}
            flats={flats}
            rhythm={rhythm}
            start={startAt}
            onPick={canEdit ? pick : undefined}
            onPart={
              canEdit
                ? (part) => {
                    setCursor(null);
                    selection.togglePart(part);
                  }
                : undefined
            }
            onStart={mark}
            onChord={strum}
            onKey={sound}
            onKnock={knock}
            scroller={scroller}
          >
            {untimed > 0 && flat.length > 0 && (
              <p className="w-64 px-3 py-6 text-sm text-stone-500">Рядків слів без тактів: {untimed}. Тут їх немає — розмітьте над ними такти «|» в Аркуші.</p>
            )}
          </VocalRoll>
        )}
      </div>
      {canEdit && lane && !taps && (
        <ZoneBar zone={zone} copied={selection.copied} onCopy={selection.copy} onPaste={canPaste ? paste : null} onClose={zone ? selection.clear : selection.forget} />
      )}
      {canEdit && lane && keypad && (
        <VocalKeypad
          picked={!!step && !taps}
          take={taps && { next: step?.text ?? null, tapped: taps.length > 0, onTap: tap }}
          midi={step?.midi ?? null}
          near={near}
          chord={(chord && chordPitches(soundName(chord.name))?.pcs) ?? []}
          flats={flats}
          grid={grid}
          setGrid={setGrid}
          onMove={move}
          onStretch={stretch}
          onSplit={split}
          onReset={!taps && step && hasSungTime(song, step.ln) ? () => edit((_, { ln }) => resetSungTime(song, ln)) : null}
          onNote={(midi) => {
            note(midi);
            if (step) go(1);
          }}
          onDel={(taps ? taps.length : step) ? { label: eraseLabel, act: erase } : null}
          onLeft={() => go(-1)}
          onRight={() => go(1)}
          onUndo={() => (taps ? untap() : undo(song))}
          word={<VocalWord word={step && wordOfSyllable(song, step.ln, syllableOf(step.key))} picked={step ? syllableOf(step.key) : null} onToggle={toggle} />}
        />
      )}
      {/* Режим змінився — програвач починає наново, а запис закінчується. */}
      {play && (
        <PlayRow
          key={String(canEdit)}
          keypad={canEdit ? { open: keypad, setOpen: setKeypad } : undefined}
          record={canEdit ? { on: !!taps, onToggle: flat.length ? record : null } : undefined}
          build={canBuild && !taps ? () => setBuilding(true) : undefined}
        >
          {play}
        </PlayRow>
      )}
    </div>
  );
}
