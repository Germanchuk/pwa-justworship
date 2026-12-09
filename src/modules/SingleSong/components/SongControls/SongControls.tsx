import React, {useEffect} from "react";

import DronePlayer from "../../services/DronePlayer/DronePlayer";
import {useCanPlay} from "../../mode";
import {ViewingAsTile} from "#modules/SongDocument/editor/notes/NotesAudienceSelect";
import {ModeSwitch} from "./ModeSwitch/ModeSwitch";
import {PlaybackControls} from "./PlaybackControls";
import {AutoscrollButton, CountInToggle} from "#modules/SongDocument/autoscroll/Autoscroll";
import {useActiveSong} from "#modules/SongDocument/editor/activeSong";
import {SongActions} from "./SongActions";
import {SongMenuSlot} from "./menuSlot";
import {useSongMenuOpen} from "./menuOpen";

/**
 * Меню сторінки пісні (`APP-24`, `APP-26`–`APP-29`), що висить у правому
 * верхньому куті поверх пісні. Кнопка, яка його відкриває, і «назад» — у
 * нижньому барі; стан «відкрите» спільний з нею (`useSongMenuOpen`). Окрема
 * кнопка — скляна плитка (`MENU_TILE`); кнопки, що діють разом (перемикач
 * режимів), — одна плашка зі спільним фоном (`MENU_GROUP`).
 *
 *   закрито:  [📖]   ← лише поточний режим
 *
 *   відкрито: [📖]
 *             [✏️]   ← той самий перемикач, розгорнутий
 *
 *             [⋯]    ← дії з піснею (меню з підменю)
 *             [⏻]    ← кнопки режиму: пед у читанні, у редагуванні нічого
 *             [⌄⌄]   ← під педом — автоскрол гурту з кліком (лише в читанні)
 *             [⏱]    ← відлік перед автоскролом: так / ні (поки не йде)
 *
 *             [В]    ← дивлюсь очима інших — видно й при закритому меню
 *             [🖍]   ← слот: палітра / меню позначки (`SongMenuSlot`)
 *
 * Меню закривається ЛИШЕ своєю кнопкою (`APP-28`): вибір режиму, дія чи тап
 * повз нього панель не згортають — хто керує звуком, тримає її відкритою.
 */
export const SongControls = () => {
  const [open] = useSongMenuOpen();
  const canPlay = useCanPlay();

  // Вийшли з режиму читання — глушимо СВІЙ звук. Хоста не чіпаємо: він грає
  // для всього гурту, а не для цього екрана. Живе тут, а не біля кнопок
  // програвання: ті змонтовані лише у відкритому меню.
  useEffect(() => {
    if (!canPlay) DronePlayer.getInstance().stop();
  }, [canPlay]);

  return (
    <div
      // Один проміжок між усіма групами кнопок — і в рядку, і в стовпчику.
      className="fixed right-2 z-40 flex flex-col items-end gap-2"
      style={{ top: "max(0.5rem, env(safe-area-inset-top))" }}
    >
      <ModeSwitch expanded={open} />
      {open && <SongActions />}
      {open && <ModeActions />}
      <ViewingAsTile />

      <SongMenuSlot />
    </div>
  );
};

/**
 * Кнопки поточного режиму — плитки під «⋯»: у читанні пед (`PLAY-2`), під
 * ним автоскрол гурту (`SCROLL-4`) і вмикач відліку (`SCROLL-37`), у
 * редагуванні нічого.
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
    </>
  );
};
