/** Живий кахон (`PLAY-59`): варіанти семпла удару чергуються без повтору поспіль. */
import { expect, it } from "vitest";
import { humanForce, otherTake } from "../playback/variety";

it("наступний варіант удару — завжди інший, а звучать усі; сила — у межах 0.89–1", () => {
  const seen = new Set<string>();
  let last: number | undefined;
  for (let i = 0; i < 500; i++) {
    const take = otherTake(last, 3);
    expect(take).not.toBe(last);
    expect([0, 1, 2]).toContain(take);
    seen.add(`${last}→${take}`);
    last = take;
    expect(humanForce()).toBeGreaterThanOrEqual(0.89);
    expect(humanForce()).toBeLessThanOrEqual(1);
  }
  expect(seen.size).toBe(7); // перший удар і всі шість переходів
});
