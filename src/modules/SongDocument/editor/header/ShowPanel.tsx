/**
 * Що показувати собі (`DISP-5`, `SONG-101`): доріжки пісні й доріжки смуги під
 * ними (загальна й учасників) — по перемикачу на кожну, в одному вікні з
 * кнопки «Показ» у шапці, щоб десяток учасників не розтягував шапку. Доріжки
 * смуги ще й перетягуються — порядок свій (`SONG-129`). Особисте: пише в
 * `hiddenLanes` і `planOrder` людини.
 */
import type { HTMLAttributes, ReactNode, Ref } from "react";
import { Bars2Icon } from "@heroicons/react/24/outline";
import { DragDropContext, Draggable, Droppable, type DropResult } from "react-beautiful-dnd";
import { MetaModal } from "#modules/SingleSong/components/SlateLyricsPlayground/elements/MetaModal/MetaModal";
import { Switch } from "@/components/ui/switch";
import { LANE_ICON, SHARED_DYNAMICS_ICON } from "../laneIcons";
import { dynLaneId } from "../strip/planGeometry";
import { useNameOf } from "#modules/SingleSong/components/SlateLyricsPlayground/comments/useBandMembers";
import { layerKey, planLaneName, type DynamicsLayer, type LaneKind } from "../../model";

type Props = {
  lanes: { id: string; kind: LaneKind; name: string }[];
  dynamics: DynamicsLayer[];
  /** Записати свій порядок доріжок смуги — ключі (`layerKey`) згори донизу. */
  writeOrder: (keys: string[]) => void;
  me: string;
  hidden: string[];
  write: (hidden: string[]) => void;
  onClose: () => void;
};

type RowProps = { icon: ReactNode; label: ReactNode; on: boolean; toggle: () => void; handle?: ReactNode; li?: Omit<HTMLAttributes<HTMLLIElement>, "onClick"> & { ref?: Ref<HTMLLIElement> } };

function Row({ icon, label, on, toggle, handle, li }: RowProps) {
  return (
    <li {...li} className="flex items-center gap-2 bg-white px-2 py-1.5 cursor-pointer select-none" onClick={toggle}>
      {handle}
      <span className="flex w-5 justify-center text-stone-500 [&>svg]:h-4 [&>svg]:w-4">{icon}</span>
      <span className="min-w-0 flex-1 truncate text-sm">{label}</span>
      <span onClick={(e) => e.stopPropagation()}>
        <Switch checked={on} onCheckedChange={toggle} />
      </span>
    </li>
  );
}

export function ShowPanel({ lanes, dynamics, writeOrder, me, hidden, write, onClose }: Props) {
  const nameOf = useNameOf();
  const toggle = (id: string) => write(hidden.includes(id) ? hidden.filter((l) => l !== id) : [...hidden, id]);
  // «Учасники» — доріжки людей, без загальної й моєї.
  const others = dynamics.filter((l) => l !== null && l !== me).map(dynLaneId);
  const othersShown = others.some((id) => !hidden.includes(id));
  const setOthers = (show: boolean) => write(show ? hidden.filter((l) => !others.includes(l)) : [...new Set([...hidden, ...others])]);

  const onDragEnd = ({ source, destination }: DropResult) => {
    if (!destination || destination.index === source.index) return;
    const keys = dynamics.map(layerKey);
    const [moved] = keys.splice(source.index, 1);
    keys.splice(destination.index, 0, moved);
    writeOrder(keys);
  };

  return (
    <MetaModal title="Показ" onClose={onClose}>
      <div className="max-h-[70vh] overflow-y-auto">
        <ul className="divide-y rounded border">
          {lanes.map(({ id, kind, name }) => {
            const Icon = LANE_ICON[kind];
            return <Row key={id} icon={<Icon />} label={name} on={!hidden.includes(id)} toggle={() => toggle(id)} />;
          })}
        </ul>
        {dynamics.length > 0 && (
          <>
            <div className="mt-3 mb-1 flex items-baseline justify-between text-xs text-stone-500">
              <span>Динаміка й примітки учасників — перетягніть, щоб упорядкувати собі</span>
              {others.length > 1 && (
                <button type="button" className="underline hover:text-stone-800" onClick={() => setOthers(!othersShown)}>
                  {othersShown ? "Сховати учасників" : "Показати учасників"}
                </button>
              )}
            </div>
            <DragDropContext onDragEnd={onDragEnd}>
              <Droppable droppableId="plan-lanes">
                {(drop) => (
                  <ul ref={drop.innerRef} {...drop.droppableProps} className="divide-y rounded border">
                    {dynamics.map((layer, i) => {
                      const id = dynLaneId(layer);
                      const name = planLaneName(layer, nameOf);
                      return (
                        <Draggable key={id} draggableId={id} index={i}>
                          {(drag) => (
                            <Row
                              li={{ ref: drag.innerRef, ...drag.draggableProps }}
                              handle={
                                <span {...drag.dragHandleProps} onClick={(e) => e.stopPropagation()} className="text-stone-400" aria-label="Перетягнути">
                                  <Bars2Icon className="h-4 w-4" />
                                </span>
                              }
                              icon={layer === null ? <SHARED_DYNAMICS_ICON /> : <span className="text-[10px] font-bold uppercase">{name.slice(0, 2)}</span>}
                              label={layer === me ? <>{name} <span className="text-stone-400">(я)</span></> : name}
                              on={!hidden.includes(id)}
                              toggle={() => toggle(id)}
                            />
                          )}
                        </Draggable>
                      );
                    })}
                    {drop.placeholder}
                  </ul>
                )}
              </Droppable>
            </DragDropContext>
          </>
        )}
      </div>
    </MetaModal>
  );
}
