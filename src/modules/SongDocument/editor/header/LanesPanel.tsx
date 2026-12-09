/**
 * Доріжки пісні (ADR-0008): порядок усіх — перетягуванням (і слів з акордами);
 * доданим — назва, прибрати й повернути. Тут же — додані доріжки задумів
 * (`SONG-128`): «Вокалісти» тощо — додати, назва, прибрати й повернути.
 * Спільне для всіх — правиться лише в режимі правки; кожна дія — один крок
 * undo (`undoable`). Сховати доріжку собі й порядок доріжок задумів — у «Показі».
 */
import { useState } from "react";
import { Bars2Icon, XMarkIcon } from "@heroicons/react/24/outline";
import { DragDropContext, Draggable, Droppable, type DropResult } from "react-beautiful-dnd";
import { MetaModal } from "#modules/SingleSong/components/SlateLyricsPlayground/elements/MetaModal/MetaModal";
import { IS_PROD } from "@/utils/serviceUrls";
import {
  addLane,
  addPlanLane,
  allLanes,
  CELL_KINDS,
  isBuiltinKind,
  KIND_NAMES,
  linesOf,
  moveLane,
  readPlanLanes,
  removeLane,
  removePlanLane,
  renameLane,
  renamePlanLane,
  restoreLane,
  restorePlanLane,
  Song,
  undoable,
} from "../../model";

type Props = { song: Song; me: string | null; onClose: () => void };

export function LanesPanel({ song, me, onClose }: Props) {
  const { doc } = song;
  const change = (fn: () => void) => undoable(song, fn);
  const all = allLanes(doc);
  const lanes = all.filter((l) => !l.removed);
  const removed = all.filter((l) => l.removed);

  const onDragEnd = ({ source, destination, draggableId }: DropResult) => {
    if (destination && destination.index !== source.index) change(() => moveLane(doc, draggableId, destination.index));
  };

  return (
    <MetaModal title="Доріжки пісні" onClose={onClose}>
      <DragDropContext onDragEnd={onDragEnd}>
        <Droppable droppableId="lanes">
          {(drop) => (
            <ul ref={drop.innerRef} {...drop.droppableProps} className="divide-y rounded border">
              {lanes.map((lane, i) => (
                <Draggable key={lane.id} draggableId={lane.id} index={i}>
                  {(drag) => (
                    <li ref={drag.innerRef} {...drag.draggableProps} className="flex items-center gap-2 bg-white px-2 py-1.5">
                      <span {...drag.dragHandleProps} className="text-stone-400" aria-label="Перетягнути">
                        <Bars2Icon className="w-5 h-5" />
                      </span>
                      {isBuiltinKind(lane.kind) ? (
                        // Слова й акорди є завжди: без назви й без «прибрати».
                        <span className="min-w-0 flex-1 text-sm">{lane.name}</span>
                      ) : (
                        <>
                          <LaneName name={lane.name} onRename={(name) => change(() => renameLane(doc, lane.id, name))} />
                          {lane.name !== KIND_NAMES[lane.kind] && <span className="text-xs text-stone-400">{KIND_NAMES[lane.kind]}</span>}
                          <button
                            type="button"
                            className="text-stone-400 hover:text-red-600"
                            aria-label={`Прибрати доріжку «${lane.name}»`}
                            onClick={() => change(() => removeLane(doc, lane.id))}
                          >
                            <XMarkIcon className="w-4 h-4" />
                          </button>
                        </>
                      )}
                    </li>
                  )}
                </Draggable>
              ))}
              {drop.placeholder}
            </ul>
          )}
        </Droppable>
      </DragDropContext>

      {/* Інструментальні доріжки — прототип: у проді їх не додають (`SONG-75`). Доріжки динаміки є завжди. */}
      {!IS_PROD && (
        <>
          <div className="mt-3 text-xs text-stone-500">Додати доріжку</div>
          <div className="mt-1 flex flex-wrap gap-1.5">
            <button
              type="button"
              className="rounded border px-2 py-1 text-sm hover:bg-stone-50"
              onClick={() => change(() => addLane(song, "text", linesOf(song)))}
            >
              + Слова (вигуки)
            </button>
            {CELL_KINDS.map((kind) => (
              <button
                key={kind}
                type="button"
                className="rounded border px-2 py-1 text-sm hover:bg-stone-50"
                onClick={() => change(() => addLane(song, kind, linesOf(song)))}
              >
                + {KIND_NAMES[kind]}
              </button>
            ))}
          </div>
        </>
      )}

      <PlanLanes song={song} me={me} />

      {removed.length > 0 && (
        <>
          <div className="mt-3 text-xs text-stone-500">Прибрані — вміст збережено</div>
          <ul className="mt-1 text-sm">
            {removed.map((lane) => (
              <li key={lane.id} className="flex items-center justify-between py-0.5">
                <span className="text-stone-500">{lane.name}</span>
                <button type="button" className="text-xs underline" onClick={() => change(() => restoreLane(doc, lane.id))}>
                  повернути
                </button>
              </li>
            ))}
          </ul>
        </>
      )}

      {!IS_PROD && <div className="mt-2 text-xs text-stone-400">Вигуки — текстом, як акорди. Прямокутники, таби, кахон і піаніно — прототип.</div>}
      <div className="flex justify-end mt-3">
        <button type="button" className="px-3 py-1 text-sm rounded border border-gray-300 hover:bg-gray-50" onClick={onClose}>
          Готово
        </button>
      </div>
    </MetaModal>
  );
}

/**
 * Додані доріжки задумів (`SONG-128`): для групи людей — «Вокалісти», «Ритм-секція».
 * id генерований, назва — лише підпис. Порядок — особистий, у «Показі» (`SONG-129`).
 */
function PlanLanes({ song, me }: Omit<Props, "onClose">) {
  const { doc } = song;
  const change = (fn: () => void) => undoable(song, fn);
  const [draft, setDraft] = useState("");
  const all = readPlanLanes(doc);
  const shown = all.filter((l) => !l.removed);
  const removed = all.filter((l) => l.removed);
  const add = () => {
    const name = draft.trim();
    if (!name) return;
    change(() => addPlanLane(doc, name, me ?? ""));
    setDraft("");
  };

  return (
    <>
      <div className="mt-4 text-xs text-stone-500">Доріжки задумів — для кількох людей одразу (загальна й учасників є завжди)</div>
      {shown.length > 0 && (
        <ul className="mt-1 divide-y rounded border">
          {shown.map((lane) => (
            <li key={lane.id} className="flex items-center gap-2 bg-white px-2 py-1.5">
              <LaneName name={lane.name} onRename={(name) => change(() => renamePlanLane(doc, lane.id, name))} />
              <button
                type="button"
                className="text-stone-400 hover:text-red-600"
                aria-label={`Прибрати доріжку задумів «${lane.name}»`}
                onClick={() => change(() => removePlanLane(doc, lane.id))}
              >
                <XMarkIcon className="w-4 h-4" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <form
        className="mt-1.5 flex gap-1.5"
        onSubmit={(e) => {
          e.preventDefault();
          add();
        }}
      >
        <input
          className="min-w-0 flex-1 rounded border px-2 py-1 text-sm outline-none focus:border-stone-500"
          value={draft}
          placeholder="Назва, напр. «Вокалісти»"
          aria-label="Назва нової доріжки задумів"
          onChange={(e) => setDraft(e.target.value)}
        />
        <button type="submit" disabled={!draft.trim()} className="rounded border px-2 py-1 text-sm hover:bg-stone-50 disabled:opacity-40">
          + Додати
        </button>
      </form>
      {removed.length > 0 && (
        <ul className="mt-1 text-sm">
          {removed.map((lane) => (
            <li key={lane.id} className="flex items-center justify-between py-0.5">
              <span className="text-stone-500">{lane.name} <span className="text-xs">(прибрана, задуми збережено)</span></span>
              <button type="button" className="text-xs underline" onClick={() => change(() => restorePlanLane(doc, lane.id))}>
                повернути
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

/** Назва пишеться в документ, коли закінчили (а не на кожну літеру — інакше кожна літера стала б кроком undo). */
function LaneName({ name, onRename }: { name: string; onRename: (name: string) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    if (draft !== null && draft.trim() && draft !== name) onRename(draft.trim());
    setDraft(null);
  };
  return (
    <input
      className="min-w-0 flex-1 bg-transparent text-sm outline-none"
      value={draft ?? name}
      aria-label="Назва доріжки"
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
    />
  );
}
