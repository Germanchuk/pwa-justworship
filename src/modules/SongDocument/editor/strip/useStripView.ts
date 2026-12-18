/**
 * Що смуга показує людині: її доріжки (і доріжки динаміки), сітку й розмір кроку, капо й
 * примітки її очима. Спільне для телефона лежачи й ПК — щоб обидва формати
 * були одним виглядом.
 *
 * Доріжки смуги — лише текстові: слова, акорди й текстові доріжки. Клітинкових
 * (таби, кахон, піаніно, прямокутники) у смузі немає (Герман 2026-12-18).
 */
import { useCapoApplies } from "#modules/SingleSong/mode";
import { useNotesViewers } from "#modules/SingleSong/redux/selectors";
import { useCurrentUsername } from "#modules/SingleSong/components/SlateLyricsPlayground/elements/hooks";
import { useBandMembers } from "#modules/SingleSong/components/SlateLyricsPlayground/comments/useBandMembers";
import { CELL_KINDS, dynamicsLanes, readCapo, readHiddenLanes, readZoom, resolveNotes, Song, songLanes, type DynamicsLayer } from "../../model";
import { dynLaneId } from "./planGeometry";
import { useStepPx } from "./stepSize";
import { shownLanes } from "../../bridge/projection";
import { useDocVersion } from "../useLinesDoc";
import { useSongSession } from "../useSongSession";

export function useStripView(song: Song) {
  useDocVersion(song.doc);
  useSongSession(song);
  const me = useCurrentUsername() ?? null;
  const capoApplies = useCapoApplies();
  const viewers = useNotesViewers();

  const zoom = me ? readZoom(song.doc, me) : undefined;
  const stepPx = useStepPx();
  const hidden = me ? readHiddenLanes(song.doc, me) : [];
  const cells = cellLanes(song);
  const lanes = shownLanes(song, { words: !hidden.includes("words"), chords: !hidden.includes("chords"), hidden, zoom }).filter((id) => !cells.includes(id));
  const capo = me ? readCapo(song.doc, me) : { fret: 0, off: false };
  const notes = resolveNotes(song, viewers, (_, lane) => lanes.includes(lane));
  const dynamics = useDynamicsLanes(song, me).filter((layer) => !hidden.includes(dynLaneId(layer)));
  return { me, lanes, dynamics, zoom, stepPx, capo: capoApplies && !capo.off ? capo.fret : 0, notes };
}

/** Доріжки смуги в порядку людини (`SONG-100`, `SONG-129`): загальна й учасники — з гурту й адресати приміток. */
export function useDynamicsLanes(song: Song, me: string | null): DynamicsLayer[] {
  const members = useBandMembers().flatMap((m) => (m.username ? [m.username] : []));
  return dynamicsLanes(song, me, members);
}

/** Клітинкові доріжки пісні (таби, кахон, піаніно, прямокутники) — їх у смузі немає. */
export const cellLanes = (song: Song) => songLanes(song.doc).flatMap((l) => ((CELL_KINDS as readonly string[]).includes(l.kind) ? [l.id] : []));
