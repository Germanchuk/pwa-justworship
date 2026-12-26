/**
 * Редактор вокалу (`SONG-179`–`SONG-191`, прототип JUS-63): партія одного
 * голосу. Крок — склад слів, його час спершу з аркуша; людина ділить слова на
 * склади, дає складу ноту й, де треба, зсуває чи розтягує його.
 *
 *   [←] [Вокал · Оля ⌄]            [⋯] [📖|✏️]
 *   Приспів
 *   1  Am          F                              ← такти пісні підряд (`VocalBar`)
 *      ▐Ти▌  ▐свя▌▐тий▔▔▔▌
 *   2  C   …
 *   [клавіатура: слово, крок, піаніно, ↻ ▶]       ← лише в правці (`VocalKeypad`)
 *
 * У читанні — як у табів: зверху сама пісня, ↻ ▶ — плитками екрана. ▶ грає
 * партію голосно, акорди під нею тихо (`vocalPlan`), з початку такту курсора.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { useCurrentUsername } from "#modules/SingleSong/components/SlateLyricsPlayground/elements/hooks";
import { useCanEditContent } from "#modules/SingleSong/mode";
import { Button } from "@/components/ui/button";
import {
  canDivide,
  divideWords,
  hasOwnTime,
  layout,
  moveVocalStep,
  readMeta,
  removeVocalExtra,
  resetVocalTime,
  setVocalNote,
  songBars,
  splitVocalStep,
  staffBarTicks,
  staffBeatTicks,
  stretchVocalStep,
  syllableOf,
  toggleBorder,
  undo,
  undoable,
  untimedLines,
  vocalLines,
  vocalStepsOf,
  wordOfSyllable,
  type LaneDef,
  type Song,
  type VocalStep,
  type VocalSteps,
} from "../../model";
import { AutoscrollPane } from "../../autoscroll/Autoscroll";
import { chordPitches, soundNote } from "../../playback/instruments";
import { lanePlayer } from "../../playback/player";
import { soundName, vocalPlan } from "../../playback/timeline";
import { usePane, usePaneScroller } from "../../views/pane";
import { leadPane } from "../../views/place";
import { CompanionPane, PaneTiles } from "../../views/SongScreen";
import { barsPlan } from "../staff/bars";
import { PAPER } from "../staff/shared";
import { StaffPlay } from "../staff/StaffPlay";
import { vocalBars } from "./bars";
import { pitchWindow, usesFlats } from "./pitch";
import { VocalBar } from "./VocalBar";
import { VocalKeypad } from "./VocalKeypad";
import { VocalWord } from "./VocalWord";

const NOTHING_HIDDEN = () => [];

export function VocalSong({ song, lane }: { song: Song; lane: LaneDef | null }) {
  const canEdit = useCanEditContent();
  const me = useCurrentUsername() ?? null;
  const pane = usePane();
  const paneScroller = usePaneScroller();
  const scroller = useRef<HTMLDivElement>(null);
  const { timeSignature: ts, key } = readMeta(song.doc);
  const steps = lane && vocalStepsOf(song.doc, lane.id);
  const lines = steps ? vocalLines(steps, ts) : [];
  const flat = lines.flat();

  /** Вибраний склад — ключем кроку: чужі правки його не зсувають. */
  const [cursor, setCursor] = useState<string | null>(null);
  const [grid, setGrid] = useState(24);
  const [keypad, setKeypad] = useState(true);
  const at = canEdit ? flat.findIndex((s) => s.key === cursor) : -1;
  const step: VocalStep | undefined = flat[at];

  const times = songBars(song, ts);
  const bars = vocalBars(song, lines, ts, step?.key ?? null);
  const range = pitchWindow(flat.flatMap((s) => s.midi ?? []));
  const flats = usesFlats(layout(song).map((l) => l.chords));
  const tonic = chordPitches(key.replace("sharp", "#"))?.bass ?? null;
  const barAt = step ? bars.findIndex((b) => b.parts.some((p) => p.ln === step.ln && step.from >= p.at && step.from < p.at + p.to - p.from)) : -1;

  // ── Правки ───────────────────────────────────────────────────────────────
  const pick = useCallback((key: string) => setCursor(key), []);
  const go = (dir: 1 | -1) => {
    const next = step ? flat[at + dir] : flat[0];
    if (next) setCursor(next.key);
  };
  /** Правка вибраного складу одним кроком undo: кроки його рядка, котрий він серед них і довжина рядка. */
  const edit = (fn: (steps: VocalSteps, line: readonly VocalStep[], i: number, ticks: number) => void) => {
    if (!steps || !step) return;
    const line = lines[step.ln];
    undoable(song, () => fn(steps, line, line.indexOf(step), times[step.ln].ticks));
  };
  /** Нота складу; під час програвання її й так чути. */
  const note = (midi: number) => {
    if (lanePlayer.getState() === "idle") soundNote(midi).catch((error) => console.warn("vocal note", error));
    if (step) edit((s) => setVocalNote(s, step, midi));
  };
  const erase = () => {
    if (!step) return;
    if (step.extra) {
      go(-1);
      edit((s) => removeVocalExtra(s, step.key));
    } else edit((s) => setVocalNote(s, step, null));
  };
  const split = () =>
    edit((s, line, i) => {
      const added = splitVocalStep(s, line, i);
      if (added) setCursor(added);
    });
  /** Межа складів у слові вибраного складу; об'єднали його з попереднім — вибрано спільний. */
  const toggle = (letter: number) => {
    if (!steps || !step) return;
    let merged = "";
    undoable(song, () => (merged = toggleBorder(song, step.ln, letter)));
    if (!vocalLines(steps, ts)[step.ln].some((s) => s.key === step.key)) setCursor(merged);
  };
  const move = (dir: 1 | -1) => edit((s, line, i, ticks) => moveVocalStep(s, line, i, ticks, grid, dir));

  // Клавіші на ПК: ← → склад, ↑ ↓ півтон, Shift+← → час; виглядів кілька — лише тому, якого торкались останнім.
  useEffect(() => {
    if (!canEdit) return;
    const onKey = (e: KeyboardEvent) => {
      if (pane && pane.count > 1 && leadPane() !== pane.pane.id) return;
      const t = e.target as HTMLElement | null;
      if (t?.closest("input, textarea, [contenteditable=true]") || e.metaKey || e.ctrlKey || e.altKey) return;
      const dir = e.key === "ArrowRight" || e.key === "ArrowUp" ? 1 : -1;
      if (e.key === "ArrowRight" || e.key === "ArrowLeft") (e.shiftKey ? move : go)(dir);
      else if (e.key === "ArrowUp" || e.key === "ArrowDown") note(step?.midi != null ? step.midi + dir : (flat[at - 1]?.midi ?? 62));
      else if (e.key === "Backspace" || e.key === "Delete") erase();
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // Склад пішов за край видимого — гортаємо до нього.
  useEffect(() => {
    scroller.current?.querySelector("[data-staff-cursor]")?.scrollIntoView({ block: "nearest" });
  }, [cursor]);

  const play = lane && (
    <StaffPlay
      song={song}
      me={me}
      plan={barsPlan(bars, { at: barAt, time: 0, selected: [], box: () => scroller.current })}
      sound={(ln) => vocalPlan(song, lane.id, ln)}
      what="вокал"
      selectionKey=""
      hidden={NOTHING_HIDDEN}
      scroller={scroller}
    />
  );
  const untimed = untimedLines(song, ts);
  const chord = step && times[step.ln].blocks.find((b) => step.from >= b.from && step.from < b.to);

  const hint = !lane
    ? "Доріжки вокалу в пісні немає. Додати — «⋯» → «Редактор» → «Нова доріжка»."
    : !bars.length
      ? "У пісні немає тактів, а вокал пишеться на них. Розмітьте такти «|» в акордах в Аркуші."
      : !flat.length
        ? "Над словами немає тактів, тож ставити ноти нема на що. Розмітьте такти «|» в акордах над словами в Аркуші."
        : canEdit && !flat.some((s) => s.midi !== null)
          ? "Торкніться слова й виберіть ноту — далі курсор сам піде на наступне."
          : null;

  return (
    <div className="flex min-h-0 flex-1 flex-col" style={{ background: PAPER }}>
      {/* У читанні — як над табами: сама пісня й плитки екрана. У правці слова й акорди вже в тактах, а місця треба більше. */}
      {!canEdit && (!pane || pane.count === 1) && !pane?.companion && <CompanionPane song={song} size="half" />}
      {!canEdit && play && <PaneTiles>{play}</PaneTiles>}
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
        <div className="mx-auto w-full max-w-xl pr-2 pb-8 pl-1">
          {hint && <p className="mx-2 my-2 rounded-lg bg-black/5 px-3 py-2 text-sm text-stone-600">{hint}</p>}
          {canEdit && flat.length > 0 && canDivide(song) && (
            <div className="mx-2 my-2 flex items-center gap-3">
              <Button variant="outline" size="sm" onClick={() => undoable(song, () => divideWords(song))}>
                Поділити на склади
              </Button>
              <p className="text-xs text-stone-500">Одразу всі слова пісні. Далі кожне можна поправити внизу, над кроком.</p>
            </div>
          )}
          {lane &&
            bars.map(({ view }) => (
              <VocalBar
                key={`${view.parts[0].ln}:${view.parts[0].at}`}
                view={view}
                viewKey={JSON.stringify(view)}
                perBar={staffBarTicks(ts)}
                beat={staffBeatTicks(ts)}
                {...range}
                tonic={tonic}
                flats={flats}
                onPick={canEdit ? pick : undefined}
              />
            ))}
          {lane && untimed > 0 && flat.length > 0 && (
            <p className="mx-2 mt-3 text-sm text-stone-500">Рядків слів без тактів: {untimed}. Тут їх немає — розмітьте над ними такти «|» в Аркуші.</p>
          )}
        </div>
      </div>
      {canEdit && lane && (
        <VocalKeypad
          open={keypad}
          setOpen={setKeypad}
          picked={!!step}
          midi={step?.midi ?? null}
          before={flat[at - 1]?.midi ?? null}
          chord={(chord && chordPitches(soundName(chord.name))?.pcs) ?? []}
          flats={flats}
          grid={grid}
          setGrid={setGrid}
          onMove={move}
          onStretch={(dir) => edit((s, line, i, ticks) => stretchVocalStep(s, line, i, ticks, grid, dir))}
          onSplit={split}
          onReset={steps && step && hasOwnTime(steps, lines[step.ln]) ? () => edit((s, line) => resetVocalTime(s, line)) : null}
          onNote={(midi) => {
            note(midi);
            if (step) go(1);
          }}
          onDel={step && (step.extra || step.midi !== null) ? erase : null}
          onLeft={() => go(-1)}
          onRight={() => go(1)}
          onUndo={() => undo(song)}
          word={<VocalWord word={step && wordOfSyllable(song, step.ln, syllableOf(step.key))} picked={step ? syllableOf(step.key) : null} onToggle={toggle} />}
          play={play}
        />
      )}
    </div>
  );
}
