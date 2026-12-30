/**
 * Упізнати патерни в тактах пісні (`PAT-4`). Такт стає рядком-відбитком, а
 * бібліотека — словником «відбиток першого такту → патерни», тож кожен такт
 * пісні шукає себе одним звертанням, скільки б патернів не було.
 */
import { staffBarTicks } from "#modules/SongDocument/model/staff";
import { INSTRUMENTS, type PatternInstrument } from "./instruments";
import type { Pattern, SongBar } from "./pattern";

/** Однаково звучать — однаковий відбиток. */
export function barKey(instrument: PatternInstrument, { ticks, notes }: SongBar): string {
  return `${ticks}|${INSTRUMENTS[instrument]
    .normalize(notes)
    .map((n) => `${n.time}/${n.line}:${n.value}`)
    .join(" ")}`;
}

/** Відбитки всіх тактів патерна. */
export const patternKeys = (p: Omit<Pattern, "id" | "name">) => {
  const ticks = staffBarTicks(p.timeSignature);
  return p.bars.map((b) => barKey(p.instrument, { ticks, notes: b.notes }));
};

type Entry = { pattern: Pattern; keys: readonly string[] };
/** Відбиток першого такту → патерни, що з нього починаються: довші першими, серед рівних — старіші. */
export type PatternIndex = ReadonlyMap<string, readonly Entry[]>;

export function indexPatterns(patterns: readonly Pattern[]): PatternIndex {
  const index = new Map<string, Entry[]>();
  for (const pattern of patterns) {
    const keys = patternKeys(pattern);
    const same = index.get(keys[0]);
    if (same) same.push({ pattern, keys });
    else index.set(keys[0], [{ pattern, keys }]);
  }
  index.forEach((entries) => entries.sort((a, b) => b.keys.length - a.keys.length));
  return index;
}

/** Патерн у такті: `bar` — котрий це його такт (з 0). */
export type PatternMatch = { pattern: Pattern; bar: number };

/**
 * Патерн кожного такту; не впізнано — `null`. Зліва направо, довший патерн
 * переважає коротший, такт належить лише одному.
 */
export function recognize(index: PatternIndex, keys: readonly string[]): (PatternMatch | null)[] {
  const out: (PatternMatch | null)[] = keys.map(() => null);
  for (let i = 0; i < keys.length; ) {
    const hit = index.get(keys[i])?.find((e) => e.keys.every((key, k) => keys[i + k] === key));
    if (!hit) {
      i++;
      continue;
    }
    hit.keys.forEach((_, bar) => (out[i + bar] = { pattern: hit.pattern, bar }));
    i += hit.keys.length;
  }
  return out;
}

/** Патерн, що звучить так само, як `draft` (такт у такт), — у бібліотеці вже є. */
export function samePattern(index: PatternIndex, draft: Omit<Pattern, "id" | "name">): Pattern | null {
  const keys = patternKeys(draft);
  return index.get(keys[0])?.find((e) => e.keys.length === keys.length && e.keys.every((key, k) => key === keys[k]))?.pattern ?? null;
}

/** Підпис над тактом (`PAT-5`): «Бочка 4», у патерна на кілька тактів — ще й котрий: «Збивка · 1/2». */
export const matchLabel = ({ pattern, bar }: PatternMatch) => (pattern.bars.length > 1 ? `${pattern.name} · ${bar + 1}/${pattern.bars.length}` : pattern.name);
