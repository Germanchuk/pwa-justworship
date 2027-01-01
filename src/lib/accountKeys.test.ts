import { beforeAll, describe, expect, it } from "vitest";

import { nameOfKey } from "#modules/AuthenticatedUser/displayName";
import { currentKey, rememberKeys, withCurrentKeys } from "./accountKeys";

/** Примітку лишили запрошеному, а він прийшов з наявним акаунтом (ADR-0052). */
describe("колишні ключі", () => {
  beforeAll(() => rememberKeys([{ username: "oleh", formerKeys: ["u-aaaaaaaaaa", "u-bbbbbbbbbb"] }, { username: "olya" }, {}]));

  it("колишній ключ читається як теперішній, незнайомий — як є", () => {
    expect(currentKey("u-aaaaaaaaaa")).toBe("oleh");
    expect(currentKey("olya")).toBe("olya");
    expect(currentKey("u-zzzzzzzzzz")).toBe("u-zzzzzzzzzz");
  });

  it("адресати примітки — теперішні й без повторів", () => {
    const note = { author: "u-bbbbbbbbbb", visibleFor: ["olya", "u-aaaaaaaaaa", "oleh"], body: "тихо" };
    expect(withCurrentKeys(note)).toEqual({ author: "oleh", visibleFor: ["olya", "oleh"], body: "тихо" });
    expect(note.visibleFor).toEqual(["olya", "u-aaaaaaaaaa", "oleh"]);
  });

  it("нічого міняти — той самий обʼєкт", () => {
    const note = { author: "olya", visibleFor: ["olya", "oleh"] };
    expect(withCurrentKeys(note)).toBe(note);
  });

  it("ім'я — за теперішнім ключем", () => {
    expect(nameOfKey("u-aaaaaaaaaa", [{ username: "oleh", name: "Олег" }])).toBe("Олег");
  });
});
