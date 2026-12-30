/** Бібліотека патернів на сервері — єдине місце, що знає її адреси. */
import { fetchAPI } from "#utils/fetch-api";
import { hasPatterns } from "../domain/instruments";
import type { Pattern, PatternDraft } from "../domain/pattern";

// Глобального індикатора немає: бібліотека вантажиться й пишеться поряд з піснею.
const request = <T>(path: string, options = {}): Promise<{ data: T }> => fetchAPI(path, {}, options, true);
const body = (data: unknown) => JSON.stringify({ data });

export const patternsApi = {
  /** Патерни інструмента, якого ця версія застосунку не знає, пропускаємо (як `SONG-188`). */
  list: async () => (await request<Pattern[]>("/patterns")).data.filter((p) => hasPatterns(p.instrument)),
  create: async (draft: PatternDraft) => (await request<Pattern>("/patterns", { method: "POST", body: body(draft) })).data,
  rename: async (id: number, name: string) => (await request<Pattern>(`/patterns/${id}`, { method: "PUT", body: body({ name }) })).data,
  remove: async (id: number) => void (await request<{ id: number }>(`/patterns/${id}`, { method: "DELETE" })),
};
