/**
 * Шапка пісні: назва, темп, розмір, тональність — спільне (правиться лише в
 * режимі правки, кожна правка — крок undo); капо й видимі доріжки — особисте
 * кожного (поза історією правок).
 */
import { useState, type ReactNode } from "react";
import { track } from "@/lib/telemetry";
import { AdjustmentsHorizontalIcon, EyeIcon } from "@heroicons/react/24/outline";
import { dynLaneId } from "../strip/planGeometry";
import { STEP_SIZE_NAMES, STEP_SIZES, useStepPx, writeStepPx } from "../strip/stepSize";
import { Switch } from "@/components/ui/switch";
import { BpmModal } from "#modules/SingleSong/components/SlateLyricsPlayground/elements/Bpm/BpmModal";
import { CapoModal } from "#modules/SingleSong/components/SlateLyricsPlayground/elements/Capo/CapoModal";
import { KeyPickerModal } from "#modules/SingleSong/components/SlateLyricsPlayground/elements/SongKey/KeyPickerModal";
import { TimeSignatureModal } from "#modules/SingleSong/components/SlateLyricsPlayground/elements/TimeSignature/TimeSignatureModal";
import { keyDisplayName, keyForCapo } from "#modules/SingleSong/components/SlateLyricsPlayground/transposition/transposeChords";
import type { SongKeyValue } from "#modules/SingleSong/components/SlateLyricsPlayground/transposition/model";
import "#modules/SingleSong/components/SlateLyricsPlayground/elements/SongMetaRow/SongMetaRow.css";
import "#modules/SingleSong/components/SlateLyricsPlayground/display/DisplayToggles.css";
import {
  CELL_KINDS,
  isBuiltinKind,
  readCapo,
  readHiddenLanes,
  readMeta,
  readZoom,
  Song,
  songLanes,
  undoable,
  writeCapo,
  writeHiddenLanes,
  writePlanOrder,
  writeMeta,
  writeZoom,
  ZOOM_NAMES,
  ZOOMS,
  type DynamicsLayer,
} from "../../model";
import { LanesPanel } from "./LanesPanel";
import { ShowPanel } from "./ShowPanel";
import { transposeSong } from "./transposeSong";

type Props = {
  song: Song;
  me: string | null;
  canEdit: boolean;
  capoApplies: boolean;
  /** Телефон стоячи: лише слова й акорди — ні доданих доріжок, ні сітки, ні панелі доріжок. */
  simple?: boolean;
  /** Смуга (ПК, лежачи): доріжки динаміки, які можна сховати собі (`SONG-101`). */
  dynamicsLanes?: DynamicsLayer[];
};


function Badge(props: { label: string; value: ReactNode; readonly: boolean; muted?: boolean; title?: string; onOpen: () => void }) {
  return (
    <span
      className={`song-meta-badge ${props.readonly ? "song-meta-badge--readonly" : ""}`}
      title={props.title}
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => !props.readonly && props.onOpen()}
    >
      <span className="song-meta-badge__label">{props.label}</span>
      <span className={`song-meta-badge__value ${props.muted ? "song-meta-badge__value--muted" : ""}`}>{props.value}</span>
    </span>
  );
}

/** BPM рахує імпульси (одиниці знаменника): у 6/8 це вісімки — діапазон більший. */
const tempoScale = (timeSignature: string) =>
  Number(timeSignature.split("/")[1]) >= 8
    ? { max: 240, unitLabel: "вісімок/хв (BPM)" }
    : { max: 160, unitLabel: "уд/хв (BPM)" };

export function SongHeader({ song, me, canEdit, capoApplies, simple = false, dynamicsLanes }: Props) {
  const { doc } = song;
  const meta = readMeta(doc);
  /** Правка шапки — крок undo. */
  const writeShared = (patch: Parameters<typeof writeMeta>[1]) => undoable(song, () => writeMeta(doc, patch));
  const capo = me ? readCapo(doc, me) : { fret: 0, off: false };
  const hidden = me ? readHiddenLanes(doc, me) : [];
  const [open, setOpen] = useState<"bpm" | "ts" | "key" | "capo" | "lanes" | "show" | null>(null);
  const close = () => setOpen(null);
  const capoOn = capo.fret > 0 && !capo.off && capoApplies;
  const editTitle = canEdit ? undefined : "Змінюється в режимі редагування";
  /** Шапка смуги (ПК, лежачи): там є доріжки динаміки, тож сітка й розмір кроку потрібні й без клітинкових доріжок. */
  const strip = dynamicsLanes !== undefined;
  const stepPx = useStepPx();

  // Перемикачі показу — у вікні «Показ», а не в шапці: учасників бува з десяток.
  // Вертикальна правка показує слова й акорди завжди (`MODE-30`) — їхніх перемикачів там немає.
  // У смузі клітинкових доріжок немає (з 2026-12-18) — і перемикачів їм там немає.
  const textFixed = canEdit && !strip;
  // Вокал видно лише в його редакторі — ховати нічого.
  const showLanes = songLanes(doc).filter((l) => l.kind !== "vocal").filter((l) =>
    isBuiltinKind(l.kind) ? !textFixed : !simple && !(strip && (CELL_KINDS as readonly string[]).includes(l.kind)),
  );
  const showDynamics = dynamicsLanes ?? [];
  const hiddenCount = [...showLanes.map((l) => l.id), ...showDynamics.map(dynLaneId)].filter((id) => hidden.includes(id)).length;

  return (
    <div className="mb-2">
      {canEdit ? (
        <input
          className="song-name w-full text-2xl font-bold text-[#1e3a8a] outline-none mb-1 pl-4 bg-transparent"
          value={meta.name}
          placeholder="Назва пісні"
          // Друк назви — пачками, як друк у тексті.
          onChange={(e) => undoable(song, () => writeMeta(doc, { name: e.target.value }), { merge: true })}
        />
      ) : (
        <h1 className="song-name text-2xl font-bold text-[#1e3a8a] mb-1 min-h-[1.5em] pl-4">{meta.name}</h1>
      )}
      <div className="song-meta-row">
        <div className="song-meta-line">
          <Badge label="Темп:" value={meta.bpm || 0} readonly={!canEdit} title={editTitle} onOpen={() => setOpen("bpm")} />
        </div>
        <div className="song-meta-line">
          <Badge label="Розмір:" value={meta.timeSignature} readonly={!canEdit} title={editTitle} onOpen={() => setOpen("ts")} />
        </div>
        <div className="song-meta-line">
          <Badge
            label="Тональність:"
            value={meta.key.replace("sharp", "#")}
            readonly={!canEdit}
            title={editTitle}
            onOpen={() => setOpen("key")}
          />
          {capoOn && (
            <span className="song-meta-note">З капою: {keyDisplayName(keyForCapo(meta.key as SongKeyValue, capo.fret))}</span>
          )}
        </div>
        {me && (
          <div className="song-meta-line">
            <Badge
              label="Капо:"
              value={capo.fret}
              readonly={!capoApplies}
              muted={capo.fret > 0 && !capoOn}
              title={capoApplies ? undefined : "Капо діє лише в режимі читання"}
              onOpen={() => setOpen("capo")}
            />
            <span className="ml-1.5 inline-flex" onMouseDown={(e) => e.preventDefault()}>
              <Switch
                checked={capoOn}
                disabled={capo.fret === 0 || !capoApplies}
                onCheckedChange={() => writeCapo(doc, me, { off: !capo.off })}
                aria-label="Капо"
              />
            </span>
          </div>
        )}
        {me && !simple && (strip || songLanes(doc).some((l) => l.kind === "tab" || l.kind === "cajon" || l.kind === "piano")) && (
          // Сітка показу — особиста, як капо; запис від неї не залежить. У смузі до неї прилипають і задуми динаміки.
          <div className="song-meta-line">
            <label className="song-meta-badge" title="Сітка показу — лише для вас: скільки комірок у такті; до неї прилипають задуми">
              <span className="song-meta-badge__label">Сітка:</span>
              <select
                className="bg-transparent font-semibold outline-none cursor-pointer"
                value={readZoom(doc, me)}
                onChange={(e) => writeZoom(doc, me, Number(e.target.value))}
              >
                {ZOOMS.map((z) => (
                  <option key={z} value={z}>
                    {ZOOM_NAMES[z]}
                  </option>
                ))}
              </select>
            </label>
            {strip && (
              // Розмір кроку — на цьому пристрої, для всіх пісень (`stepSize`, `SONG-123`): та сама сітка дрібніша чи ширша.
              <label className="song-meta-badge" title="Ширина комірки сітки на екрані — на цьому пристрої">
                <span className="song-meta-badge__label">Крок:</span>
                <select className="bg-transparent font-semibold outline-none cursor-pointer" value={stepPx} onChange={(e) => writeStepPx(Number(e.target.value))}>
                  {STEP_SIZES.map((px) => (
                    <option key={px} value={px}>
                      {STEP_SIZE_NAMES[px]}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
        )}
        {me && (
          <span className="display-toggles">
            {(showLanes.length > 0 || showDynamics.length > 0) && <span className="song-meta-line">
              <span
                className="song-meta-badge display-toggle"
                title="Які доріжки показувати — лише для вас"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => setOpen("show")}
              >
                <EyeIcon />
                <span className="song-meta-badge__label">Показ</span>
                {hiddenCount > 0 && <span className="song-meta-badge__value song-meta-badge__value--muted">сховано {hiddenCount}</span>}
              </span>
            </span>}
            {canEdit && !simple && (
              <span className="song-meta-line">
                <span
                  className="song-meta-badge display-toggle"
                  title="Доріжки пісні: порядок, додати, прибрати"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => setOpen("lanes")}
                >
                  <AdjustmentsHorizontalIcon />
                  <span className="song-meta-badge__label">Доріжки</span>
                </span>
              </span>
            )}
          </span>
        )}
      </div>

      <BpmModal
        open={open === "bpm"}
        current={meta.bpm}
        {...tempoScale(meta.timeSignature)}
        onSave={(bpm) => writeShared({ bpm })}
        onClose={close}
      />
      {open === "ts" && <TimeSignatureModal current={meta.timeSignature} onPick={(timeSignature) => writeShared({ timeSignature })} onClose={close} />}
      {open === "key" && (
        <KeyPickerModal
          current={meta.key}
          onPick={(key, mode) => (mode === "relabel" ? writeShared({ key }) : undoable(song, () => transposeSong(song, meta.key, key)))}
          onClose={close}
        />
      )}
      {open === "show" && me && (
        <ShowPanel
          lanes={showLanes}
          dynamics={showDynamics}
          writeOrder={(keys) => writePlanOrder(doc, me, keys)}
          me={me} hidden={hidden} write={(next) => (writeHiddenLanes(doc, me, next), track("lanes_filtered", { hidden: next.length }))} onClose={close} />
      )}
      {open === "lanes" && <LanesPanel song={song} onClose={close} />}
      {open === "capo" && me && <CapoModal current={capo.fret} onSave={(fret) => (writeCapo(doc, me, { fret, off: false }), track("capo_changed", { fret }))} onClose={close} />}
    </div>
  );
}
