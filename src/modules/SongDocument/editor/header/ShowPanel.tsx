/**
 * Що показувати собі (`DISP-5`, `SONG-101`): доріжки пісні й доріжки динаміки —
 * по перемикачу на кожну, в одному вікні з кнопки «Показ» у шапці, щоб десяток
 * учасників не розтягував шапку. Особисте: пише в `hiddenLanes` людини.
 */
import type { ReactNode } from "react";
import { MetaModal } from "#modules/SingleSong/components/SlateLyricsPlayground/elements/MetaModal/MetaModal";
import { Switch } from "@/components/ui/switch";
import { LANE_ICON, SHARED_DYNAMICS_ICON } from "../laneIcons";
import { dynLaneId } from "../strip/planGeometry";
import type { DynamicsLayer, LaneKind } from "../../model";

type Props = {
  lanes: { id: string; kind: LaneKind; name: string }[];
  dynamics: DynamicsLayer[];
  me: string;
  hidden: string[];
  write: (hidden: string[]) => void;
  onClose: () => void;
};

function Row({ icon, label, on, toggle }: { icon: ReactNode; label: ReactNode; on: boolean; toggle: () => void }) {
  return (
    <li className="flex items-center gap-2 px-2 py-1.5 cursor-pointer select-none" onClick={toggle}>
      <span className="flex w-5 justify-center text-stone-500 [&>svg]:h-4 [&>svg]:w-4">{icon}</span>
      <span className="min-w-0 flex-1 truncate text-sm">{label}</span>
      <span onClick={(e) => e.stopPropagation()}>
        <Switch checked={on} onCheckedChange={toggle} />
      </span>
    </li>
  );
}

export function ShowPanel({ lanes, dynamics, me, hidden, write, onClose }: Props) {
  const toggle = (id: string) => write(hidden.includes(id) ? hidden.filter((l) => l !== id) : [...hidden, id]);
  const others = dynamics.filter((l) => l !== null && l !== me).map(dynLaneId);
  const othersShown = others.some((id) => !hidden.includes(id));
  const setOthers = (show: boolean) => write(show ? hidden.filter((l) => !others.includes(l)) : [...new Set([...hidden, ...others])]);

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
              <span>Динаміка й задуми</span>
              {others.length > 1 && (
                <button type="button" className="underline hover:text-stone-800" onClick={() => setOthers(!othersShown)}>
                  {othersShown ? "Сховати учасників" : "Показати учасників"}
                </button>
              )}
            </div>
            <ul className="divide-y rounded border">
              {dynamics.map((layer) => {
                const id = dynLaneId(layer);
                return (
                  <Row
                    key={id}
                    icon={layer === null ? <SHARED_DYNAMICS_ICON /> : <span className="text-[10px] font-bold uppercase">{layer.slice(0, 2)}</span>}
                    label={layer === null ? "Загальна" : layer === me ? <>{layer} <span className="text-stone-400">(я)</span></> : layer}
                    on={!hidden.includes(id)}
                    toggle={() => toggle(id)}
                  />
                );
              })}
            </ul>
          </>
        )}
      </div>
    </MetaModal>
  );
}
