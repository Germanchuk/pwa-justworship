import { describe, expect, it } from "vitest";
import { activeTab, songScreen } from "./path";

describe("activeTab — підсвічена вкладка нижнього бару (APP-31)", () => {
  it("головна, пошук і профіль — свої вкладки", () => {
    expect(activeTab("/")).toBe("home");
    expect(activeTab("/search")).toBe("search");
    expect(activeTab("/preferences")).toBe("profile");
    expect(activeTab("/patterns")).toBe("profile");
  });

  it("сторінка гурту й усі його екрани — «Гурт»", () => {
    expect(activeTab("/bands/7")).toBe("band");
    expect(activeTab("/bands/7/songs")).toBe("band");
    expect(activeTab("/bands/7/lists/3/edit")).toBe("band");
    expect(activeTab("/bands/7/lists/3/gathering")).toBe("band");
  });

  it("новий гурт, приєднатись і церква — жодної", () => {
    expect(activeTab("/bands/new")).toBeNull();
    expect(activeTab("/bands/join")).toBeNull();
    expect(activeTab("/churches/2")).toBeNull();
  });
});

describe("songScreen — пісня без бару і її «назад» (APP-24, APP-25)", () => {
  it("пісня з бібліотеки — назад у пісні гурту", () => {
    expect(songScreen("/bands/7/songs/5")).toEqual({ back: "/bands/7/songs" });
    expect(songScreen("/bands/7/songs/5/edit")).toEqual({ back: "/bands/7/songs" });
  });

  it("пісня зі списку — назад у список (APP-37)", () => {
    expect(songScreen("/bands/7/lists/3/songs/5")).toEqual({ back: "/bands/7/lists/3" });
    expect(songScreen("/bands/7/lists/3/songs/5/notes")).toEqual({ back: "/bands/7/lists/3" });
  });

  it("нова пісня, зібрання й інші екрани — не пісня, бар є", () => {
    expect(songScreen("/bands/7/songs/new")).toBeNull();
    expect(songScreen("/bands/7/songs/new/from-scratch")).toBeNull();
    expect(songScreen("/bands/7/lists/3/gathering")).toBeNull();
    expect(songScreen("/bands/7/lists/3")).toBeNull();
    expect(songScreen("/")).toBeNull();
  });
});
