import React, {useEffect} from "react";

import DronePlayer from "../../services/DronePlayer/DronePlayer";
import {useCanPlay} from "../../mode";
import {ViewingAsTile} from "#modules/SongDocument/editor/notes/NotesAudienceSelect";
import {PlaybackControls} from "./PlaybackControls";
import {AutoscrollButton, CountInToggle, CuesToggle} from "#modules/SongDocument/autoscroll/Autoscroll";
import {useActiveSong} from "#modules/SongDocument/editor/activeSong";
import {SongMenuSlot} from "./menuSlot";

/**
 * Плитки Аркуша під шапкою пісні, справа стовпчиком (`APP-27`). Назад, назва,
 * «⋯» і режим — у самій шапці (`SongTopBar`, `SONG-151`); тут — те, що
 * діє в пісні:
 *
 *   ─── шапка ───────────────────────────
 *                                   [⏻]    ← кнопки режиму: пед у читанні, у редагуванні нічого
 *                                   [⌄⌄]   ← під педом — автоскрол гурту з кліком (лише в читанні)
 *                                   [⏱]    ← відлік перед автоскролом: так / ні (поки не йде)
 *
 *                                   [В]    ← дивлюсь очима інших
 *                                   [🖍]   ← слот: палітра / меню позначки (`SongMenuSlot`)
 *
 * Смуга й редактор для Акіма стоять поверх і мають свої кнопки.
 */
export const SongControls = () => {
  const canPlay = useCanPlay();

  // Вийшли з режиму читання — глушимо СВІЙ звук. Хоста не чіпаємо: він грає
  // для всього гурту, а не для цього екрана.
  useEffect(() => {
    if (!canPlay) DronePlayer.getInstance().stop();
  }, [canPlay]);

  return (
    <div
      // Один проміжок між усіма групами кнопок. Висота шапки — 42 px кнопок + 4 px знизу + риска.
      className="fixed right-2 z-40 flex flex-col items-end gap-2"
      style={{ top: "calc(max(0.25rem, env(safe-area-inset-top)) + 47px + 0.5rem)" }}
    >
      <ModeActions />
      <ViewingAsTile />

      <SongMenuSlot />
    </div>
  );
};

/**
 * Кнопки поточного режиму: у читанні пед (`PLAY-2`), під ним автоскрол гурту
 * (`SCROLL-4`) і вмикач відліку (`SCROLL-37`), у редагуванні нічого.
 */
const ModeActions = () => {
  const song = useActiveSong();
  const canPlay = useCanPlay();
  if (!canPlay) return null;
  return (
    <>
      <PlaybackControls />
      <AutoscrollButton song={song} where="rows" />
      <CountInToggle song={song} />
      <CuesToggle song={song} />
    </>
  );
};
