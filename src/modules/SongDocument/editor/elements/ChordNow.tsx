/**
 * Акорд, на якому людина зараз у редакторі кахона чи табів, і склади під ним
 * (`SONG-205`) — у віконці над тактами, а поки грає — на всіх Аркушах екрана.
 */
import { usePane } from "../../views/pane";
import { useMomentIn } from "../../views/moment";
import { CURSOR } from "../staff/shared";
import { Highlight } from "./Highlight";

/** `row` — рядок акордів чи слів рядка пісні `ln`; `shown` — його текст від символу до символу, як його показано. */
export function ChordNow({ ln, row, shown }: { ln: number; row: "chords" | "words"; shown: (from: number, to?: number) => string }) {
  const at = useMomentIn(ln, !!usePane()?.companion)?.[row];
  return at ? <Highlight data-chord-now="" text={[shown(0, at[0]), shown(...at), shown(at[1])]} fill={CURSOR} /> : null;
}
