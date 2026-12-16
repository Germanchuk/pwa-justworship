import * as Tone from "tone";

import {bindMetronome, getMetronomeVolumeDb, unbindMetronome} from "./metronomeTrim";

export interface Click {
  /** Удар у момент `time` аудіоконтексту. */
  at(time: number): void;
  /** Семпл голосу (відлік підказок, `SCROLL-42`) у момент `time` — тим самим шляхом, що й удар: трим, правий канал. */
  voice(buffer: AudioBuffer, time: number): void;
  dispose(): void;
}

/**
 * Клік на кожен імпульс — у ПРАВОМУ каналі, поруч із педом у лівому (ADR-0003).
 * Про імпульс див. модель часу в `songDefaults`: BPM рахує саме його.
 *
 * Усі кліки однакові — без сильної долі (рішення Германа 2026-08-13). Акценти
 * пробували двома способами, обидва звучали чужорідно: інша висота читається
 * як нота в тональності пісні, а сама ідея сильної долі вимагає знати, де такт
 * починається.
 *
 * Звук — шум без висоти у два шари (обрано на слух 2026-09-23): дерев'яний
 * «ток» у вузькій смузі й сухе клацання атаки трохи вище. Уся енергія лежить у
 * 1–5 кГц, де вухо найчутливіше, а гурт найрідший, тож клік пробивається без
 * надмірної гучності. Попередній клік — синт бочки на C4 — сидів нижче 500 Гц,
 * у смузі гурту, і звучав глухо.
 */
interface Layer {
  /** Стала згасання шуму, с. */
  decay: number;
  filter: Partial<Tone.FilterOptions>;
  /** Рівень шару відносно іншого, дБ. */
  db: number;
}

/** Рівень голосу відносно бази кліку, дБ: на слух — поруч із ударом, не над ним. */
const VOICE_DB = -6;

const WOOD: Layer = {decay: 0.008, filter: {type: "bandpass", frequency: 2200, Q: 2.5}, db: 0};
const SNAP: Layer = {decay: 0.003, filter: {type: "bandpass", frequency: 3200, Q: 0.8}, db: -5};

/**
 * Шум — один сталий семпл із сідом, а не `Tone.Noise`: той щоразу стартує з
 * випадкового місця свого буфера, і удари різнились би на ±3–5 дБ.
 */
function noiseBurst(decay: number): Tone.ToneAudioBuffer {
  const rate = Tone.getContext().sampleRate;
  const data = new Float32Array(Math.round(rate * decay * 8)); // хвіст до −70 дБ
  let seed = 1;
  for (let i = 0; i < data.length; i++) {
    seed = (seed * 16807) % 2147483647; // Park–Miller
    data[i] = ((seed / 2147483647) * 2 - 1) * Math.exp(-i / (rate * decay));
  }
  return Tone.ToneAudioBuffer.fromArray(data);
}

/**
 * Звук кліку: удар ставлять на точний час аудіоконтексту (`at`). Коли клацати,
 * вирішує не він, а автоскрол (`autoscroll/click.ts`): клік іде в такт пісні,
 * що тече на екрані, а не сам по собі.
 */
export function createClick(): Click {
  const panner = new Tone.Panner(1).toDestination();
  const volume = new Tone.Volume(getMetronomeVolumeDb()).connect(panner);
  const layers = [WOOD, SNAP].map((layer) => {
    const filter = new Tone.Filter(layer.filter).connect(volume);
    const player = new Tone.Player({url: noiseBurst(layer.decay), volume: layer.db}).connect(filter);
    return {player, filter};
  });
  // Голос тихіший за удар: семпл уже біля 0 дБFS, а база кліку додає ще +4.
  let voiceGain: Tone.Gain | null = null;
  // Живий клік віддаємо ручці пульта: поки він існує, зміна трима чутна одразу.
  bindMetronome(volume);

  return {
    at(time) {
      for (const {player} of layers) player.start(time);
    },
    voice(buffer, time) {
      voiceGain ??= new Tone.Gain(Tone.dbToGain(VOICE_DB)).connect(volume);
      const source = new Tone.ToneBufferSource(buffer).connect(voiceGain);
      source.onended = () => source.dispose();
      source.start(time);
    },
    dispose() {
      voiceGain?.dispose();
      unbindMetronome(volume);
      for (const {player, filter} of layers) {
        player.dispose();
        filter.dispose();
      }
      volume.dispose();
      panner.dispose();
    },
  };
}
