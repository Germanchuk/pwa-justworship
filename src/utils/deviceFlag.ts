/**
 * Вмикач на цьому пристрої (`localStorage`): так чи ні, один на всі пісні. Без
 * сховища — завжди типове значення, і так годиться.
 */
export type DeviceFlag = { read: () => boolean; write: (on: boolean) => void; subscribe: (fn: () => void) => () => void };

export function deviceFlag(key: string, fallback: boolean): DeviceFlag {
  const listeners = new Set<() => void>();
  const read = (): boolean => {
    try {
      const v = localStorage.getItem(key);
      return v === null ? fallback : v !== "off";
    } catch {
      return fallback;
    }
  };
  const write = (on: boolean) => {
    try {
      localStorage.setItem(key, on ? "on" : "off");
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
