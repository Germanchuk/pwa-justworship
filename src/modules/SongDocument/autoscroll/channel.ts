/**
 * Автоскроли гурту — по запису на пісню (`SCROLL-12`) у спільному документі
 * кімнати гурту (`BandRoom`): запис мусить пережити відхід того, хто
 * стартував. Пишуть лише старт і стоп; позицію кожен рахує сам (`run.ts`).
 *
 * Мапа — нова, не `autoscroll` v1 (`changes/autoscroll/design.md`): клієнти
 * 1.9.x мали б свій формат запису й не читають цього.
 */
import { useSyncExternalStore } from "react";
import type * as Y from "yjs";
import BandRoom, { type Room } from "#modules/Band/room/bandRoom";
import { parseRun, sameRun, type AutoscrollRun } from "./run";

/**
 * Цей пристрій — щоб відрізнити того, хто стартував (`SCROLL-27`). Живе, доки
 * живе сторінка. Не `crypto.randomUUID`: його немає поза HTTPS, а телефон на
 * репетиції буває й на dev-сервері за LAN-адресою.
 */
export const DEVICE_ID = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;

const MAP = "autoscroll-lines";

class AutoscrollChannel {
  private map: Y.Map<unknown> | null = null;
  /** Розібрані записи: той самий обʼєкт, доки запис не змінився (`useSyncExternalStore`). */
  private runs = new Map<string, AutoscrollRun>();
  private listeners = new Set<() => void>();

  constructor() {
    BandRoom.getInstance().onRoom(this.attach);
  }

  get = (songId: string | number | null): AutoscrollRun | null => (songId == null ? null : (this.runs.get(String(songId)) ?? null));

  /** Усі автоскроли гурту: id пісні → запис (хост звуку клацає за ними, `SCROLL-36`). */
  all = (): ReadonlyMap<string, AutoscrollRun> => this.runs;

  start(songId: string | number, run: AutoscrollRun) {
    this.map?.set(String(songId), run);
  }

  /** Стерти запис двічі нешкідливо: кінець пісні помічає кожен, хто на ній. */
  stop(songId: string | number) {
    if (this.map?.has(String(songId))) this.map.delete(String(songId));
  }

  /** Стерти, лише якщо в мапі досі цей самий запис: ініціатор міг тим часом погортати й переписати його. */
  stopIf(songId: string | number, run: AutoscrollRun) {
    const now = this.map ? parseRun(this.map.get(String(songId))) : null;
    if (now && sameRun(now, run)) this.map?.delete(String(songId));
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };

  private attach = (room: Room | null) => {
    this.map?.unobserve(this.read);
    this.map = room?.doc.getMap(MAP) ?? null;
    this.map?.observe(this.read);
    this.read();
  };

  private read = () => {
    const next = new Map<string, AutoscrollRun>();
    this.map?.forEach((value, songId) => {
      const run = parseRun(value);
      if (!run) return;
      const previous = this.runs.get(songId);
      next.set(songId, previous && sameRun(previous, run) ? previous : run);
    });
    this.runs = next;
    this.listeners.forEach((listener) => listener());
  };
}

let channel: AutoscrollChannel | null = null;
export const autoscrollChannel = () => (channel ??= new AutoscrollChannel());

/** Автоскрол, що йде на цій пісні, або `null`. */
export function useAutoscrollRun(songId: string | number | null): AutoscrollRun | null {
  const ch = autoscrollChannel();
  return useSyncExternalStore(ch.subscribe, () => ch.get(songId));
}
