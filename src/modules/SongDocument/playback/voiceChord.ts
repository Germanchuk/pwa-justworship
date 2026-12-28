/**
 * Акорд так, як його бере піаніст двома руками:
 *
 *     A2 F#3 …    ліва — бас октавою, низько
 *     A3 D4 F#4   права — тісне обернення біля середини клавіатури
 *
 *  - права рука йде від акорду до акорду найкоротшим шляхом, передусім верхнім
 *    голосом — його й чути як мелодію, — і не сповзає з середини клавіатури;
 *  - руки не налазять одна на одну, півтон поруч у правій — лише як нікуди дітись;
 *  - що веде бас, права не повторює: `D/F#` — це F# зліва й `A D A` справа, а
 *    септакорд — без тоніки. У широкому акорді (`C9`) зайва й квінта.
 */

/** Акорд звуками: 0–11, перший — тоніка; `bass` — вона ж або слеш-бас. */
export type ChordTones = { pcs: readonly number[]; bass: number };
/** MIDI-ноти рук, за зростанням. */
export type Hands = { left: number[]; right: number[] };

/** Нижня нота баса — A1…G#2: октавою вище її чути й з динаміка телефона. */
const BASS_LOW = 33;
/** Нижче G3 тісний акорд гуде. */
const RIGHT_LOW = 55;
/** Середина правої руки (≈ E4), куди вона тяжіє. */
const RIGHT_CENTER = 64;
/** Вище E5 верх уже дзвенить над голосом. */
const RIGHT_TOP = 76;
/** Найменше між руками — мала терція. */
const HANDS_GAP = 3;

const THIRDS = [3, 4];
const FIFTH = 7;

const mod12 = (v: number) => ((v % 12) + 12) % 12;
const sum = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0);

/** Які звуки бере права рука. */
function rightTones({ pcs, bass }: ChordTones): number[] {
  const all = [...new Set(pcs.map(mod12))];
  const over = (pc: number) => mod12(pc - all[0]);
  const bassOver = over(bass);
  let tones = all.length > 3 || THIRDS.includes(bassOver) ? all.filter((pc) => pc !== mod12(bass)) : all;
  if (tones.length > 3) tones = tones.filter((pc) => over(pc) !== FIFTH);
  return tones.sort((a, b) => a - b);
}

/** Тісні обернення `tones`, що починаються не нижче `low`, — по одному з кожного звука в двох октавах. */
function inversions(tones: readonly number[], low: number): number[][] {
  return tones.flatMap((first, k) => {
    const start = low + mod12(first - low);
    const notes = tones.map((_, i) => start + mod12(tones[(k + i) % tones.length] - first));
    if (notes.length < 3) notes.push(start + 12); // двох нот правій замало: нижня — ще й октавою
    return [notes, notes.map((n) => n + 12)];
  });
}

/** Скільки півтонів до найближчої ноти іншого акорду, сумою. */
const reach = (from: readonly number[], to: readonly number[]) => sum(from.map((n) => Math.min(...to.map((m) => Math.abs(n - m)))));

/** Наскільки незручно взяти праву `right` після `prev`: менше — краще. */
function cost(right: readonly number[], left: readonly number[], prev: Hands | null): number {
  const top = right[right.length - 1];
  const stretch =
    Math.abs(sum(right) / right.length - RIGHT_CENTER) + // не сповзати
    Math.max(0, top - RIGHT_TOP) * 4 +
    right.filter((n, i) => n - right[i - 1] === 1).length * 4;
  if (!prev) return stretch;
  const steps = right.map((n, i) => Math.sign(n - (prev.right[i] ?? n)));
  const bassStep = Math.sign(left[0] - prev.left[0]);
  // Обидві руки цілком в один бік — паралельні октави; піаніст веде праву назустріч басу.
  const parallel = bassStep !== 0 && steps.every((s) => s === bassStep) ? 3 : 0;
  return stretch + reach(right, prev.right) + reach(prev.right, right) + Math.abs(top - prev.right[prev.right.length - 1]) + parallel;
}

/** Руки для акорду `chord` після `prev` (`null` — акорд перший). */
export function voiceChord(chord: ChordTones, prev: Hands | null): Hands {
  const low = BASS_LOW + mod12(chord.bass - BASS_LOW);
  const left = [low, low + 12];
  const options = inversions(rightTones(chord), Math.max(RIGHT_LOW, left[1] + HANDS_GAP));
  const right = options.map((notes) => ({ notes, cost: cost(notes, left, prev) })).reduce((a, b) => (b.cost < a.cost ? b : a)).notes;
  return { left, right };
}
