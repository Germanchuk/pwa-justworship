import { afterEach, describe, expect, it, vi } from "vitest";

import { bandErrorText, keepInvite, keptInvite, landingPath, tokenIn } from "./inviteLink";

const TOKEN = "AbC-_123456789012345678901234567";

// Тести йдуть у node: браузерного сховища там немає.
const store = new Map<string, string>();
vi.stubGlobal("localStorage", {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
  removeItem: (k: string) => void store.delete(k),
});

afterEach(() => {
  store.clear();
  vi.useRealTimers();
});

describe("запрошення в гурт", () => {
  it("посилання знаходиться і в цілому повідомленні (BAND-55)", () => {
    expect(tokenIn(`Оля, запрошую в гурт «Ранок» https://justworship.uk/invite/${TOKEN}`)).toBe(TOKEN);
    expect(tokenIn("https://justworship.uk/bands/3")).toBeNull();
    expect(tokenIn("")).toBeNull();
  });

  it("після входу: гурт → запрошення, що чекає → головний екран", () => {
    expect(landingPath()).toBe("/");
    keepInvite(TOKEN);
    expect(landingPath(7)).toBe("/bands/7");
    keepInvite(TOKEN);
    expect(landingPath(null)).toBe(`/invite/${TOKEN}`);
    expect(landingPath()).toBe("/");
  });

  it("чекає не довше за годину; зіпсований запис — як і нема", () => {
    vi.useFakeTimers();
    keepInvite(TOKEN);
    vi.advanceTimersByTime(59 * 60_000);
    expect(keptInvite()).toBe(TOKEN);
    vi.advanceTimersByTime(2 * 60_000);
    expect(keptInvite()).toBeNull();
    store.set("jw.invite", "{");
    expect(keptInvite()).toBeNull();
  });

  it("відмова сервера — своїми словами, незнайома — загально", () => {
    expect(bandErrorText({ code: "already-invited" })).toBe("Цю пошту вже запрошено.");
    expect(bandErrorText(new Error("x"))).toMatch(/Не вийшло/);
  });
});
