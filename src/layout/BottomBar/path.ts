import { matchPath } from "react-router-dom";
import { Routes, bandPath } from "#constants/routes";

/** Вкладка нижнього бару (`APP-8`). */
export type Tab = "home" | "band" | "search" | "profile";

/**
 * Яка вкладка підсвічена на цьому екрані (`APP-31`). Лише з адреси — бар не
 * чекає ні на користувача, ні на гурти (`APP-33`). `null` — екран поза
 * вкладками: новий гурт, приєднатись, церква.
 */
export function activeTab(pathname: string): Tab | null {
  if (pathname === Routes.Root) return "home";
  if (matchPath(Routes.SearchSongs, pathname)) return "search";
  if (matchPath(Routes.Preferences, pathname) || matchPath(Routes.Patterns, pathname)) return "profile";
  const band = matchPath(`${Routes.Band}/*`, pathname)?.params.bandId;
  // `/bands/new` і `/bands/join` теж підпадають під `:bandId` — це не гурти.
  if (band && band !== "new" && band !== "join") return "band";
  return null;
}

/**
 * Екрани пісні й друга колонка — куди «назад», коли повертатись історією
 * нікуди (`APP-25`): у список, якщо пісню відкрили з нього (`APP-37`), інакше
 * в пісні гурту. `songs/new` теж підпадає під шаблон пісні, тож його
 * відсіюємо окремо.
 */
const SONG_SCREENS: [string, (p: Record<string, string>) => string][] = [
  [Routes.ListSong, (p) => bandPath.list(p.bandId, p.listId)],
  [`${Routes.ListSong}/:mode`, (p) => bandPath.list(p.bandId, p.listId)],
  [Routes.SingleSong, (p) => bandPath.songs(p.bandId)],
  [Routes.SingleSongMode, (p) => bandPath.songs(p.bandId)],
];

/**
 * Екран пісні: на ньому бару немає, «назад» — у шапці (`APP-24`, `SONG-151`).
 * `back` — рівень вище для цього «назад». Не пісня — `null`.
 */
export function songScreen(pathname: string): { back: string } | null {
  for (const [pattern, back] of SONG_SCREENS) {
    const match = matchPath(pattern, pathname);
    if (match && match.params.songId !== "new") {
      return { back: back(match.params as Record<string, string>) };
    }
  }
  return null;
}
