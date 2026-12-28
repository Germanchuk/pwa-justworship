/**
 * Вибір на цьому пристрої (`localStorage`), один на всі пісні. Без сховища чи з
 * незнайомим значенням — типове, і так годиться.
 */
export type DeviceChoice<T> = { read: () => T; write: (value: T) => void; subscribe: (fn: () => void) => () => void };

function deviceValue<T>(key: string, parse: (raw: string | null) => T, format: (value: T) => string): DeviceChoice<T> {
  const listeners = new Set<() => void>();
  const read = (): T => {
    try {
      return parse(localStorage.getItem(key));
    } catch {
      return parse(null);
    }
  };
  const write = (value: T) => {
    try {
      localStorage.setItem(key, format(value));
    } catch {
      // див. вище
    }
    listeners.forEach((fn) => fn());
  };
  const subscribe = (fn: () => void) => {
    listeners.add(fn);
    return () => void listeners.delete(fn);
  };
  return { read, write, subscribe };
}

/** Вмикач: так чи ні. */
export type DeviceFlag = DeviceChoice<boolean>;
export const deviceFlag = (key: string, fallback: boolean): DeviceFlag => deviceValue(key, (raw) => (raw === null ? fallback : raw !== "off"), (on) => (on ? "on" : "off"));

/** Одне з чисел `options`. */
export const deviceChoice = (key: string, options: readonly number[], fallback: number): DeviceChoice<number> =>
  deviceValue(key, (raw) => (raw !== null && options.includes(Number(raw)) ? Number(raw) : fallback), String);
