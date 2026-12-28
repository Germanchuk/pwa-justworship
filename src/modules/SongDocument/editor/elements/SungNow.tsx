/**
 * Склад, який зараз співає програвач вокалу, — в Аркуші, кольором його ноти, а
 * без неї — сірим (`PLAY-70`). Як і риски акордів (`ChordGuides`), це той самий текст, невидимий,
 * поверх справжнього: він переноситься там само, тож місця складу міряти не
 * треба, а тексту Slate підсвітка не чіпає — друкувати можна й тоді, коли грає.
 * Фарба множиться на папір: літери й підсвітку примітки під нею видно.
 */
import { sungLines, syllableOf, withoutPads, type Song } from "../../model";
import { useVoiceNow } from "../../playback/voiceNow";
import { noteColor } from "../vocal/pitch";
import { Ghost } from "./Ghost";
import { FILL_LINE } from "./sheetFont";

/** `text` — слова рядка пісні `ln`; `noPads` — вирівнювання в них сховано (`DISP-13`). */
export function SungNow({ song, ln, text, noPads }: { song: Song; ln: number; text: string; noPads: boolean }) {
  const voice = useVoiceNow();
  const sung = voice && sungLines(song)[ln]?.steps.find((s) => s.key === syllableOf(voice.key));
  if (!sung) return null;
  const shown = (from: number, to: number) => (noPads ? withoutPads(text, from, to) : text.slice(from, to));
  return (
    <div aria-hidden contentEditable={false} data-sung-now="" className="pointer-events-none absolute inset-0 text-transparent mix-blend-multiply select-none">
      <Ghost text={shown(0, sung.from)} />
      <span className="rounded-[4px] box-decoration-clone" style={{ background: noteColor(voice.midi), paddingBlock: FILL_LINE }}>
        <Ghost text={shown(sung.from, sung.to)} />
      </span>
      <Ghost text={shown(sung.to, text.length)} />
    </div>
  );
}
