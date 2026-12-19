/**
 * Голосові підказки структури (JUS-62, `SCROLL-40`–`SCROLL-43`): поверх кліку
 * автоскролу голос заздалегідь каже, яка частина далі, і відлічує вхід —
 * як guide у навушниках гурту:
 *
 *   такт перед передостаннім … | «Брідж» . . . | . «три» «два» «один» | Брідж
 *
 * Частина — структурна примітка (`/Брідж:`, `SONG-57`); вхід у неї — перший
 * рядок з часом після примітки. Напис каже браузер (speechSynthesis): так
 * звучить будь-яка примітка, а не лише знайомі слова; його мить пливе на
 * десяті секунди, тож він звучить за такт до відліку. «Три, два, один» —
 * готові семпли (`voice/`), точно в долю, у правому каналі разом із кліком.
 *
 * Без DOM: планування — чисті функції, звук — у `click.ts`.
 */
import { layout, lineKind, type Song } from "../model";
import { barMs, beatMs, motionAt, tickMs, timedLines, type AutoscrollRun, type TimedLine } from "./run";

export type Cue = { at: number; kind: "name"; text: string } | { at: number; kind: "count"; n: 1 | 2 | 3 };

/** Позначки повтору й разів (`x2`, `2X`, `х4`, `1р.`) — не частина назви. */
const REPEAT = /^[xх×]\d+$|^\d+[xх×р]\.?$/i;

/**
 * Що сказати про примітку: її назва до двокрапки, дужок чи тире, без `[]` і
 * позначок повтору — `/[BRIDGE] (x1)` → «bridge», `/Приспів: (яма)` →
 * «приспів», `/1 куплет: Света` → «1 куплет». Нічого не лишилось — мовчати.
 */
export function cueLabel(note: string): string | null {
  const head = note.replace(/^\/+/, "").split(/[:(]|\s[-–—]\s/)[0];
  const words = head.replace(/[[\]]/g, " ").split(/\s+/).filter((w) => w && !REPEAT.test(w));
  return words.length ? words.join(" ").toLowerCase() : null;
}

/**
 * Входи в частини: номер рядка (у моделі) першого рядка з часом після
 * структурної примітки → що сказати. Кілька приміток поспіль — каже найближчу
 * до входу; рядки без часу (порожні, без тактів) вхід не забирають.
 */
export function partEntries(song: Song): Map<number, string> {
  const out = new Map<number, string>();
  const timed = new Set(timedLines(song).map((t) => t.ln));
  let pending: string | null = null;
  layout(song).forEach((l, ln) => {
    if (lineKind(l) === "note") pending = cueLabel(l.words) ?? pending;
    else if (timed.has(ln) && pending !== null) {
      out.set(ln, pending);
      pending = null;
    }
  });
  return out;
}

/**
 * За скільки долей до входу звучить напис: на початку передостаннього такту
 * — щоб договорити до відліку на останніх трьох долях. У коротких тактах
 * (2/4) — за такт до відліку.
 */
export const nameLeadBeats = (beatsPerBar: number) => Math.max(2 * beatsPerBar, 3 + beatsPerBar);

/**
 * Підказки в проміжку `[from, to)`, мс епохи, по порядку. Лише в русі: вхід
 * у рядок старту й усе, що випало б на такт відліку, мовчить — там свій
 * відлік. Рядки й входи — свіжі (`timedLines`, `partEntries`).
 */
export function cuesBetween(run: AutoscrollRun, from: number, to: number, lines: TimedLine[], parts: Map<number, string>): Cue[] {
  const first = lines.findIndex((t) => t.ln >= run.line);
  if (first < 0 || !parts.size) return [];
  const beat = beatMs(run);
  // Рахунок входів — від `startedAt` (рядок старту з початку), мовчить усе до руху (`motionAt`).
  const moving = motionAt(run);
  const origin = run.startedAt + barMs(run);
  const lead = nameLeadBeats(Math.round(barMs(run) / beat)) * beat;
  const out: Cue[] = [];
  let entry = origin;
  for (let i = first; i < lines.length; i++) {
    if (entry - lead >= to) break;
    const text = parts.get(lines[i].ln);
    if (text && i > first) {
      const all: Cue[] = [
        { at: entry - lead, kind: "name", text },
        { at: entry - 3 * beat, kind: "count", n: 3 },
        { at: entry - 2 * beat, kind: "count", n: 2 },
        { at: entry - beat, kind: "count", n: 1 },
      ];
      for (const c of all) if (c.at >= moving && c.at >= from && c.at < to) out.push(c);
    }
    entry += lines[i].ticks * tickMs(run);
  }
  return out.sort((a, b) => a.at - b.at);
}

/**
 * Вмикач підказок — на цьому пристрої (`SCROLL-41`), типово вимкнений: хто
 * його не чіпав, чує той самий клік, що й досі.
 */
export const CUES_KEY = "autoscroll-cues";

/** Мова напису: кирилиця — українська, решта — англійська (`[VERSE 1]`). */
const langOf = (text: string) => (/[а-яіїєґ]/i.test(text) ? "uk" : "en");

/** Голоси браузер вантажить не одразу — просимо їх заздалегідь, до першої підказки. */
export function warmUpSpeech() {
  window.speechSynthesis?.getVoices();
}

/**
 * iOS дає говорити лише після дотику — тихе слово з тапу старту відмикає
 * синтез на всю пісню (як `Tone.start()` для кліку, `PLAY-15`).
 */
export function unlockSpeech() {
  const synth = window.speechSynthesis;
  if (!synth) return;
  const u = new SpeechSynthesisUtterance(" ");
  u.volume = 0;
  synth.speak(u);
}

export function speak(text: string) {
  const synth = window.speechSynthesis;
  if (!synth) return;
  const lang = langOf(text);
  const u = new SpeechSynthesisUtterance(text);
  u.lang = lang === "uk" ? "uk-UA" : "en-US";
  const voice = synth.getVoices().find((v) => v.lang.toLowerCase().startsWith(lang));
  if (voice) u.voice = voice;
  u.rate = 1.1;
  synth.cancel(); // хвіст попередньої підказки не має наїхати на нову
  synth.speak(u);
}

export const hushSpeech = () => window.speechSynthesis?.cancel();
