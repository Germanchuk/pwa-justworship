import { describe, expect, it } from "vitest";
import { focusAt, scrollFor, type Track } from "./focus";

// Телефон стоячи: екран 800, мітка по центру; перший рядок нижче шапки, останній — за 300 до кінця прокрутки.
const tall: Track = { max: 3000, spot: 400, first: 150, last: 3700 };

describe("focusAt", () => {
  it("на самому початку — перший рядок, у самому кінці — останній", () => {
    expect(focusAt(tall, 0)).toBe(150);
    expect(focusAt(tall, 3000)).toBe(3700);
  });

  it("посередині мітка стоїть на своєму місці", () => {
    expect(focusAt(tall, 1000)).toBe(1400);
    expect(focusAt(tall, 250)).toBe(650); // кінець краю: мітка дійшла до центру
  });

  it("на краю мітка їде назустріч пісні", () => {
    expect(focusAt(tall, 100)).toBe(350); // екран — на 250 нижче, ніж на старті
  });

  it("росте з прокруткою: кожен рядок можна поставити під мітку", () => {
    let prev = -Infinity;
    for (let s = 0; s <= tall.max; s += 7) {
      const c = focusAt(tall, s);
      expect(c).toBeGreaterThanOrEqual(prev);
      prev = c;
    }
  });

  it("перший рядок нижче місця мітки — мітка стоїть на ньому, поки він не дійде до місця", () => {
    const t: Track = { max: 2000, spot: 100, first: 300, last: 2100 };
    expect(focusAt(t, 0)).toBe(300);
    expect(focusAt(t, 150)).toBe(300);
    expect(focusAt(t, 250)).toBe(350);
  });

  it("коротка пісня — від першого до останнього за всю прокрутку", () => {
    const t: Track = { max: 200, spot: 400, first: 150, last: 900 };
    expect(focusAt(t, 0)).toBe(150);
    expect(focusAt(t, 100)).toBe(525);
    expect(focusAt(t, 200)).toBe(900);
  });

  it("без прокрутки — лише перший", () => {
    expect(focusAt({ max: 0, spot: 400, first: 150, last: 600 }, 0)).toBe(150);
  });
});

describe("scrollFor", () => {
  it("обернене до focusAt", () => {
    for (const t of [tall, { max: 200, spot: 400, first: 150, last: 900 }, { max: 5000, spot: 200, first: 40, last: 5300 }]) {
      for (let s = 0; s <= t.max; s += 13) expect(scrollFor(t, focusAt(t, s))).toBeCloseTo(s, 6);
    }
  });

  it("за межами пісні — початок і кінець", () => {
    expect(scrollFor(tall, 0)).toBe(0);
    expect(scrollFor(tall, 9999)).toBe(3000);
  });

  it("перший рядок нижче місця мітки — мить на першому рядку стоїть на місці мітки", () => {
    const t: Track = { max: 2000, spot: 100, first: 300, last: 2100 };
    expect(scrollFor(t, 300)).toBe(200);
  });
});
