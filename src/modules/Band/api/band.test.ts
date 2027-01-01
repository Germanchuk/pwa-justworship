import { describe, expect, it } from "vitest";

import { canRemove, managesPeople, type BandRole } from "./band";

const ALL: BandRole[] = ["leader", "admin", "member", "guest"];

describe("ролі в гурті", () => {
  it("складом керують лідер і адмін (BAND-31)", () => {
    expect(ALL.filter(managesPeople)).toEqual(["leader", "admin"]);
    expect(managesPeople(undefined)).toBe(false);
  });

  it("лідера не прибирає ніхто, адміна — лише лідер (BAND-56)", () => {
    const can = (role?: BandRole) => ALL.filter((target) => canRemove(role, target));
    expect(can("leader")).toEqual(["admin", "member", "guest"]);
    expect(can("admin")).toEqual(["member", "guest"]);
    expect(can("member")).toEqual([]);
    expect(can(undefined)).toEqual([]);
  });
});
