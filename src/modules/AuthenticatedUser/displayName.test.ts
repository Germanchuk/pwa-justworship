import { describe, expect, it } from "vitest";

import { initials, nameOfKey, NAMELESS, personName } from "./displayName";

describe("personName", () => {
  it("shows the Google name", () => {
    expect(personName({ username: "gmann", name: "Вова Герман" })).toBe("Вова Герман");
  });
  it("falls back to the old nickname of an unlinked account", () => {
    expect(personName({ username: "gmann", name: null })).toBe("gmann");
  });
  it("never shows a generated key", () => {
    expect(personName({ username: "u-a1b2c3d4e5", name: "  " })).toBe(NAMELESS);
  });
});

describe("nameOfKey", () => {
  const people = [{ username: "u-a1b2c3d4e5", name: "Аня" }, { username: "oleh" }];
  it("finds the person by key", () => {
    expect(nameOfKey("u-a1b2c3d4e5", people)).toBe("Аня");
    expect(nameOfKey("oleh", people)).toBe("oleh");
  });
  it("keeps an unknown old key and hides an unknown generated one", () => {
    expect(nameOfKey("former", people)).toBe("former");
    expect(nameOfKey("u-zzzzzzzzzz", people)).toBe(NAMELESS);
  });
});

describe("initials", () => {
  it("takes two words, else two letters", () => {
    expect(initials({ name: "Вова Герман" })).toBe("ВГ");
    expect(initials({ username: "gmann" })).toBe("GM");
  });
});
