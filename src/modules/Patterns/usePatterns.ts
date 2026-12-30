/** Бібліотека патернів для екранів: що в ній є й що з нею можна зробити. */
import { useEffect, useMemo } from "react";
import { useDispatch, useSelector } from "react-redux";
import type { AppDispatch, RootState } from "#/store";
import type { PatternInstrument } from "./domain/instruments";
import type { PatternDraft } from "./domain/pattern";
import { indexPatterns } from "./domain/recognize";
import { createPattern, loadPatterns, removePattern, renamePattern } from "./state/patternsSlice";

/** Усі патерни користувача; щоразу, як екран відкрився, — свіжі із сервера. `enabled: false` — екранові вони зараз ні до чого. */
export function usePatterns(enabled = true) {
  const dispatch = useDispatch<AppDispatch>();
  const { items, failed } = useSelector((state: RootState) => state.patterns);
  useEffect(() => {
    if (enabled) void dispatch(loadPatterns());
  }, [dispatch, enabled]);

  // Дії кидають помилку сервера: що сказати людині, вирішує екран.
  const actions = useMemo(
    () => ({
      create: (draft: PatternDraft) => dispatch(createPattern(draft)).unwrap(),
      rename: (id: number, name: string) => dispatch(renamePattern({ id, name })).unwrap(),
      remove: (id: number) => dispatch(removePattern(id)).unwrap(),
    }),
    [dispatch],
  );
  return { patterns: items, failed: failed && !items, ...actions };
}

/** Патерни одного інструмента й словник, за яким їх упізнають у тактах; `null` — у доріжки патернів немає. */
export function useInstrumentPatterns(instrument: PatternInstrument | null) {
  const { patterns: all, ...rest } = usePatterns(instrument !== null);
  const patterns = useMemo(() => all?.filter((p) => p.instrument === instrument) ?? null, [all, instrument]);
  const index = useMemo(() => indexPatterns(patterns ?? []), [patterns]);
  return { ...rest, patterns, index };
}
