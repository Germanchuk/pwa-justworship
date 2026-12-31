/**
 * Виділені склади вокалу й скопійована партія (`SONG-215`): дотик до назви
 * частини виділяє її всю, довгий тап (Shift + клік) — один склад, а наступний
 * дотик — усе до нього. Межі — ключами складів, тож чужі правки їх не зсувають.
 *
 * Скопійоване — одне на застосунок: його вставляють і в інший голос, і після
 * того, як редактор закрили й відкрили знову.
 */
import { useState, useSyncExternalStore } from "react";
import { clipSize, copyVocal, layout, lineStarts, partsOf, pasteVocal, syllableOf, undoable, type Song, type VocalClip, type VocalStep, type VocalSteps } from "../../model";

let clip: VocalClip | null = null;
const listeners = new Set<() => void>();
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => void listeners.delete(fn);
};
const keep = (next: VocalClip | null) => {
  clip = next;
  listeners.forEach((fn) => fn());
};

/** Крайні склади виділення: `a` — з якого почали. */
type Ends = { a: string; b: string };

/** `steps` — доріжка, `lines` — її кроки за рядками. */
export function useVocalZone(song: Song, steps: VocalSteps | null, lines: readonly (readonly VocalStep[])[]) {
  const [ends, setEnds] = useState<Ends | null>(null);
  const copied = useSyncExternalStore(subscribe, () => clip);
  const parts = partsOf(song);
  const syllables = lines.flat().filter((s) => !s.extra);
  const at = ends && [ends.a, ends.b].map((key) => syllables.findIndex((s) => s.key === key));
  // Крайній склад зник (його об'єднали з сусіднім) — виділення вже немає.
  const picked = at && !at.includes(-1) ? syllables.slice(Math.min(...at), Math.max(...at) + 1) : [];

  const ofPart = (part: number) => syllables.filter((s) => parts[s.ln] === part);
  /** Частина, яку виділено всю. */
  const whole = picked.length > 0 && parts[picked[0].ln] === parts[picked[picked.length - 1].ln] && ofPart(parts[picked[0].ln]).length === picked.length ? parts[picked[0].ln] : null;
  const starts = lineStarts(song);

  return {
    zone: picked.length
      ? {
          first: picked[0].key,
          count: picked.length,
          /** Назва частини, якщо виділено її всю: «/Приспів:» → «Приспів». */
          name: whole ? layout(song)[parts.indexOf(whole)].words.replace(/^\/\s*|[\s:]+$/g, "") || null : null,
          from: starts[picked[0].ln] + picked[0].from,
          to: Math.max(...picked.map((s) => starts[s.ln] + s.to)),
        }
      : null,
    /** Скільки складів скопійовано; 0 — нічого. */
    copied: copied ? clipSize(copied) : 0,
    /** Виділити частину цілком; уже виділено — зняти. */
    togglePart: (part: number) => {
      const own = ofPart(part);
      setEnds(whole === part || !own.length ? null : { a: own[0].key, b: own[own.length - 1].key });
    },
    /** Виділити склад `key` — початок нового виділення. */
    begin: (key: string) => setEnds({ a: syllableOf(key), b: syllableOf(key) }),
    /** Виділити від початку виділення, а без нього — від складу `from`, до складу `key`; дотик до єдиного виділеного — зняти. */
    extend: (key: string, from: string | null) => {
      const b = syllableOf(key);
      const a = picked.length ? ends!.a : from ? syllableOf(from) : b;
      setEnds(picked.length === 1 && a === b ? null : { a, b });
    },
    clear: () => setEnds(null),
    copy: () => {
      if (!steps || !picked.length) return;
      keep(copyVocal(steps, new Set(picked.map((s) => s.key))));
      setEnds(null);
    },
    /** Вставити від складу `key` одним кроком undo; повертає перший вставлений — вставляти нікуди, то `null`. */
    paste: (key: string): string | null => {
      if (!steps || !clip) return null;
      const from = clip;
      let first: string | null = null;
      undoable(song, () => (first = pasteVocal(steps, from, key)));
      setEnds(null);
      return first;
    },
    /** Забути скопійоване. */
    forget: () => keep(null),
  };
}

/** «1 склад», «3 склади», «24 склади», «5 складів». */
export function syllablesWord(n: number) {
  const [d, h] = [n % 10, n % 100];
  return `${n} ${d === 1 && h !== 11 ? "склад" : d >= 2 && d <= 4 && (h < 12 || h > 14) ? "склади" : "складів"}`;
}
