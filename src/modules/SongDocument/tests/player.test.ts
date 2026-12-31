/** Вокал у програвачі (`PLAY-68`): акорд, що йде в наступний рядок, беруть раз, склад без ноти відстукує — звук підмінено записом викликів. */
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { addLane, linesOf, setVocalNote, undoable, vocalLines, vocalStepsOf, writeMeta } from "../model";
import { lanePlayer } from "../playback/player";
import { vocalPlan, type Span } from "../playback/timeline";
import { makePair } from "./harness";

const audio = vi.hoisted(() => ({ currentTime: 0, chords: [] as string[], sung: [] as string[] }));
vi.mock("tone", () => ({ getContext: () => audio }));
vi.mock("#utils/wakeAudio", () => ({ wakeAudio: async () => {} }));
vi.mock("#modules/SingleSong/services/DronePlayer/DronePlayer", () => ({ default: { getInstance: () => ({ stop: () => {} }) } }));
vi.mock("../playback/instruments", () => ({
  loadSamples: async () => ({}),
  createKit: () => ({
    chord: (name: string, seconds: number, time: number) => audio.chords.push(`${name}@${(time - 0.12).toFixed(1)}+${seconds.toFixed(1)}`),
    voice: (midi: number, time: number, seconds: number) => audio.sung.push(`${midi}@${(time - 0.12).toFixed(1)}+${seconds.toFixed(1)}`),
    knock: (time: number) => audio.sung.push(`стук@${(time - 0.12).toFixed(1)}`),
    dispose: () => {},
  }),
}));

beforeEach(() => void vi.useFakeTimers());
afterEach(() => {
  lanePlayer.stop();
  vi.useRealTimers();
});

/** Що зіграно за `seconds` с: акорд `C` починається посеред рядка 0 й тягнеться в рядок 1; такт — 4 с. */
async function played(spans: Span[], cycle: boolean, seconds: number, note?: number) {
  const { A: song } = makePair([{ chords: "| C .", words: "Ти" }, { chords: ". . | G |", words: "Ми" }]);
  let lane = "";
  undoable(song, () => void (lane = addLane(song, "vocal", linesOf(song))));
  undoable(song, () => writeMeta(song.doc, { bpm: 60 }));
  if (note !== undefined) undoable(song, () => setVocalNote(vocalStepsOf(song.doc, lane)!, vocalLines(vocalStepsOf(song.doc, lane)!)[1][0], note));
  Object.assign(audio, { currentTime: 0, chords: [], sung: [] });
  await lanePlayer.start({ song, from: spans[0], hidden: () => [], percent: () => 100, sequence: { spans, cycle }, plan: (ln) => vocalPlan(song, lane, ln), countIn: false });
  for (; audio.currentTime < seconds; audio.currentTime += 0.1) vi.advanceTimersByTime(100);
  return audio.chords;
}

const [START, REST, NEXT]: Span[] = [{ line: 0, from: 0, to: 192 }, { line: 1, from: 0, to: 192 }, { line: 1, from: 192, to: 576 }];

it("такт іде в наступний рядок: акорд беруть раз, і звучить він крізь розрив", async () => {
  expect(await played([START, REST, NEXT], false, 9)).toEqual(["C@0.0+4.0", "G@4.0+4.0"]);
});

it("грають із продовження чи крутять його — акорд беруть щоразу", async () => {
  expect(await played([REST, NEXT], false, 7)).toEqual(["C@0.0+2.0", "G@2.0+4.0"]);
  expect(await played([REST], true, 5)).toEqual(["C@0.0+2.0", "C@2.0+2.0", "C@4.0+2.0"]);
});

it("проміжок скінчився раніше — акорд замовкає з ним", async () => {
  expect(await played([START], false, 3)).toEqual(["C@0.0+2.0"]);
});

it("склад без ноти — стук на його початку, з нотою — голос; посеред складу стук не повторюється (SONG-201, PLAY-72)", async () => {
  await played([START, REST, NEXT], false, 9, 60);
  expect(audio.sung).toEqual(["стук@0.0", "60@2.0+4.0"]);
  await played([{ line: 0, from: 96, to: 192 }, REST], false, 4);
  expect(audio.sung).toEqual(["стук@1.0"]);
});
