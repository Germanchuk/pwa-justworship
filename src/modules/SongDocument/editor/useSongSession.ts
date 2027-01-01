/**
 * Те, що пісня робить на сторінці в будь-якому форматі (редактор чи смуга):
 * лагодить слоти доріжок, віддає себе меню поза піснею й дрону, слухає
 * клавіші undo/redo.
 */
import { useEffect } from "react";
import type { Transaction } from "yjs";
import DronePlayer from "#modules/SingleSong/services/DronePlayer/DronePlayer";
import type { SongKeyValue } from "#modules/SingleSong/components/SlateLyricsPlayground/transposition/model";
import { useCanEditContent } from "#modules/SingleSong/mode";
import { track } from "@/lib/telemetry";
import { readMeta, Song } from "../model";
import { COMMAND, TYPING } from "../model/history";
import { setActiveSong } from "./activeSong";
import { setDynamicsPanel } from "./dynamics/panel";
import { useHealSlots } from "./useHealSlots";
import { useUndoKeys } from "./useUndoKeys";

export function useSongSession(song: Song) {
  useHealSlots(song);
  useUndoKeys(song);

  useEffect(() => track("song_opened"), [song]);

  // Пісню правили — раз на захід у правку, а не на кожну літеру (`TEL-3`).
  const canEdit = useCanEditContent();
  useEffect(() => {
    if (!canEdit) return;
    const onTransaction = ({ origin }: Transaction) => {
      if (origin !== TYPING && origin !== COMMAND) return;
      song.doc.off("afterTransaction", onTransaction);
      track("song_edited");
    };
    song.doc.on("afterTransaction", onTransaction);
    return () => song.doc.off("afterTransaction", onTransaction);
  }, [song, canEdit]);

  // Пісня — для меню поза редактором; панель динаміки нової пісні — закрита.
  useEffect(() => {
    setActiveSong(song);
    return () => {
      setActiveSong(null);
      setDynamicsPanel(false);
    };
  }, [song]);

  // Дрон грає ЦЮ пісню: тональність і темп — з документа на кожне «увімкнути».
  useEffect(() => {
    const player = DronePlayer.getInstance();
    player.setSource(() => {
      const m = readMeta(song.doc);
      const [num, den] = m.timeSignature.split("/").map(Number);
      return { name: m.name || null, bpm: m.bpm, timeSignature: [num || 4, den || 4], key: m.key as SongKeyValue };
    });
    return () => player.setSource(null);
  }, [song]);
}
