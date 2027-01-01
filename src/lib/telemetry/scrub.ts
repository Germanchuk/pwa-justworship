/**
 * Що НЕ виходить із застосунку (`TEL-4`, `TEL-5`): імена з Google, пошта, назви й
 * тексти пісень, одноразові посилання. Правило скрізь одне — надсилається лише
 * дозволене, решта відпадає сама.
 */
import type { CaptureResult } from "posthog-js";

import { Routes } from "#constants/routes";

/** Сегменти адрес, написані в коді. Усе інше в адресі — номер, ключ запрошення чи чужий текст. */
const STATIC = new Set([...Object.values(Routes).flatMap((route) => route.split("/").filter((s) => s && !s.startsWith(":"))), "edit", "notes", "landing", "register"]);

/** `/bands/7/songs/208/edit` → `/bands/:id/songs/:id/edit`; `/invite/<ключ>` → `/invite/:id`. */
export const screenOf = (pathname: string) =>
  "/" + pathname.split("/").filter(Boolean).map((segment) => (STATIC.has(segment) ? segment : ":id")).join("/");

const idAfter = (pathname: string, name: string) => Number(new RegExp(`/${name}/(\\d+)(?=/|$)`).exec(pathname)?.[1]) || undefined;

/** Де це сталося: екран і номери гурту, пісні, списку. */
export const placeOf = (pathname: string) => ({
  screen: screenOf(pathname),
  band_id: idAfter(pathname, "bands"),
  song_id: idAfter(pathname, "songs"),
  list_id: idAfter(pathname, "lists"),
});

/** У тестовому застосунку свої акаунти: №28 там і №28 у проді — різні люди (`TEL-8`). */
export const personId = (id: number, environment: string) => (environment === "prod" ? String(id) : `${environment}-${id}`);

/** Повідомлення помилки без вмісту: вузли Slate й тіла відповідей (`{…}`), цитати, пошта, адреси. */
export const scrubMessage = (message: string) =>
  message
    .replace(/[{[][\s\S]*[\]}]/g, "{…}")
    .replace(/«[^»]*»|"[^"]*"|“[^”]*”/g, "«…»")
    .replace(/\S+@\S+/g, "…@…")
    .replace(/https?:\/\/\S+/g, "<url>")
    .slice(0, 300);

/** Власні властивості PostHog, які лишаємо; решта (адреса, заголовок сторінки, реферер, UTM) відпадає. */
const KEPT = new Set([
  "token", "distinct_id", "$anon_distinct_id", "$user_id", "$device_id", "$session_id", "$window_id", "$insert_id", "$time",
  "$is_identified", "$process_person_profile", "$lib", "$lib_version",
  "$browser", "$browser_version", "$browser_language", "$os", "$os_version", "$device", "$device_type", "$timezone",
  "$screen_width", "$screen_height", "$viewport_width", "$viewport_height",
  "$exception_list", "$exception_level",
]);

type ExceptionItem = { value?: unknown };

/** Бібліотека дописує ці й без `$`: заголовок сторінки може колись стати назвою пісні. */
const DROPPED = new Set(["title"]);

const kept = (key: string) => (key.startsWith("$") ? KEPT.has(key) : !DROPPED.has(key));

/** Про людину — лише нікнейм; початкову адресу, реферер і решту бібліотека дописує сама. */
const person = (set: unknown) => {
  const username = (set as { username?: unknown } | undefined)?.username;
  return typeof username === "string" ? { username } : undefined;
};

/** Останній шлюз перед відправкою. */
export function beforeSend(event: CaptureResult | null, stamp: Record<string, string>): CaptureResult | null {
  if (!event) return null;
  const properties = Object.fromEntries(Object.entries(event.properties).filter(([key]) => kept(key)));
  if (Array.isArray(properties.$exception_list)) {
    properties.$exception_list = properties.$exception_list.map((item: ExceptionItem) => ({
      ...item,
      ...(typeof item.value === "string" && { value: scrubMessage(item.value) }),
    }));
  }
  // Адреса — лише шаблон екрана: справжня несе ключ запрошення й код входу.
  if (typeof properties.screen === "string") {
    properties.$pathname = properties.screen;
    properties.$current_url = location.origin + properties.screen;
  }
  // Бібліотека кладе властивості людини то в саму подію (`$identify`), то в `properties` (`$set`).
  const set = person(event.properties.$set);
  return { ...event, properties: { ...properties, ...(set && { $set: set }), ...stamp }, $set: person(event.$set), $set_once: undefined };
}
