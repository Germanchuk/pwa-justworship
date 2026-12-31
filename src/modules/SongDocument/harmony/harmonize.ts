/**
 * Другий голос до мелодії (`SONG-213`, ADR-0048) — чиста музика, без пісні й Yjs.
 *
 * Для кожної ноти мелодії є кілька нот-кандидатів, від терції до децими. Кожен
 * вибір коштує стільки, наскільки він незграбний, і шукаємо найдешевшу дорогу
 * через усю партію (Вітербі). Три ціни:
 *
 *   сама нота (`vertical`)  чи вона з акорду, що звучить; чи є вже в інших голосах
 *   відстань (`GAP`)        терція й кварта від мелодії — задарма, далі дорожче
 *   рух (`motion`)          тримати ноту чи йти за мелодією
 *
 * Worship — це останнє: голос стоїть на спільному звуці акордів, поки мелодія
 * проходить короткими нотами, і йде з нею терціями там, де вона справді рухається,
 * — на долях і довгих нотах. Інший стиль — інші числа тут, а не інший код.
 */

/** Акорд під нотою: звуки 0–11, перший — тоніка; `from`–`to` — скільки з ноти він звучить. */
export type ChordUnder = { pcs: readonly number[]; from: number; to: number };

/** Нота мелодії, до якої шукаємо пару. Час — тіки. */
export type LeadNote = {
  midi: number;
  from: number;
  to: number;
  /** Починається на долю. */
  strong: boolean;
  /** Перед нею подих: рух від попередньої ноти майже не важить. */
  breath: boolean;
  chords: readonly ChordUnder[];
  /** Що в цю мить співають інші голоси, крім мелодії. */
  others: readonly number[];
  /** Ноту вже вибрала людина — решта будується навколо неї. */
  fixed: number | null;
};

/** Де співає голос: вище (1) чи нижче (-1) мелодії і в якому діапазоні. */
export type Range = { side: 1 | -1; lo: number; hi: number };

const QUARTER = 96;
const mod12 = (v: number) => ((v % 12) + 12) % 12;
/** Чиста октава чи квінта між голосами (0 або 7 півтонів). */
const hollow = (interval: number) => interval === 0 || interval === 7;

/**
 * Відстань до мелодії, півтони → ціна. Децима (15, 16) — та сама терція, коли
 * мелодія високо, а голос низько. Унісон (0) — коли іншого місця в діапазоні немає.
 */
const GAP: Record<number, number> = { 0: 5, 2: 4, 3: 0, 4: 0, 5: 0.3, 6: 3, 7: 1.6, 8: 0.7, 9: 0.7, 10: 4, 12: 2.5, 14: 5, 15: 1.8, 16: 1.8 };
/** На скільки півтонів ще можна вийти за зручний діапазон, і скільки коштує кожен. */
const STRETCH = 2;
const STRETCH_COST = 1.5;

/**
 * Гама пісні — мажорна (мінор — та сама, від іншої ноти), яка найкраще вміщає
 * мелодію й акорди. Тональність у шапці каже лише ноту, без ладу, а буває й
 * помилковою, тож вона — тільки перша серед рівних.
 */
export function scaleOf(notes: readonly LeadNote[], key: number): ReadonlySet<number> {
  const weight = Array<number>(12).fill(0);
  notes.forEach((n) => {
    weight[mod12(n.midi)] += n.to - n.from;
    n.chords.forEach((c) => c.pcs.forEach((pc) => (weight[mod12(pc)] += (c.to - c.from) / 2)));
  });
  const scales = Array.from({ length: 12 }, (_, i) => [0, 2, 4, 5, 7, 9, 11].map((step) => mod12(key + i + step)));
  const score = (scale: readonly number[]) => scale.reduce((sum, pc) => sum + weight[pc], 0);
  return new Set(scales.reduce((best, s) => (score(s) > score(best) + 1e-6 ? s : best)));
}

/**
 * Акорди під нотою з вагою, разом 1. Акорд змінився, поки нота тягнеться, —
 * вона належить тому, що прийшов: саме там її дочувають.
 */
function weighed({ chords }: LeadNote): { pcs: readonly number[]; weight: number }[] {
  const weights = chords.map((c, i) => (c.to - c.from) * (i > 0 && i === chords.length - 1 && c.to - c.from >= QUARTER / 4 ? 3 : 1));
  const sum = weights.reduce((a, b) => a + b, 0);
  return chords.map(({ pcs }, i) => ({ pcs, weight: weights[i] / sum }));
}

/** Наскільки нота на слуху: довга й на долю — більше. */
const salience = ({ from, to, strong }: LeadNote) => Math.min(1.6, (to - from) / QUARTER) + (strong ? 0.5 : 0);

/** Ціна самої ноти `midi`; `held` — її тягнуть ще від попередньої. */
function vertical(midi: number, n: LeadNote, held: boolean): number {
  const pc = mod12(midi);
  const clash = weighed(n).reduce((sum, { pcs, weight }) => {
    const over = mod12(midi - pcs[0]);
    if (pcs.includes(pc)) return sum + weight * (over >= 10 ? 0.4 : 0); // септима — з акорду, але не перша на думку
    const rub = pcs.some((p) => mod12(p - pc) === 1 || mod12(pc - p) === 1);
    // Секунда й кварта від тоніки (add9, sus4) — барва worship: їх тримають з попереднього акорду, а беруть нерадо.
    const colour = over === 2 || over === 5;
    return sum + weight * ((colour ? (held ? 0.7 : 2) : 3) + (rub ? 1 : 0));
  }, 0);
  const crowded = n.others.reduce((sum, m) => sum + (m === midi ? 4 : Math.abs(m - midi) < 3 ? 2 : mod12(m) === pc ? 0.8 : 0), 0);
  return clash * (0.6 + salience(n)) + crowded;
}

/** Скільки рухів мелодії нота простояла: далі рахувати нема чого. */
const STALE = 3;

/** Ціна переходу голосу `from` → `to`, поки мелодія йде `was` → `now`; `stood` — скільки рухів мелодії він уже простояв. */
function motion(from: number, to: number, was: LeadNote, now: LeadNote, stood: number): number {
  const lead = now.midi - was.midi;
  const step = to - from;
  const size = Math.abs(step);
  const reach = size === 0 ? 0 : size <= 2 ? 0.35 : size <= 4 ? 0.9 : size === 5 ? 1.6 : size * 0.7;
  if (now.breath) return reach * 0.3;
  if (!lead) return reach + (step ? 1 : 0); // мелодія стоїть — стояти й голосу
  // Мелодія проходить повз — голос стоїть. Справді рушила — йде з нею, а застоявся — тим паче.
  if (!step) return salience(now) * 0.35 + (stood >= STALE ? 0.7 : 0);
  const [before, after] = [mod12(Math.abs(from - was.midi)), mod12(Math.abs(to - now.midi))];
  const parallel = before === after ? (hollow(after) ? 2.5 : after === 5 ? 0.6 : 0) : 0; // порожні паралелі
  const together = Math.sign(step) === Math.sign(lead) && [3, 4, 8, 9].includes(after) ? 0.45 * salience(now) : 0;
  return reach + parallel - together;
}

/** Місця по свій бік мелодії немає — голос бере звук акорду деінде: стільки це коштує й стільки кожен півтон від мелодії. */
const ELSEWHERE = 5;
const ELSEWHERE_STEP = 0.3;

/** Ноти, якими голос може заспівати `n`, з ціною за місце; хоч одна є завжди. */
function candidates(n: LeadNote, scale: ReadonlySet<number>, { side, lo, hi }: Range): { midi: number; cost: number }[] {
  if (n.fixed !== null) return [{ midi: n.fixed, cost: 0 }];
  const past = (midi: number) => Math.max(0, lo - midi, midi - hi);
  // Незручну відстань на короткій ноті не встигають почути — заради неї зі спільного звуку не сходять.
  const brief = Math.min(1, 0.3 + (n.to - n.from) / QUARTER);
  const beside = Object.entries(GAP).flatMap(([gap, cost]) => {
    const midi = n.midi + side * Number(gap);
    const sounds = scale.has(mod12(midi)) || (n.chords.length > 0 && n.chords.every((c) => c.pcs.includes(mod12(midi))));
    return sounds && past(midi) <= STRETCH ? [{ midi, cost: cost * brief + past(midi) * STRETCH_COST }] : [];
  });
  if (beside.some(({ midi }) => !past(midi) && midi !== n.midi)) return beside;
  const tones = n.chords[n.chords.length - 1]?.pcs ?? [...scale];
  const inRange = Array.from({ length: hi - lo + 1 }, (_, i) => lo + i).filter((midi) => tones.includes(mod12(midi)));
  return [...beside, ...inRange.map((midi) => ({ midi, cost: ELSEWHERE + Math.abs(midi - n.midi) * ELSEWHERE_STEP }))];
}

/** Другий голос до `notes` — по ноті на кожну. */
export function harmonize(notes: readonly LeadNote[], scale: ReadonlySet<number>, range: Range): number[] {
  type Path = { midi: number; stood: number; cost: number; prev: Path | null };
  let paths: Path[] = [];
  notes.forEach((n, i) => {
    const was = notes[i - 1];
    const next = new Map<string, Path>();
    const offer = (p: Path) => {
      const key = `${p.midi}:${p.stood}`;
      const known = next.get(key);
      if (!known || p.cost < known.cost) next.set(key, p);
    };
    for (const { midi, cost } of candidates(n, scale, range)) {
      if (!i) offer({ midi, stood: 0, cost: cost + vertical(midi, n, false), prev: null });
      for (const prev of paths) {
        const held = prev.midi === midi;
        const stood = !held || n.breath ? 0 : Math.min(STALE, prev.stood + (n.midi === was.midi ? 0 : 1));
        offer({ midi, stood, cost: prev.cost + cost + vertical(midi, n, held) + motion(prev.midi, midi, was, n, prev.stood), prev });
      }
    }
    paths = [...next.values()];
  });
  const out: number[] = [];
  for (let path = paths.length ? paths.reduce((best, p) => (p.cost < best.cost ? p : best)) : null; path; path = path.prev) out.unshift(path.midi);
  return out;
}

/** Скільки нот партії вийшло незручно: поза діапазоном голосу, разом з мелодією чи по інший бік від неї. */
export type Misfits = { high: number; low: number; unison: number; across: number };

export function misfits(notes: readonly LeadNote[], sung: readonly number[], { side, lo, hi }: Range): Misfits {
  const count = (test: (midi: number, lead: number) => boolean) => notes.filter((n, i) => n.fixed === null && test(sung[i], n.midi)).length;
  return {
    high: count((midi) => midi > hi),
    low: count((midi) => midi < lo),
    unison: count((midi, lead) => midi === lead),
    across: count((midi, lead) => Math.sign(midi - lead) === -side),
  };
}
