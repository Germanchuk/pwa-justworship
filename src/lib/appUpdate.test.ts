import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Коли оновлення примусове (`APP-22`), коли ні (`APP-40`) і як його
 * відкладає екран пісні (`APP-41`). Модуль — синглтон, тож кожен тест
 * імпортує його заново.
 */

type Callbacks = { onNeedRefresh?: () => void };
let callbacks: Callbacks;

vi.mock("virtual:pwa-register", () => ({
  registerSW: (options: Callbacks) => {
    callbacks = options;
    return () => Promise.resolve();
  },
}));

const fetchMock = vi.fn();
const navigatorStub = { onLine: true };

beforeEach(() => {
  vi.resetModules();
  fetchMock.mockReset();
  fetchMock.mockResolvedValue({ ok: true });
  navigatorStub.onLine = true;
  vi.stubGlobal("fetch", fetchMock);
  vi.stubGlobal("navigator", navigatorStub);
  vi.stubGlobal("document", { visibilityState: "visible" });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

async function load() {
  const mod = await import("./appUpdate");
  return mod;
}

/** Дати завершитись пінгу, що крутиться в мікрозадачах. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("примусове оновлення", () => {
  it("немає нової версії — не примусове і сервер не пінгуємо", async () => {
    const { getUpdateForced } = await load();
    await settle();
    expect(getUpdateForced()).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("нова версія і сервер відповів — примусове", async () => {
    const { getUpdateForced } = await load();
    callbacks.onNeedRefresh!();
    expect(getUpdateForced()).toBe(false); // до відповіді сервера — ні
    await settle();
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringMatching(/\/_health$/),
      expect.objectContaining({ cache: "no-store" }),
    );
    expect(getUpdateForced()).toBe(true);
  });

  it("сервер не відповів — лишається малий банер", async () => {
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));
    const { getUpdateForced, getNeedRefresh } = await load();
    callbacks.onNeedRefresh!();
    await settle();
    expect(getNeedRefresh()).toBe(true);
    expect(getUpdateForced()).toBe(false);
  });

  it("офлайн — не пінгуємо й не примушуємо", async () => {
    navigatorStub.onLine = false;
    const { getUpdateForced } = await load();
    callbacks.onNeedRefresh!();
    await settle();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(getUpdateForced()).toBe(false);
  });

  it("на пісні чекає виходу, а на виході перевіряє зв'язок заново", async () => {
    const { getUpdateForced, holdAppUpdate } = await load();
    const release = holdAppUpdate();
    callbacks.onNeedRefresh!();
    await settle();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(getUpdateForced()).toBe(false);

    release();
    expect(getUpdateForced()).toBe(false); // стара відповідь не рахується
    await settle();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(getUpdateForced()).toBe(true);
  });

  it("зайшов у пісню, коли банер уже був, — банер ховається", async () => {
    const { getUpdateForced, holdAppUpdate } = await load();
    callbacks.onNeedRefresh!();
    await settle();
    expect(getUpdateForced()).toBe(true);
    const release = holdAppUpdate();
    expect(getUpdateForced()).toBe(false);
    release();
  });
});
