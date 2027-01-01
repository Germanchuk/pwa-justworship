/**
 * Дії, які видно із запиту до сервера: його робить рівно та дія, яку рахуємо,
 * тож окремих викликів на екранах не треба.
 */
const ACTIONS = {
  "POST /bands/:id/songs": "song_added",
  "DELETE /bands/:id/songs/:id": "song_deleted",
  "POST /bands/:id/lists": "list_created",
  "PUT /bands/:id/lists/:id": "list_changed",
  "DELETE /bands/:id/lists/:id": "list_deleted",
  "POST /bands/new": "band_created",
  "PUT /bands/:id/archive": "band_deleted",
  "POST /bands/:id/leave": "band_left",
  "DELETE /bands/:id/members/:id": "member_removed",
  "PUT /bands/:id/members/:id/admin": "admin_changed",
  "POST /bands/:id/invites": "member_invited",
  "DELETE /bands/:id/invites/:id": "invite_cancelled",
  "POST /invites/:id/accept": "invite_accepted",
  "POST /patterns": "pattern_created",
  "PUT /patterns/:id": "pattern_renamed",
  "DELETE /patterns/:id": "pattern_deleted",
} as const;

export type RequestAction = (typeof ACTIONS)[keyof typeof ACTIONS];

/** Слова, які бувають в адресах API; усе інше — номер або ключ. */
const WORDS = new Set([...Object.keys(ACTIONS).flatMap((key) => key.split(" ")[1].split("/")), "users", "me", "myBands", "myLists", "searchSongs", "gathering", "audioHost"]);

export const apiPath = (path: string) =>
  path.split("?")[0].split("/").map((segment) => (!segment || WORDS.has(segment) ? segment : ":id")).join("/");

export const actionOf = (method: string, path: string): RequestAction | undefined => ACTIONS[`${method} ${apiPath(path)}` as keyof typeof ACTIONS];
