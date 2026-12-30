/**
 * Патерни користувача в редакторі доріжки (`PAT-2`…`PAT-5`) — місток між
 * тактами пісні й бібліотекою (`modules/Patterns`): підписи впізнаних тактів,
 * патерн як копія тактів для вставки, виділені такти як новий патерн.
 */
import { useMemo } from "react";
import type { PatternInstrument } from "#modules/Patterns/domain/instruments";
import { draftFrom, type Pattern, type SongBar } from "#modules/Patterns/domain/pattern";
import { barKey, matchLabel, recognize, samePattern } from "#modules/Patterns/domain/recognize";
import { useInstrumentPatterns } from "#modules/Patterns/usePatterns";
import { staffBarTicks, type BarClip, type StaffColumn } from "../../model";

type Bar = { ticks: number; columns: readonly StaffColumn[] };
const songBar = (b: Bar): SongBar => ({ ticks: b.ticks, notes: b.columns.flatMap((c) => c.notes.map((n) => ({ time: c.time, line: n.line, value: n.value }))) });

/**
 * `instrument: null` — у доріжки цього виду патернів немає, і відповідь — `null`.
 * `revision` — що міняється разом з тактами: курсор і виділення патернів не
 * перераховують.
 */
export function usePatternBars(instrument: PatternInstrument | null, timeSignature: string, bars: readonly Bar[], revision: string) {
  const { patterns, failed, index, create } = useInstrumentPatterns(instrument);
  const barTicks = staffBarTicks(timeSignature);
  const labels = useMemo(
    () => (instrument && index.size ? recognize(index, bars.map((b) => barKey(instrument, songBar(b)))).map((m) => m && matchLabel(m)) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `bars` щоразу новий масив, а вміст їхній — за `revision`
    [index, instrument, revision],
  );
  if (!instrument) return null;
  return {
    patterns,
    failed,
    barTicks,
    /** Підпис патерна над кожним тактом; не впізнано — порожньо. */
    labels,
    clipsOf: (p: Pattern): BarClip[] => p.bars.map((b) => ({ kind: instrument, ticks: barTicks, notes: b.notes.map((n) => ({ ...n })), rests: [] })),
    /** Такти як новий патерн; `same` — такий у бібліотеці вже є. */
    draftOf: (from: readonly Bar[]) => {
      const source = draftFrom(instrument, timeSignature, barTicks, from.map(songBar));
      return { source, same: "problem" in source ? null : samePattern(index, source) };
    },
    create,
  };
}
