import { beforeEach, describe, expect, it, vi } from "vitest";
import { fetchAPI } from "./fetch-api";

/**
 * Статус відповіді доходить до виклику: за 401 на `/users/me` застосунок
 * веде на вхід (`ACC-12`), а текст помилки лишається таким, як був.
 */

const fetchMock = vi.fn();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  vi.stubGlobal("localStorage", { getItem: () => "token" });
});

const reply = (status: number, body: unknown) =>
  fetchMock.mockResolvedValue({ ok: status < 400, status, json: async () => body });

describe("fetchAPI", () => {
  it("відмова сервера несе статус і колишній текст", async () => {
    reply(401, { error: { status: 401, message: "Invalid credentials" } });

    const error = await fetchAPI("/users/me", {}, {}, true).catch((e) => e);

    expect(error.status).toBe(401);
    expect(error.message).toBe("Error: Invalid credentials");
  });

  it("мережева помилка — без статусу", async () => {
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));

    const error = await fetchAPI("/users/me", {}, {}, true).catch((e) => e);

    expect(error.status).toBeUndefined();
  });

  it("успіх повертає тіло", async () => {
    reply(200, { id: 28 });

    await expect(fetchAPI("/users/me", {}, {}, true)).resolves.toEqual({ id: 28 });
  });
});
