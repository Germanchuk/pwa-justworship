/**
 * Запис ритму вокалу тапами (`SONG-203`): грають акорди, а людина тапає
 * склади — кожен стає там, де в цю мить була голка.
 *
 *   ●  → [такт відліку] → тап  тап    тап → ■ → у пісню, одним кроком скасування
 *
 * Доки йде запис, настукане — лише чернетка на цьому екрані. Рядки, між якими
 * рухаються склади, обмінюються акордами (`SONG-197`), а програвач веде голку за
 * рядками, якими вони були на старті: правити їх під ним не можна. Пишеться все
 * разом, щойно програвання скінчилось, — ■, кінець пісні чи вихід з редактора.
 */
import { useEffect, useRef, useState } from "react";
import { placeTaps, undoable, type Song, type Tap } from "../../model";
import { lanePlayer } from "../../playback/player";

export function useTake(song: Song) {
  /** Настукане; `null` — запису немає. */
  const [taps, setTaps] = useState<readonly Tap[] | null>(null);
  const save = useRef(() => {});
  save.current = () => {
    if (!taps) return;
    save.current = () => {}; // до наступного показу `taps` ще старі, а кінець запису буває двічі поспіль
    setTaps(null);
    if (taps.length) undoable(song, () => placeTaps(song, taps));
  };
  useEffect(() => {
    const off = lanePlayer.listen(() => lanePlayer.getState() === "idle" && save.current());
    return () => {
      off();
      save.current();
    };
  }, []);

  return {
    taps,
    setTaps,
    start: (options: Parameters<typeof lanePlayer.start>[0]) => {
      lanePlayer.start(options).catch((error) => {
        console.error("vocal take", error);
        setTaps(null);
      });
      setTaps([]);
    },
    stop: () => {
      lanePlayer.stop();
      save.current(); // програвання ще не почалось — про його кінець ніхто не скаже
    },
  };
}
