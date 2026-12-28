/** Аудіогодинник iPhone, що каже `running` і стоїть (`PLAY-73`). */
import { afterEach, beforeEach, expect, it, vi } from "vitest";

type Fake = { state: string; stuck: boolean; heals: boolean; currentTime: number; resume: () => Promise<void>; rawContext: { suspend: () => Promise<void>; close: () => Promise<void> }; closed: boolean };
const audio = vi.hoisted(() => ({ now: null as unknown, made: 0, nextStuck: false }));

/** Контекст: `stuck` — годинник стоїть; `heals` — присипляння й пробудження його рушать. */
function fake(stuck: boolean, heals = false): Fake {
  let still = 0;
  const ctx: Fake = {
    state: "running",
    stuck,
    heals,
    closed: false,
    get currentTime() {
      return ctx.stuck ? still : (still = performance.now() / 1000);
    },
    resume: () => new Promise(() => {}), // на iPhone буває не відповідає ніколи
    rawContext: { suspend: async () => void (ctx.heals && (ctx.stuck = false)), close: async () => void (ctx.closed = true) },
  };
  return ctx;
}
vi.mock("tone", () => ({
  getContext: () => audio.now,
  setContext: (ctx: unknown) => void (audio.now = ctx),
  Context: function () {
    audio.made++;
    return fake(audio.nextStuck);
  },
}));

let wakeAudio: () => Promise<void>;
beforeEach(async () => {
  vi.useFakeTimers();
  vi.spyOn(console, "warn").mockImplementation(() => {});
  Object.assign(audio, { made: 0, nextStuck: false });
  vi.resetModules();
  ({ wakeAudio } = await import("./wakeAudio"));
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

/** Чим скінчилось: `ok` чи помилка. */
async function woke() {
  const end = wakeAudio().then(
    () => "ok",
    () => "помилка",
  );
  await vi.advanceTimersByTimeAsync(5000);
  return end;
}

it("годинник іде — контекст той самий", async () => {
  const ctx = (audio.now = fake(false));
  expect(await woke()).toBe("ok");
  expect(audio.now).toBe(ctx);
});

it("стоїть — спершу присипляємо й будимо", async () => {
  const ctx = (audio.now = fake(true, true));
  expect(await woke()).toBe("ok");
  expect(audio.now).toBe(ctx);
});

it("не допомогло — новий контекст, старий закрито", async () => {
  const ctx = (audio.now = fake(true));
  expect(await woke()).toBe("ok");
  expect([audio.made, ctx.closed]).toEqual([1, true]);
});

it("стоїть і новий — помилка, а з наступним дотиком ще один контекст, одразу в дотику", async () => {
  audio.now = fake(true);
  audio.nextStuck = true;
  expect(await woke()).toBe("помилка");
  audio.nextStuck = false;
  const again = wakeAudio();
  expect(audio.made).toBe(2); // ще до першого очікування
  await vi.advanceTimersByTimeAsync(100);
  await again;
});

it("два дотики разом — контекст замінено раз", async () => {
  audio.now = fake(true);
  expect(await Promise.all([woke(), woke()])).toEqual(["ok", "ok"]);
  expect(audio.made).toBe(1);
});
