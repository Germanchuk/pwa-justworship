/**
 * Акорд на грифі — ліва рука гітариста (`SONG-211`, ADR-0047). Аплікатур у
 * таблиці немає: рука шукається за звуками акорду, тож є й для `F#m7b5/E`.
 *
 *   C  x32010    G  320003    D/F#  200232    Bm  x24432
 *
 *  - бас акорду (чи слеш-бас) — найнижча струна, що звучить; нижчі мовчать;
 *  - чотири пальці в межах чотирьох ладів, баре — один палець;
 *  - ближче до голівки, менше пальців і менше глухих струн — краще.
 */
import { chordPitches, soundName } from "./chordPitches";

/** Відкриті струни (MIDI) згори донизу, як рядки табів: e B G D A E. */
export const OPEN_STRINGS = [64, 59, 55, 50, 45, 40] as const;

export type GuitarChord = {
  /** Лад кожної струни (e…E) в ударі; `null` — струна мовчить. */
  frets: readonly (number | null)[];
  /** Лад щипка кожної струни: де в ударі мовчить — найближчий звук акорду, тож перебір звучить на будь-якій. */
  plucks: readonly number[];
};

const STRINGS = OPEN_STRINGS.length;
/** Рука тягнеться на стільки ладів… */
const REACH = 4;
/** …і стоїть не вище: лад — одна цифра, семпли не розтягуються. */
const TOP_FRET = 9;
const FIFTH = 7;

const mod12 = (v: number) => ((v % 12) + 12) % 12;

const isHeld = (f: number | null): f is number => !!f;
const sum = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0);

/** Скільки пальців тримає `frets`. Баре на найнижчому ладі — один палець, але відкритих струн під ним і тонших за нього немає. */
function grip(frets: readonly (number | null)[]): { fingers: number; barre: boolean } {
  const held = frets.filter(isHeld);
  const low = Math.min(...held);
  const [first, last] = [frets.indexOf(low), frets.lastIndexOf(low)];
  const barre = first < last && !frets.slice(0, last).includes(0);
  return { fingers: barre ? held.length - held.filter((f) => f === low).length + 1 : held.length, barre };
}

/**
 * Наскільки рука незручна й неповна: менше — краще. Ваги підібрані перебором
 * під аплікатури, якими акорди справді беруть (`guitarChord.test.ts`).
 */
function cost(frets: readonly (number | null)[], pcs: readonly number[]): number {
  const held = frets.filter(isHeld);
  const [low, high] = held.length ? [Math.min(...held), Math.max(...held)] : [0, 0];
  const muted = frets.filter((f) => f === null).length;
  const sounds = frets.flatMap((f, string) => (f === null ? [] : [{ f, midi: OPEN_STRINGS[string] + f }])).reverse();
  const [bass, next] = sounds;
  const { fingers, barre } = grip(frets);
  const inner = frets.slice(frets.findIndex(isHeld), frets.length - [...frets].reverse().findIndex(isHeld));
  const missing = pcs.filter((pc) => !sounds.some((s) => mod12(s.midi) === pc));
  return sum([
    ...missing.map((pc) => (pcs.length > 3 && mod12(pc - pcs[0]) === FIFTH ? 1 : 12)), // без квінти септакорд ще той самий, без решти — вже інший акорд
    muted * 1.5 + (muted > 2 ? 3 : 0),
    fingers * 0.4 + (barre ? 1 : 0),
    low * 0.6,
    high - low > 2 ? 5 : high - low,
    held.length && inner.includes(0) ? 1.5 : 0, // відкрита струна між затиснутими
    low > 2 && frets.includes(0) ? 2 : 0, // відкриті струни під рукою, що стоїть вище
    next.f && bass.f - next.f > 1 ? 1 : 0, // мізинець на басі тягнеться назад
    next.midi - bass.midi < 3 ? 1.5 : next.midi - bass.midi === 5 ? 1.2 : 0, // секунда внизу гуде, а кварта звучить іншим басом
  ]);
}

function search(pcs: readonly number[], bass: number): (number | null)[] | null {
  let best: { frets: (number | null)[]; cost: number } | null = null;
  /** Знизу догори: `string` — наступна тонша струна; усі тонші за бас (`low` — його висота) звучать, і вище за нього. */
  const climb = (string: number, frets: (number | null)[], from: number, low: number | null) => {
    // Акорд із двох звуків (`G5`) бере й сама трійка нижніх струн.
    if (string < 0 || (pcs.length < 3 && frets.filter((f) => f !== null).length === 3)) {
      const own = grip(frets).fingers > 4 ? Infinity : cost(frets, pcs);
      if (own < (best?.cost ?? Infinity)) best = { frets: [...frets], cost: own };
    }
    if (string < 0) return;
    for (const fret of [0, ...Array.from({ length: REACH }, (_, i) => from + i)]) {
      const midi = OPEN_STRINGS[string] + fret;
      if (low === null ? mod12(midi) !== bass : midi <= low || !pcs.includes(mod12(midi))) continue;
      frets[string] = fret;
      climb(string - 1, frets, from, low ?? midi);
      frets[string] = null;
    }
    if (low === null && string > 2) climb(string - 1, frets, from, null); // бас вище — ця струна мовчить
  };
  for (let from = 1; from + REACH - 1 <= TOP_FRET; from++) climb(STRINGS - 1, Array<number | null>(STRINGS).fill(null), from, null);
  return (best as { frets: (number | null)[] } | null)?.frets ?? null;
}

/** Лад щипка струни, що в ударі мовчить: звук акорду — відкритою струною чи якнайближче до руки. */
function pluck(string: number, frets: readonly (number | null)[], pcs: readonly number[]): number {
  const held = frets.filter(isHeld);
  const [low, high] = held.length ? [Math.min(...held), Math.max(...held)] : [0, 0];
  const far = (f: number) => (f === 0 ? 0 : Math.max(low - f, f - high, 0));
  return Array.from({ length: TOP_FRET + 1 }, (_, f) => f)
    .filter((f) => pcs.includes(mod12(OPEN_STRINGS[string] + f)))
    .reduce((a, b) => (far(b) < far(a) ? b : a));
}

const known = new Map<string, GuitarChord | null>();

/** Рука для акорду `name`; не акорд — `null`. */
export function guitarChord(name: string): GuitarChord | null {
  const was = known.get(name);
  if (was !== undefined) return was;
  const chord = chordPitches(soundName(name));
  const pcs = chord ? [...new Set(chord.pcs)] : [];
  const frets = chord && search(pcs, chord.bass);
  const hand = frets && { frets, plucks: frets.map((f, string) => f ?? pluck(string, frets, pcs)) };
  known.set(name, hand);
  return hand;
}
