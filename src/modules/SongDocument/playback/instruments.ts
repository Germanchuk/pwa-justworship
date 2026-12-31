/**
 * Тембри програвання доріжок (ADR-0009) — дешеві, синтезовані, крім гітар,
 * кахона, рояля й голосу (семпли, `loadSamples`); судить вухо. Кожен виклик — подія в момент
 * `time` (секунди аудіоконтексту), тож звучить точно, навіть якщо запланована
 * наперед.
 *
 *  - таби — семпли електрогітари, трохи овердрайву й кімнати, по семплеру на
 *    струну: новий щипок тієї ж струни глушить попередній, як на гітарі; нота
 *    з тривалістю (редактор для Акіма) глушиться в її кінці; `x` — глухий клац;
 *  - гітара (бій і перебір) — семпли акустики, теж по семплеру на струну: струна
 *    бринить до наступного щипка чи поки ліва рука не взяла інший акорд; удар
 *    зачіпає струни одну за одною, ✕ — глухий;
 *  - кахон — семпли справжнього кахона: бочка, робочий, хет, два томи; під
 *    кожним — тихіший синтезований шар (щільніше);
 *  - акорди — рояль, двома руками, як піаніст (`voiceChord`);
 *  - піаніно — нота без тривалості клавішним синтом (згасає сама), з
 *    тривалістю — м'яким тягучим голосом, що тримається, поки звучить нота
 *    (заспіваний вокал);
 *  - вокал — людське «у-у», помітно гучніше за акорди під ним; склад, якому ноти
 *    ще не вибрали, — стук дерев'яної коробочки, нижчий і довший за метроном;
 *  - відлік і метроном — дерев'яний клац.
 */
import * as Tone from "tone";
import { Midi } from "@tonaljs/tonal";
import { wakeAudio } from "#utils/wakeAudio";
import { chordPitches } from "./chordPitches";
import { OPEN_STRINGS } from "./guitarChord";
import type { CajonHit, GuitarPlay } from "./timeline";
import { humanForce, otherTake } from "./variety";
import { voiceChord, type Hands } from "./voiceChord";

// Електрогітара Karoryfer Samples з набору tonejs-instruments (Nicholaus Brosowsky), CC-BY 3.0.
// Семпл на кожну малу терцію E2–C6, тож Sampler розтягує ≤ ±1.5 півтона; обрізані до 3 с.
const GUITAR_URLS = import.meta.glob<string>("./guitar/*.mp3", { eager: true, query: "?url", import: "default" });
// Акустична гітара з того самого набору tonejs-instruments, MIT: семпл на малу терцію E2–C5, моно,
// 3,5 с; тишу перед щипком відрізано, хвіст стишено.
const ACOUSTIC_URLS = import.meta.glob<string>("./acoustic/*.mp3", { eager: true, query: "?url", import: "default" });
// Кахон VCSL (Versilian Studios), CC0: бас, слеп (снейр), том — бас із серединою на 3 півтони
// вище (M), вищий том (U) — той самий ще на 4 півтони вище, закритий хет — тихий слеп, лише
// верхи й коротко. По три варіанти удару (B1–B3): два — окремі записи, третій — з першого, трохи
// нижчий і темніший.
const CAJON_URLS = import.meta.glob<string>("./cajon/*.mp3", { eager: true, query: "?url", import: "default" });

// Рояль Salamander Grand (Yamaha C5, Alexander Holm), CC-BY 3.0: семпл на малу терцію C2–F#5,
// моно, 6 с — такт і в повільному темпі.
const PIANO_URLS = import.meta.glob<string>("./piano/*.mp3", { eager: true, query: "?url", import: "default" });

// Голос — «Voice Oohs» з FluidR3 GM (Frank Wen, набір midi-js-soundfonts), CC-BY 3.0: семпл на малу
// терцію G2–E5, моно, 7 с. Змінено: повільний початок відрізано, рівний тон подовжено петлею з узгодженою
// фазою, верхи підняті (на динаміку телефона низькі ноти зникали), гучність нот вирівняна, на довгих — легке вібрато.
const VOICE_URLS = import.meta.glob<string>("./voice/*.mp3", { eager: true, query: "?url", import: "default" });

/** Варіантів кожного удару кахона. */
const CAJON_TAKES = 3;
/** Удар кахона — нота семплера; варіанти — на сусідніх нотах угору. */
const CAJON_NOTE: Record<CajonHit, number> = { B: 36, T: 40, H: 44, M: 48, U: 52 };
/** Сила удару: хет тихий, як його й грають, — пальцями між долями. */
const CAJON_FORCE: Record<CajonHit, number> = { B: 1, T: 0.8, H: 0.4, M: 0.75, U: 0.75 };

/** Сила щипка й удару — на кожну струну: шість разом не мають бути вшестеро гучніші за одну; догори б'ють легше. */
const GUITAR_FORCE: Record<GuitarPlay, number> = { pluck: 0.8, down: 0.5, up: 0.36, mute: 0.3 };
/** Через скільки секунд рука зачіпає наступну струну. */
const STRUM_STEP = 0.009;
/** Глухий удар: струни лише клацають під долонею, с. */
const MUTED = 0.03;

type SampleSet = Record<number, AudioBuffer>;
/** Семпли за MIDI-нотою: гітари (`guitar` — електро, табам), рояль і голос — за висотою, кахон — `CAJON_NOTE` і варіант. Чого немає, те мовчить. */
export type Samples = { guitar?: SampleSet; acoustic?: SampleSet; cajon?: SampleSet; piano?: SampleSet; voice?: SampleSet };

const loadSet = (urls: Record<string, string>, noteOf: (name: string) => number) =>
  Promise.all(
    Object.entries(urls).map(async ([path, url]) => [noteOf(/(\w+)\.mp3$/.exec(path)![1]), trimLead(await Tone.ToneAudioBuffer.fromUrl(url))] as const),
  ).then((entries) => Object.fromEntries(entries) as SampleSet);

/** Вантажити раз на запуск застосунку; не вийшло — наступний виклик спробує ще раз. */
function once<T>(load: () => Promise<T>): () => Promise<T> {
  let loaded: Promise<T> | null = null;
  return () =>
    (loaded ??= load().catch((error) => {
      loaded = null;
      throw error;
    }));
}

const pitchOf = (name: string) => Midi.toMidi(name.replace("s", "#"))!; // Fs2 → F#2

const loadPiano = once(async (): Promise<Samples> => ({ piano: await loadSet(PIANO_URLS, pitchOf) }));

/** Голос і рояль — усе, що треба редактору вокалу. */
export const loadVocal = once(async (): Promise<Samples> => {
  const [voice, piano] = await Promise.all([loadSet(VOICE_URLS, pitchOf), loadPiano()]);
  return { voice, ...piano };
});

/** Кахон і рояль — усе, що треба редактору кахона. */
export const loadCajon = once(async (): Promise<Samples> => {
  const [cajon, piano] = await Promise.all([
    loadSet(CAJON_URLS, (name) => CAJON_NOTE[name[0] as CajonHit] + Number(name.slice(1)) - 1), // B2 → другий варіант басу
    loadPiano(),
  ]);
  return { cajon, ...piano };
});

/** Гітара й рояль — усе, що треба редактору табів. */
export const loadTab = once(async (): Promise<Samples> => {
  const [guitar, piano] = await Promise.all([loadSet(GUITAR_URLS, pitchOf), loadPiano()]);
  return { guitar, ...piano };
});

/** Акустика — усе, що треба редактору гітари: акорди веде вона сама. */
export const loadAcoustic = once(async (): Promise<Samples> => ({ acoustic: await loadSet(ACOUSTIC_URLS, pitchOf) }));

/** Семпли всіх доріжок; перший ▶ чекає на них. */
export const loadSamples = once(async (): Promise<Samples> => {
  const [tab, cajon, acoustic] = await Promise.all([loadTab(), loadCajon(), loadAcoustic()]);
  return { ...tab, ...cajon, ...acoustic };
});

/** Тиша перед щипком (затримка кодека mp3) запізнила б його проти долі. */
function trimLead(buffer: Tone.ToneAudioBuffer) {
  const first = buffer.getChannelData(0).findIndex((v) => Math.abs(v) > 0.01);
  return (first > 0 ? buffer.slice(first / buffer.sampleRate) : buffer).get()!;
}

export type Kit = {
  /** `seconds` — скільки звучить; 0 — до наступного щипка струни чи поки не згасне. */
  tab: (string: number, fret: number | "x", time: number, seconds?: number) => void;
  cajon: (hit: CajonHit, time: number) => void;
  /** Гітара: ліва рука тримає акорд `chord` (`null` — жодного); узяла інший — усе, що бриніло, гасне. */
  hand: (chord: string | null, time: number) => void;
  /** Гітара: щипок чи удар; `notes` — у тому порядку, як рука зачіпає струни (з 1). */
  guitar: (play: GuitarPlay, notes: readonly { string: number; midi: number }[], time: number) => void;
  chord: (name: string, seconds: number, time: number) => void;
  /** `seconds` — скільки тримати; 0 — ваншот, згасає сам. */
  note: (midi: number, time: number, seconds: number) => void;
  /** Голос вокалу; `back` — id іншого голосу пісні: він свій і тихіший (`PLAY-76`). */
  voice: (midi: number, time: number, seconds: number, back?: string) => void;
  /** Склад, якому ноти ще не вибрали (`SONG-201`). */
  knock: (time: number) => void;
  click: (time: number) => void;
  dispose: () => void;
};

const hz = (midi: number) => Tone.Frequency(midi, "midi").toFrequency();

/** Голос редактора вокалу: м'який початок, а кінець ноти ледь заходить на наступну — як на одному подиху. */
const singer = (voice: SampleSet) => new Tone.Sampler({ urls: voice, attack: 0.02, release: 0.14, volume: 6 });
/** На скільки секунд раніше нота відпускає: між складами на одній висоті гучність встигає просісти, і їх чути окремо. */
const BREATH = 0.02;
const sing = (singer: Tone.Sampler, midi: number, seconds: number, time: number) => singer.triggerAttackRelease(hz(midi), Math.max(0.05, seconds - BREATH), time);

/** Стук: дерев'яна коробочка. */
const woodblock = () =>
  new Tone.MembraneSynth({ pitchDecay: 0.006, octaves: 1.2, oscillator: { type: "triangle" }, envelope: { attack: 0.001, decay: 0.09, sustain: 0, release: 0.02 }, volume: -2 });
const knockOn = (block: Tone.MembraneSynth, time: number) => block.triggerAttackRelease(520, 0.09, time);

/** Рояль: струни гаснуть не одразу, як із педаллю, — тож акорди переходять один в одного. */
const grand = (piano: SampleSet) => new Tone.Sampler({ urls: piano, release: 0.6, volume: -4 });

/** Узяти акорд обома руками: верхню ноту чути найкраще, середину — тихіше. */
function strike(piano: Tone.Sampler, { left, right }: Hands, time: number) {
  left.forEach((midi) => piano.triggerAttack(hz(midi), time, 0.6));
  right.forEach((midi, i) => piano.triggerAttack(hz(midi), time, i === right.length - 1 ? 0.75 : 0.55));
}

let sample: Tone.Sampler | null = null;
/** Нота, яку щойно вибрали на клавіатурі, — коротко, тим самим голосом і одразу: Tone сам відклав би її на 0,1 с. Попередню глушить. */
export async function soundNote(midi: number) {
  const [{ voice }] = await Promise.all([loadVocal(), wakeAudio()]);
  if (sample?.context !== Tone.getContext()) sample = null; // контекст замінили — старий синт німий
  sample ??= singer(voice!).connect(new Tone.Volume(-10).toDestination());
  sample.releaseAll(Tone.immediate());
  sing(sample, midi, 0.45, Tone.immediate());
}

let blockSample: Tone.MembraneSynth | null = null;
/** Стук складу без ноти — щойно торкнулись його рядка. */
export async function soundKnock() {
  await wakeAudio();
  if (blockSample?.context !== Tone.getContext()) blockSample = null;
  blockSample ??= woodblock().connect(new Tone.Volume(-10).toDestination());
  knockOn(blockSample, Tone.immediate());
}

let chordSample: Tone.Sampler | null = null;
let hush = 0;
/** Акорд, якого торкнулись (`SONG-202`), — тим самим роялем, що й під партією, лише гучніше: тут він сам. Наступний дотик глушить попередній. */
export async function soundChord(name: string) {
  const chord = chordPitches(name);
  if (!chord) return;
  const [{ piano }] = await Promise.all([loadPiano(), wakeAudio()]);
  if (chordSample?.context !== Tone.getContext()) chordSample = null;
  const solo = (chordSample ??= grand(piano!).toDestination());
  const release = () => solo.releaseAll(Tone.immediate());
  clearTimeout(hush);
  release();
  strike(solo, voiceChord(chord, null), Tone.immediate());
  hush = window.setTimeout(release, 1600);
}

/** `samples` — з `loadSamples` чи з `load…` одного редактора; чого в них немає, те мовчить. `clickDb` — гучність кліку. */
export function createKit(samples: Samples, clickDb = -2): Kit {
  const out = new Tone.Volume(-10).toDestination(); // удари кахона й акорд разом не перевантажують вихід
  const nodes: { dispose: () => unknown }[] = [out];
  const add = <T extends { dispose: () => unknown }>(node: T) => (nodes.push(node), node);

  /**
   * Монофонічний синт не приймає два старти в ту саму мить — тоді наступний
   * зсуваємо на мілісекунду (на слух те саме).
   */
  const lastAt = new Map<object, number>();
  const at = (synth: object, time: number) => {
    const t = Math.max(time, (lastAt.get(synth) ?? -1) + 0.001);
    lastAt.set(synth, t);
    return t;
  };
  const safely = (fn: () => void) => {
    try {
      fn();
    } catch (error) {
      console.warn("lane playback", error);
    }
  };

  // Гітара (2026-10-31: синтезований щипок звучав противно — Герман попросив семпли).
  // Струни → трохи овердрайву → «кабінет» (без зрізу верхів овердрайв дзижчить) → кімната.
  const level = add(new Tone.Volume(-1).connect(out));
  const room = add(new Tone.Reverb({ decay: 1.5, preDelay: 0.01, wet: 0.1 }).connect(level));
  const cabinet = add(new Tone.Filter({ type: "lowpass", frequency: 4000, rolloff: -24 }).connect(room));
  const drive = add(new Tone.Distortion({ distortion: 0.1, oversample: "4x" }).connect(cabinet));
  const { guitar } = samples;
  const strings = guitar ? OPEN_STRINGS.map(() => add(new Tone.Sampler({ urls: guitar, release: 0.08 }).connect(drive))) : [];
  const muteFilter = add(new Tone.Filter({ type: "bandpass", frequency: 1400, Q: 1.2 }).connect(out));
  const mute = add(new Tone.NoiseSynth({ noise: { type: "pink" }, envelope: { attack: 0.001, decay: 0.04, sustain: 0 }, volume: -10 }).connect(muteFilter));

  // Акустика — без овердрайву, одразу в кімнату. Глухий удар — ті самі струни на мить і клац долоні.
  const { acoustic } = samples;
  const body = acoustic && OPEN_STRINGS.map(() => add(new Tone.Sampler({ urls: acoustic, release: 0.12 }).connect(room)));
  let held: string | null = null;

  // Кахон: наступний удар того самого виду — інший варіант і ледь інша сила, як у живих рук.
  const cajon = samples.cajon && add(new Tone.Sampler({ urls: samples.cajon, volume: 1 }).connect(out));
  const take: Partial<Record<CajonHit, number>> = {};
  // Під кожним семплом — синтезований шар, тихіший за нього (колишні звуки кахона): щільніше.
  // Висоти мембран підібрані так, щоб шар складався з семплом, а не гасив його (на 52 Гц бочка тихшала).
  const bass = add(new Tone.MembraneSynth({ pitchDecay: 0.04, octaves: 3, envelope: { attack: 0.001, decay: 0.35, sustain: 0, release: 0.1 }, volume: -6 }).connect(out));
  const slapFilter = add(new Tone.Filter({ type: "bandpass", frequency: 2600, Q: 0.9 }).connect(out));
  const slap = add(new Tone.NoiseSynth({ noise: { type: "white" }, envelope: { attack: 0.001, decay: 0.11, sustain: 0 }, volume: -7 }).connect(slapFilter));
  const slapBody = add(new Tone.MembraneSynth({ pitchDecay: 0.01, octaves: 1.5, envelope: { attack: 0.001, decay: 0.08, sustain: 0, release: 0.05 }, volume: -11 }).connect(out));
  const hatFilter = add(new Tone.Filter({ type: "highpass", frequency: 3200 }).connect(out));
  const hat = add(new Tone.NoiseSynth({ noise: { type: "white" }, envelope: { attack: 0.001, decay: 0.035, sustain: 0 }, volume: -11 }).connect(hatFilter));
  // Два томи — два синти: монофонічний обірвав би один, коли вони б'ють разом.
  const membrane = () => add(new Tone.MembraneSynth({ pitchDecay: 0.03, octaves: 2, envelope: { attack: 0.001, decay: 0.22, sustain: 0, release: 0.08 }, volume: -10 }).connect(out));
  const [tomLow, tomHigh] = [membrane(), membrane()];
  const layer: Record<CajonHit, (time: number, force: number) => void> = {
    B: (time, force) => bass.triggerAttackRelease(75, 0.2, at(bass, time), force),
    T: (time, force) => {
      slap.triggerAttackRelease(0.1, at(slap, time), force);
      slapBody.triggerAttackRelease(190, 0.06, at(slapBody, time), force);
    },
    H: (time, force) => hat.triggerAttackRelease(0.03, at(hat, time), force),
    M: (time, force) => tomLow.triggerAttackRelease(120, 0.15, at(tomLow, time), force),
    U: (time, force) => tomHigh.triggerAttackRelease(151, 0.15, at(tomHigh, time), force),
  };

  // Рояль згасає за секунду-дві, і під голосом повільний такт лишався б без акорду — компресор підтягує хвіст.
  const sustain = add(new Tone.Compressor({ threshold: -40, ratio: 3, attack: 0.005, release: 0.2 }).connect(out));
  const piano = samples.piano && add(grand(samples.piano).connect(sustain));
  let hands: Hands | null = null;
  const keys = add(
    new Tone.PolySynth(Tone.Synth, {
      oscillator: { type: "triangle" },
      envelope: { attack: 0.004, decay: 0.9, sustain: 0.08, release: 0.5 },
      volume: -8,
    }).connect(out),
  );

  // Тягучий голос для довгих нот (вокальна лінія): м'яка атака, тримається до кінця ноти.
  const voice = add(
    new Tone.PolySynth(Tone.Synth, {
      oscillator: { type: "fattriangle", count: 2, spread: 8 },
      envelope: { attack: 0.04, decay: 0.2, sustain: 0.75, release: 0.12 },
      volume: -12,
    }).connect(out),
  );

  const clickFilter = add(new Tone.Filter({ type: "bandpass", frequency: 2200, Q: 2.5 }).connect(out));
  const tick = add(new Tone.NoiseSynth({ noise: { type: "white" }, envelope: { attack: 0.001, decay: 0.015, sustain: 0 }, volume: clickDb }).connect(clickFilter));

  // Голоси — у тій самій кімнаті, що й гітара. Кожному свій семплер: спільна нота одного не обриває другого.
  // Решта голосів на 7 дБ тихіші за відкритий.
  const lead = samples.voice && add(singer(samples.voice).connect(room));
  const behind = add(new Tone.Volume(-7).connect(room));
  const backs = new Map<string, Tone.Sampler>();
  const singerOf = (back?: string) => {
    if (!back || !samples.voice) return lead;
    if (!backs.has(back)) backs.set(back, add(singer(samples.voice).connect(behind)));
    return backs.get(back)!;
  };
  const block = add(woodblock().connect(out));

  return {
    tab: (string, fret, time, seconds = 0) =>
      safely(() => {
        if (fret === "x") return mute.triggerAttackRelease(0.04, at(mute, time));
        const s = strings[string - 1];
        if (!s) return;
        s.releaseAll(time);
        if (seconds > 0) s.triggerAttackRelease(hz(OPEN_STRINGS[string - 1] + fret), seconds, time);
        else s.triggerAttack(hz(OPEN_STRINGS[string - 1] + fret), time);
      }),
    cajon: (hit, time) =>
      safely(() => {
        const force = humanForce();
        layer[hit](time, force);
        if (!cajon) return;
        const next = (take[hit] = otherTake(take[hit], CAJON_TAKES));
        cajon.triggerAttack(hz(CAJON_NOTE[hit] + next), time, CAJON_FORCE[hit] * force);
      }),
    hand: (chord, time) =>
      safely(() => {
        if (chord !== held) body?.forEach((s) => s.releaseAll(time));
        held = chord;
      }),
    guitar: (play, notes, time) =>
      safely(() => {
        if (play === "mute") {
          body?.forEach((s) => s.releaseAll(time)); // долоня лягає на всі струни
          mute.triggerAttackRelease(0.05, at(mute, time));
        }
        const force = GUITAR_FORCE[play] * humanForce();
        notes.forEach(({ string, midi }, i) => {
          const s = body?.[string - 1];
          if (!s) return;
          const t = time + i * STRUM_STEP;
          s.releaseAll(t);
          if (play === "mute") s.triggerAttackRelease(hz(midi), MUTED, t, force);
          else s.triggerAttack(hz(midi), t, force);
        });
      }),
    chord: (name, seconds, time) =>
      safely(() => {
        const chord = chordPitches(name);
        if (!piano || !chord) return;
        hands = voiceChord(chord, hands);
        strike(piano, hands, time);
        piano.triggerRelease([...hands.left, ...hands.right].map(hz), time + seconds);
      }),
    note: (midi, time, seconds) =>
      safely(() => (seconds > 0 ? voice.triggerAttackRelease(hz(midi), Math.max(0.05, seconds - 0.01), time) : keys.triggerAttackRelease(hz(midi), 0.5, time))),
    voice: (midi, time, seconds, back) =>
      safely(() => {
        const singer = singerOf(back);
        if (singer) sing(singer, midi, seconds, time);
      }),
    knock: (time) => safely(() => knockOn(block, at(block, time))),
    click: (time) => safely(() => tick.triggerAttackRelease(0.015, at(tick, time))),
    dispose: () => nodes.forEach((n) => safely(() => n.dispose())),
  };
}
