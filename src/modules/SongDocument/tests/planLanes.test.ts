/**
 * Доріжки задумів (`SONG-100`, `SONG-128`, `SONG-129`): додані доріжки з
 * генерованим id, їхні задуми, перейменування й прибирання, особистий порядок.
 */
import { describe, expect, it } from "vitest";
import {
  addPlan,
  addPlanLane,
  dynamicsLanes,
  layerKey,
  planLaneName,
  readPlanLanes,
  removePlanLane,
  renamePlanLane,
  resolvePlans,
  restorePlanLane,
  writePlanOrder,
} from "../model";
import { change, makePair } from "./harness";

const SEED = [{ words: "Ти святий" }, { words: "Господь" }];
const MEMBERS = ["Оля", "Герман", "Андрій"];

describe("додані доріжки задумів", () => {
  it("id генерований, а не з назви; назва — підпис; задуми лежать на id", () => {
    const { A: a, B: b } = makePair(SEED);
    let id = "";
    change(a, () => (id = addPlanLane(a.doc, "Вокалісти", "Герман")));
    expect(id).toMatch(/^g-[a-z0-9]+$/);
    expect(id).not.toContain("Вокалісти");
    expect(planLaneName(b.doc, id)).toBe("Вокалісти");
    change(a, () => addPlan(a, id, { ln: 0, tick: 0 }, { ln: 1, tick: 0 }, "Оля", null, "усі троє тихо"));
    expect(resolvePlans(b, id).map((v) => v.plan.body)).toEqual(["усі троє тихо"]);

    change(b, () => renamePlanLane(b.doc, id, "Вокал"));
    expect(planLaneName(a.doc, id)).toBe("Вокал");
    expect(resolvePlans(a, id)).toHaveLength(1);
  });

  it("додана — після загальної й моєї, перед іншими учасниками; не стає учасником, навіть з задумами", () => {
    const { A: a } = makePair(SEED);
    let id = "";
    change(a, () => (id = addPlanLane(a.doc, "Вокалісти", "Герман")));
    change(a, () => addPlan(a, id, { ln: 0, tick: 0 }, { ln: 0, tick: 96 }, "Оля"));
    expect(dynamicsLanes(a.doc, "Герман", MEMBERS)).toEqual([null, "Герман", id, "Андрій", "Оля"]);
  });

  it("прибрана ховається з доріжок, задуми лишаються; повернули — знову є", () => {
    const { A: a } = makePair(SEED);
    let id = "";
    change(a, () => (id = addPlanLane(a.doc, "Вокалісти", "Герман")));
    change(a, () => addPlan(a, id, { ln: 0, tick: 0 }, { ln: 0, tick: 96 }, "Оля"));
    change(a, () => removePlanLane(a.doc, id));
    expect(dynamicsLanes(a.doc, "Герман", MEMBERS)).toEqual([null, "Герман", "Андрій", "Оля"]);
    expect(readPlanLanes(a.doc)[0].removed).toBe(true);
    expect(resolvePlans(a, id)).toHaveLength(1);
    change(a, () => restorePlanLane(a.doc, id));
    expect(dynamicsLanes(a.doc, "Герман", MEMBERS)).toContain(id);
  });
});

describe("особистий порядок (`SONG-129`)", () => {
  it("кожен має свій; доріжки, яких у порядку ще немає, — за ним", () => {
    const { A: a, B: b } = makePair(SEED);
    let id = "";
    change(a, () => (id = addPlanLane(a.doc, "Вокалісти", "Герман")));
    change(a, () => writePlanOrder(a.doc, "Герман", [id, "Оля", layerKey(null)]));
    expect(dynamicsLanes(a.doc, "Герман", MEMBERS)).toEqual([id, "Оля", null, "Герман", "Андрій"]);
    // Оля бачить свій порядок за замовчуванням — порядок Германа її не чіпає.
    expect(dynamicsLanes(b.doc, "Оля", MEMBERS)).toEqual([null, "Оля", id, "Андрій", "Герман"]);

    let late = "";
    change(b, () => (late = addPlanLane(b.doc, "Ритм-секція", "Оля")));
    expect(dynamicsLanes(a.doc, "Герман", MEMBERS)).toEqual([id, "Оля", null, "Герман", late, "Андрій"]);
  });
});
