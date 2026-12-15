/**
 * Доріжки смуги під акордами й словами (`SONG-100`, ADR-0022): **загальна** —
 * задуми динаміки (`dynamics.ts`), і **по одній на учасника** — примітки, де
 * він серед адресатів (`notes/time.ts`). Учасники — поточні члени гурту й ті,
 * кому вже щось адресовано в пісні, навіть якщо вийшли з гурту.
 *
 * До 2026-12-15 у пісню ще додавали доріжки задумів із назвою («Вокалісти»,
 * мапа `planLanes`); тепер їх не читають — потрібних людей позначають
 * галочками на самій примітці.
 *
 * Порядок доріжок — особистий (`SONG-129`): `planOrder` у `personal.ts`.
 */
import type { DynamicsLayer } from "./dynamics";
import { readPlanOrder } from "./personal";
import { laneNotes } from "./notes/show";
import type { Song } from "./song";

/** Підпис доріжки: «Загальна» чи ім'я учасника за ключем (`nameOf`, `ACC-23`). */
export function planLaneName(layer: DynamicsLayer, nameOf: (key: string) => string = (key) => key): string {
  return layer === null ? "Загальна" : nameOf(layer);
}

/** Ключ доріжки в списках (`planOrder`, `hiddenLanes` через `dynLaneId`): загальна — `*`. */
export const layerKey = (layer: DynamicsLayer) => layer ?? "*";

/** Кому в пісні адресовано примітки, що мають місце в часі, — у них є доріжка, навіть поза гуртом. */
export function addressees(song: Song): string[] {
  const out = new Set<string>();
  laneNotes(song).forEach((n) => n.note.visibleFor.forEach((nick) => out.add(nick)));
  return [...out];
}

/**
 * Доріжки смуги очима `me` згори донизу (`SONG-100`, `SONG-129`). Без
 * особистого порядку: загальна, моя, далі решта учасників за абеткою —
 * поточні (`members`) і адресати приміток. Особистий порядок ставить свої
 * доріжки першими, у своєму порядку; доріжки, яких у ньому ще немає, — за
 * ними, як без порядку.
 */
export function dynamicsLanes(song: Song, me: string | null, members: readonly string[]): DynamicsLayer[] {
  const names = new Set<string>([...members, ...addressees(song)]);
  const others = [...names].filter((n) => n !== me).sort((a, b) => a.localeCompare(b, "uk"));
  const base: DynamicsLayer[] = [null, ...(me ? [me] : []), ...others];
  const order = me ? readPlanOrder(song.doc, me) : [];
  if (!order.length) return base;
  const rank = (layer: DynamicsLayer, i: number) => {
    const at = order.indexOf(layerKey(layer));
    return at < 0 ? order.length + i : at;
  };
  return base.map((layer, i) => ({ layer, r: rank(layer, i) })).sort((a, b) => a.r - b.r).map((x) => x.layer);
}
