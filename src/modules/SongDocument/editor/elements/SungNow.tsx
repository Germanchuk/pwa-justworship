/**
 * Склад, який зараз співає програвач вокалу, — в Аркуші, кольором його ноти, а
 * без неї — сірим (`PLAY-70`).
 */
import { sungLines, syllableOf, type Song } from "../../model";
import { useVoiceNow } from "../../playback/voiceNow";
import { noteColor } from "../vocal/pitch";
import { Highlight } from "./Highlight";

/** `shown` — слова рядка пісні `ln` від символу до символу, як їх показано. */
export function SungNow({ song, ln, shown }: { song: Song; ln: number; shown: (from: number, to?: number) => string }) {
  const voice = useVoiceNow();
  const sung = voice && sungLines(song)[ln]?.steps.find((s) => s.key === syllableOf(voice.key));
  if (!sung) return null;
  return <Highlight data-sung-now="" text={[shown(0, sung.from), shown(sung.from, sung.to), shown(sung.to)]} fill={noteColor(voice.midi)} />;
}
