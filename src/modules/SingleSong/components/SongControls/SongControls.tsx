import React, {useEffect} from "react";

import DronePlayer from "../../services/DronePlayer/DronePlayer";
import {useCanPlay} from "../../mode";
import {ViewingAsTile} from "#modules/SongDocument/editor/notes/NotesAudienceSelect";
import {PlaybackControls} from "./PlaybackControls";
import {AutoscrollButton, CountInToggle, CuesToggle} from "#modules/SongDocument/autoscroll/Autoscroll";
import {useActiveSong} from "#modules/SongDocument/editor/activeSong";
import {PaneTilesSlot, SongMenuSlot} from "./menuSlot";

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
 * Один на екран, хоч би скільки виглядів (`SONG-171`): ↻ ▶ доріжки — першими,
 * порталом з її вигляду (`PaneTilesSlot`). Смуга сама на екрані — свої кнопки
 * в її панелі.
 */
export const SongControls = ({tiles = true, below = 0, viewingAs = true}: {tiles?: boolean; below?: number; viewingAs?: boolean}) => {
  const canPlay = useCanPlay();

  // Вийшли з режиму читання — глушимо СВІЙ звук. Хоста не чіпаємо: він грає
  // для всього гурту, а не для цього екрана.
  useEffect(() => {
    if (!canPlay) DronePlayer.getInstance().stop();
  }, [canPlay]);

  // Смуга сама на екрані має свою панель з цими кнопками (`SONG-98`).
  if (!tiles) return null;
  return (
    <div
      // Один проміжок між усіма групами кнопок. Висота шапки — 42 px кнопок + 4 px знизу + риска;
      // коли виглядів кілька — ще й шапка вигляду (`below`), щоб не накрити її ✕.
      className="fixed right-2 z-40 flex flex-col items-end gap-2"
      style={{ top: `calc(max(0.25rem, env(safe-area-inset-top)) + 47px + 0.5rem + ${below}px)` }}
    >
      <PaneTilesSlot />
      <ModeActions />
      {/* Виглядів кілька — чиїми очима видно в шапці кожного (`SONG-164`). */}
      {viewingAs && <ViewingAsTile />}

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
      {/* Звідки стартувати — вигляд, якого торкались останнім (зміна `song-views`). */}
      <AutoscrollButton song={song} />
      <CountInToggle song={song} />
      <CuesToggle song={song} />
    </>
  );
};
