/**
 * Метроном автоскролу (`SCROLL-36`…`SCROLL-38`): клік звучить **лише поки
 * автоскрол іде** і саме в його такт — так гурт і рушає грати: відлік, і пісня
 * тече під клік.
 *
 * Долі рахуються від того самого `startedAt`, що й позиція (`run.ts`): доля
 * `k` — це `startedAt + k · beatMs`. Тож клік і екран не можуть розійтись на
 * пристрої, що клацає, а на інших — лише на різницю годинників (десятки мс).
 * Відлік вимкнули — `startedAt` стоїть на такт раніше, долі відліку вже в
 * минулому, і першою звучить перша доля руху.
 *
 * Звук — той самий клік, що був у дроні (`metronome.ts`, правий канал, трим
 * пульта); клацає хост звуку або пристрій, з якого стартували (`run.click`).
 */
import * as Tone from "tone";
import { createClick, type Click } from "#modules/SingleSong/services/DronePlayer/metronome";
import { beatMs, momentAt, type AutoscrollRun, type TimedLine } from "./run";
import { cuesBetween, hushSpeech, speak, warmUpSpeech } from "./cues";

/** Семпли відліку підказок «три, два, один» (`SCROLL-42`), за номером. */
const COUNT_URLS = import.meta.glob<string>("./voice/*.mp3", { eager: true, query: "?url", import: "default" });
let countSamples: Promise<Record<number, AudioBuffer>> | null = null;
const loadCount = () =>
  (countSamples ??= Promise.all(
    Object.entries(COUNT_URLS).map(async ([path, url]) => [Number(/(\d)\.mp3$/.exec(path)![1]), (await Tone.ToneAudioBuffer.fromUrl(url)).get()!] as const),
  ).then(
    (entries) => Object.fromEntries(entries),
    (error) => {
      countSamples = null; // наступний старт спробує ще раз
      throw error;
    },
  ));

/**
 * Голосові підказки (JUS-62) поверх кліку: `parts` — свіжі входи в частини
 * (`partEntries`), `on` — вмикач цього пристрою, читається щотакту, тож
 * перемкнути можна й посеред пісні. Немає — клік без голосу (хост звуку).
 */
export type CueSource = { parts: () => Map<number, string>; on: () => boolean };

/** Наскільки наперед ставити удари на час аудіо: таймер браузера смикається, аудіо — ні. */
const LOOKAHEAD_MS = 200;
const TICK_MS = 25;
/** Доля, що вже минула на стільки, — не звучить: запізнілий клік гірший за пропущений. */
const LATE_MS = 30;
/** Як часто перечитувати рядки пісні: кінець пісні рухається лише правкою. */
const LINES_MS = 250;

/**
 * Долі автоскролу в проміжку `[from, to)`, мс епохи, — лише ті, що в межах
 * пісні: доля на кінці останнього рядка вже не звучить (`SCROLL-10`). `ended` —
 * пісня скінчилась до `to`, клацати далі нічого.
 */
export function beatsBetween(run: AutoscrollRun, from: number, to: number, lines: TimedLine[]): { beats: number[]; ended: boolean } {
  const beat = beatMs(run);
  const beats: number[] = [];
  for (let k = Math.max(0, Math.ceil((from - run.startedAt) / beat)); ; k++) {
    const t = run.startedAt + k * beat;
    if (t >= to) return { beats, ended: false };
    if (!momentAt(run, t, lines)) return { beats, ended: true };
    beats.push(t);
  }
}

/**
 * Клацати в такт `run`, доки не повернуть стоп-функцію. `lines` — свіжі
 * рядки пісні: на кінці пісні клік стихає сам. Аудіо мусить бути розблоковане
 * (`wakeAudio` з дотику) — доки ні, клік чекає.
 */
export function clickAlong(run: AutoscrollRun, lines: () => TimedLine[], cues?: CueSource): () => void {
  let click: Click | null = null;
  /** Контекст, у якому живе `click`: його могли замінити (`wakeAudio`). */
  let home: unknown = null;
  let parts = cues?.parts() ?? new Map<number, string>();
  /** Семпли відліку: вантажаться, коли підказки ввімкнені; не вдалось — до кінця пісні без відліку. */
  let count: Record<number, AudioBuffer> | "loading" | "failed" | null = null;
  const ensureCount = () => {
    if (count) return;
    count = "loading";
    warmUpSpeech();
    loadCount().then(
      (c) => (count = c),
      (error) => ((count = "failed"), console.warn("autoscroll cues: samples", error)),
    );
  };
  if (cues?.on()) ensureCount();
  let done = 0; // до цієї миті (мс епохи) удари вже поставлені
  let timed = lines();
  let linesAt = Date.now();
  /** Різниця годинників: час аудіо (мс) мінус `Date.now()`. Перемірюється, якщо аудіо стояло. */
  let offset: number | null = null;

  const tick = () => {
    const ctx = Tone.getContext();
    if (ctx.state !== "running") return;
    const now = Date.now();
    const fresh = ctx.currentTime * 1000 - now;
    if (offset === null || Math.abs(fresh - offset) > 20) offset = fresh;
    if (now - linesAt > LINES_MS) [timed, parts, linesAt] = [lines(), cues?.parts() ?? parts, now];
    const from = Math.max(done, now - LATE_MS);
    const to = now + LOOKAHEAD_MS;
    const { beats, ended } = beatsBetween(run, from, to, timed);
    if (home !== ctx) {
      click?.dispose();
      click = null;
      home = ctx;
    }
    click ??= createClick();
    for (const t of beats) click.at(Math.max(ctx.currentTime, (t + offset) / 1000));
    if (cues?.on()) {
      ensureCount();
      const samples = typeof count === "object" ? count : null;
      for (const cue of cuesBetween(run, from, to, timed, parts)) {
        // Напис браузер каже «зараз» і сам трохи зволікає — тож одразу, як підказка в межах наперед.
        if (cue.kind === "name") speak(cue.text);
        else if (samples?.[cue.n]) click.voice(samples[cue.n], Math.max(ctx.currentTime, (cue.at + offset) / 1000));
      }
    }
    done = to;
    if (ended) window.clearInterval(timer);
  };

  const timer = window.setInterval(tick, TICK_MS);
  tick();
  return () => {
    window.clearInterval(timer);
    if (cues) hushSpeech();
    click?.dispose();
  };
}
