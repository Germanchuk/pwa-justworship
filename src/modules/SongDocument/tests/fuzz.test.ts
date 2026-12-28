/**
 * Випадкові правки двох учасників через видимі дерева — перевірка мідлвера.
 * Після кожної дії видиме дерево кожного має точно збігатися з проєкцією
 * його моделі (як після перезапуску), а після зустрічі мережі моделі однакові.
 * Зерно в назві тесту — щоб відтворити падіння.
 */
import { describe, expect, it } from "vitest";
import { Editor, Node, Point, Transforms } from "slate";
import { createLaneView, LaneDisplay, LaneView } from "../bridge/laneView";
import { markLine, movedSyllable, placeSungLine, readMeta, resetSungTime, songBars, stretchedSyllable, sungLines, sungTimeMap, sungTimes, textLines, toggleBorder, undoable, type Song } from "../model";
import { transposeSong } from "../editor/header/transposeSong";
import { ALL, CHORDS, doc, NONE, setup, shown, WORDS, deleteSelection } from "./testKit";

const SONG = [
  { words: "/Куплет" },
  { words: "Ти святий, Господь", chords: "Am F       C   G" },
  { words: "Твоє світло серед ночі", chords: "F    C      G     Am" },
  { words: "" },
  { words: "Алилуя", chords: "F G" },
];
/** Те саме з тактами: слова вужчі й ширші за акорди, такт крізь кінець рядка, рядок без тактів. */
const TIMED = [
  { words: "/Куплет" },
  { words: "Ти свя__тий, Господь", chords: "| Am F | C . . G |" },
  { words: "Твоє світло   серед ночі", chords: "F|C . G|Am . ." },
  { words: "   Осанна", chords: ". G  |" },
  { words: "Алилуя", chords: "F G" },
  { words: "Твоя благодать навіки зі мною", chords: "| G | D/F# Em |" },
];
const DISPLAYS = [ALL, ALL, WORDS, CHORDS, NONE];
const TEXTS = ["а", "Ми ", "/", "Am ", "x", "  ", "/Міст"];
const PASTES = ["рядок\nще рядок", "\n", "Dm\nC", "/Приспів\n"];

/** Детермінований генератор (mulberry32). */
function rng(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randomPoint(h: LaneView, r: () => number): Point | null {
  const lanes = Array.from(Node.texts(h.view));
  if (!lanes.length) return null;
  const [text, path] = lanes[Math.floor(r() * lanes.length)];
  return { path, offset: Math.floor(r() * (text.text.length + 1)) };
}

const clipboard = (text: string) => ({ getData: (t: string) => (t === "text/plain" ? text : "") }) as DataTransfer;

function act(h: LaneView, r: () => number, withUndo: boolean) {
  const anchor = randomPoint(h, r);
  if (!anchor) return "нічого";
  const pick = <T,>(xs: T[]) => xs[Math.floor(r() * xs.length)];
  const roll = r();
  Transforms.select(h.view, anchor);
  if (roll < 0.3) {
    const text = pick(TEXTS);
    Editor.insertText(h.view, text);
    return `друк «${text}» @${JSON.stringify(anchor)}`;
  }
  if (roll < 0.45) {
    Editor.insertBreak(h.view);
    return `Enter @${JSON.stringify(anchor)}`;
  }
  if (roll < 0.6) {
    Editor.deleteBackward(h.view);
    return `Backspace @${JSON.stringify(anchor)}`;
  }
  if (roll < 0.68) {
    Editor.deleteForward(h.view);
    return `Delete @${JSON.stringify(anchor)}`;
  }
  if (roll < 0.8) {
    const focus = randomPoint(h, r)!;
    Transforms.select(h.view, { anchor, focus });
    deleteSelection(h);
    return `стерти ${JSON.stringify(anchor)}…${JSON.stringify(focus)}`;
  }
  if (roll < 0.86) {
    const text = pick(PASTES);
    h.view.insertData(clipboard(text));
    return `вставка ${JSON.stringify(text)} @${JSON.stringify(anchor)}`;
  }
  if (!withUndo) return "нічого";
  const history = h.view as unknown as { undo: () => void; redo: () => void };
  if (roll < 0.93) {
    history.undo();
    return "undo";
  }
  history.redo();
  return "redo";
}

/** Поділити чи об'єднати склади випадкового слова, зрідка — закріпити поділ рядка (`model/sung.ts`). */
function divide(song: Song, r: () => number) {
  if (r() < 0.1) {
    const ln = Math.floor(r() * sungLines(song).length);
    undoable(song, () => markLine(song, ln));
    return `закріпити ${ln}`;
  }
  const gaps = sungLines(song).flatMap((l, ln) => l.list.flatMap((w) => w.cells.slice(1).map((c) => ({ ln, at: c.at }))));
  if (!gaps.length) return "нічого";
  const { ln, at } = gaps[Math.floor(r() * gaps.length)];
  undoable(song, () => void toggleBorder(song, ln, at));
  return `межа складу ${ln}:${at}`;
}

/** Акорди й склади від початку пісні: межа рядків, яку рухає перший склад (`SONG-197`), часу не міняє. */
function inSong(song: Song) {
  const bars = songBars(song, readMeta(song.doc).timeSignature);
  const start = (ln: number) => bars.slice(0, ln).reduce((sum, b) => sum + b.ticks, 0);
  return {
    start,
    chords: bars.flatMap((b, ln) => b.blocks.filter((x) => !x.tail).map((x) => `${x.name}@${start(ln) + x.from}`)),
    sung: new Map(sungTimes(song).flatMap((line, ln) => line.map((s) => [s.key, [start(ln) + s.from, start(ln) + s.to]]))),
  };
}

/**
 * Зсунути, розтягнути випадковий склад чи скинути час рядка: пораховане до
 * запису читається з пісні тим самим (`SONG-192`, `SONG-196`), а решта пісні
 * звучить, де й звучала.
 */
function retime(song: Song, r: () => number) {
  const steps = sungTimes(song).flat();
  if (!steps.length) return "нічого";
  const { ln, key, from, to } = steps[Math.floor(r() * steps.length)];
  const [by, roll] = [[192, 96, 36, 12][Math.floor(r() * 4)] * (r() < 0.6 ? 1 : -1), r()];
  if (roll < 0.1) {
    undoable(song, () => resetSungTime(song, ln));
    return `скинути час ${ln}`;
  }
  const name = `${roll < 0.75 ? "рух" : "довжина"} ${ln}:${key} ${by}`;
  const next = roll < 0.75 ? movedSyllable(song, ln, key, from + by) : stretchedSyllable(song, ln, key, to + by);
  if (!next) return `${name} — нікуди`;
  const was = inSong(song);
  const want = new Map(was.sung);
  next.forEach((s) => want.set(s.key, [was.start(ln) + s.from, was.start(ln) + s.to]));
  undoable(song, () => placeSungLine(song, ln, next));
  const now = inSong(song);
  expect(now.chords, name).toEqual(was.chords);
  expect(now.sung, name).toEqual(want);
  return name;
}

/** Змінити тональність: кожен акорд лишається над своєю літерою, а записаний час — той самий (`KEY-23`). */
function transpose(song: Song, r: () => number) {
  const { key } = readMeta(song.doc);
  const to = ["C", "Csharp", "D", "Fsharp", "A", "Asharp"][Math.floor(r() * 6)];
  const over = () =>
    textLines(song).map(({ kind, text }, tl, all) => {
      const words = kind === "chords" && all[tl + 1]?.kind === "words" ? all[tl + 1].text.trimEnd() : "";
      return Array.from(text.matchAll(/[^\s|.]+/g), (m) => m.index).flatMap((at) => (at < words.length ? [words.slice(0, at).replace(/[\s_]/g, "").length] : []));
    });
  // Крапки без акорду (`|D|..  E|`) — тиша, і над літерами транспонування тримає лише назви: склад на її межі може опинитись по інший бік.
  const silent = songBars(song, readMeta(song.doc).timeSignature).map((b) => b.blocks.some((x, i) => x.from !== (b.blocks[i - 1]?.to ?? 0)) || b.blocks[b.blocks.length - 1]?.to !== b.ticks);
  const times = () => sungTimes(song).map((line, ln) => (!silent[ln] && line.some((s) => sungTimeMap(song.doc).has(s.key)) ? line.map((s) => s.from) : []));
  const before = [over(), times()];
  undoable(song, () => transposeSong(song, key, to));
  expect([over(), times()], `${key} → ${to}`).toEqual(before);
  return `тональність ${key} → ${to}`;
}

/** Час складів: за зростанням і в межах рядка, хоч би що сталося з текстом. Затакт (`SONG-200`) — ще до рядка, але не раніше, ніж доспівали попередній. */
function timed(song: Song) {
  const bars = songBars(song, readMeta(song.doc).timeSignature);
  const lines = sungTimes(song);
  let [start, sungTo] = [0, 0]; // тіки пісні
  lines.forEach((line, ln) => {
    line.forEach((s, i) => {
      expect(s.from).toBeGreaterThanOrEqual(line[i - 1]?.to ?? sungTo - start);
      expect(s.to).toBeGreaterThan(s.from);
      expect(s.to).toBeLessThanOrEqual(bars[ln].ticks);
    });
    if (line.length) sungTo = start + line[line.length - 1].to;
    start += bars[ln].ticks;
  });
  return lines;
}

/** Склади пісні з номерами — у тому ж вигляді в обох учасників; номер на пісню один. */
function sung(song: Song) {
  const lines = sungLines(song).map((l) => l.steps.map((s) => `${s.key} ${l.words.slice(s.from, s.to)}`));
  const keys = sungLines(song).flatMap((l) => l.steps.map((s) => s.key));
  expect(new Set(keys).size).toBe(keys.length);
  return lines;
}

const pickAct = (roll: number) => (roll < 0.7 ? retime : roll < 0.85 ? transpose : divide);

function fuzz(seed: number, withUndo: boolean, syllables = false, time = false) {
  const STEPS = 40;
  const known = withUndo && YJS_UNDO_BUG.has(seed);
  const r = rng(seed);
  const dA = DISPLAYS[Math.floor(r() * DISPLAYS.length)];
  const dB = DISPLAYS[Math.floor(r() * DISPLAYS.length)];
  const { net, A, B } = setup(time ? TIMED : SONG, dA, dB);
  const log: string[] = [];
  const check = (who: "A" | "B", h: LaneView, d: LaneDisplay) => {
    const fresh = createLaneView(net[who], d);
    try {
      expect(shown(h), `${who} розійшовся з моделлю після:\n${log.join("\n")}`).toEqual(shown(fresh));
      expect(textLines(net[who])[0]?.at, "перший символ тексту — маркер").toBe(0);
    } finally {
      fresh.destroy();
    }
  };
  for (let step = 0; step < STEPS; step++) {
    if (r() < 0.15) {
      if (net.online) net.unlink();
      else net.link();
      log.push(net.online ? "мережа є" : "мережі немає");
    }
    const [who, h] = r() < 0.5 ? (["A", A] as const) : (["B", B] as const);
    log.push(`${who}: ${syllables && r() < 0.3 ? (!time ? divide : pickAct(r()))(net[who], r) : act(h, r, withUndo)}`);
    if (net.online && !known) expect(doc(net.A), `моделі розійшлися онлайн після:\n${log.join("\n")}`).toEqual(doc(net.B));
    if (net.online && syllables) expect(sung(net.A), `склади розійшлися після:\n${log.join("\n")}`).toEqual(sung(net.B));
    if (time) {
      const [a, b] = [timed(net.A), timed(net.B)];
      if (net.online) expect(a, `час розійшовся після:\n${log.join("\n")}`).toEqual(b);
    }
    check("A", A, dA);
    check("B", B, dB);
  }
  net.link();
  check("A", A, dA);
  check("B", B, dB);
  if (!known) expect(doc(net.A), `моделі розійшлися після:\n${log.join("\n")}`).toEqual(doc(net.B));
  A.destroy();
  B.destroy();
}

const SEEDS = Number(process.env.FUZZ_SEEDS ?? 300);
/**
 * Зерна, де моделі розходяться через ваду Yjs в undo вкладених типів
 * (`yjsUndoBug.test.ts`). Видиме дерево й там мусить збігатися зі своєю моделлю.
 */
const YJS_UNDO_BUG = new Set([112]);

describe("випадкові правки двох учасників (без undo)", () => {
  for (let seed = 1; seed <= SEEDS; seed++) it(`зерно ${seed}`, () => fuzz(seed, false));
});

describe("випадкові правки двох учасників (з undo/redo)", () => {
  for (let seed = 1; seed <= SEEDS; seed++) it(`зерно ${seed}`, () => fuzz(seed, true));
});

describe("випадкові правки з поділом на склади", () => {
  for (let seed = 1; seed <= SEEDS / 2; seed++) it(`зерно ${seed}`, () => fuzz(seed, seed % 2 === 0, true));
});

describe("випадкові правки з часом складів", () => {
  for (let seed = 1; seed <= SEEDS / 2; seed++) it(`зерно ${seed}`, () => fuzz(seed, seed % 2 === 0, true, true));
});
