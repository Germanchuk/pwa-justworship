/**
 * Шапка пісні — `meta: Y.Map`, по ключу на поле. Значення прості: правка
 * поля — «перемагає останній» у межах цього поля, різні поля не заважають.
 */
import * as Y from "yjs";

export type SongMeta = {
  name: string;
  bpm: number;
  /** Розмір як його бачать люди: "4/4", "6/8"… */
  timeSignature: string;
  /** Тональність пісні: "C", "F#m"… */
  key: string;
};

export const META_DEFAULTS: SongMeta = { name: "", bpm: 0, timeSignature: "4/4", key: "C" };

export const metaMapOf = (doc: Y.Doc) => doc.getMap<unknown>("meta");

export function readMeta(doc: Y.Doc): SongMeta {
  const map = metaMapOf(doc);
  const pick = <K extends keyof SongMeta>(key: K): SongMeta[K] => {
    const value = map.get(key);
    return typeof value === typeof META_DEFAULTS[key] ? (value as SongMeta[K]) : META_DEFAULTS[key];
  };
  return { name: pick("name"), bpm: pick("bpm"), timeSignature: pick("timeSignature"), key: pick("key") };
}

/** Записати поля шапки; незмінені не чіпає, щоб не слати порожніх правок. */
export function writeMeta(doc: Y.Doc, patch: Partial<SongMeta>) {
  const map = metaMapOf(doc);
  doc.transact(() => {
    for (const [key, value] of Object.entries(patch)) {
      if (value !== undefined && map.get(key) !== value) map.set(key, value);
    }
  });
}

const KEYS = ["C", "Csharp", "D", "Dsharp", "E", "F", "Fsharp", "G", "Gsharp", "A", "Asharp", "B"];

/** Півтонів від тональності до тональності найближчим шляхом; тритон — туди вгору, назад униз, щоб ноти вернулись на місце. */
export function keyShift(fromKey: string, toKey: string): number {
  const [from, to] = [fromKey, toKey].map((k) => KEYS.indexOf(k.replace("#", "sharp")));
  if (from < 0 || to < 0) return 0;
  const up = (to - from + 12) % 12;
  return up > 6 || (up === 6 && to < from) ? up - 12 : up;
}

/**
 * Тоніка пісні біля середини голосу, від G3 до F♯4: нею звучить і на її рядку
 * стоїть склад, якому ноти ще не вибрали (`SONG-201`). У пісню вона не пишеться —
 * змінили тональність, зміниться й вона.
 */
export const tonicNote = (key: string) => 60 + keyShift("C", key);
