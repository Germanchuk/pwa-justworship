/**
 * Спільний кадр виглядів (`SONG-172`): у кадрі спершу всі виміри, потім усі
 * записи. Кожен вигляд міряє свою коробку й малює свою лінію мітки; якщо
 * вигляд пише стиль, а наступний одразу міряє, браузер перераховує стилі
 * між ними — з чотирма виглядами на старому планшеті це сотні мс на один мах
 * пальцем (замір 2026-12-20, `meta/.scratch/strip-perf/views.mjs`).
 *
 *   rAF → 1. місце в пісні (`place.ts`): прокрутка виглядів, що слідують
 *         2. виміри всіх задач → кожна повертає свій запис
 *         3. усі записи
 *
 * Задача з тим самим ключем у кадрі одна: нова заміняє стару.
 */
type Job = () => (() => void) | void;

const jobs = new Map<object, Job>();
let first: (() => void) | null = null;
let raf = 0;

function run() {
  raf = 0;
  // Прокрутку пишемо до вимірів: запис `scrollTop` стилів не бруднить, а виміри тоді вже бачать кадр, де всі на одному місці.
  const lead = first;
  first = null;
  lead?.();
  const list = [...jobs.values()];
  jobs.clear();
  const writes = list.map((job) => job());
  writes.forEach((write) => {
    if (write) write();
  });
}

const schedule = () => {
  if (!raf) raf = requestAnimationFrame(run);
};

/** Задача кадру: виміри зараз, записи — у функції, яку вона поверне. */
export function onFrame(key: object, job: Job) {
  jobs.set(key, job);
  schedule();
}

export const dropFrame = (key: object) => void jobs.delete(key);

/** Перша в кадрі — місце в пісні. */
export function onFrameFirst(fn: () => void) {
  first = fn;
  schedule();
}
