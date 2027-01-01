import { describe, expect, it, vi } from "vitest";
import type { CaptureResult } from "posthog-js";

import { knownLabel } from "./clicks";
import { collectLabels } from "./collectLabels";
import { actionOf, apiPath } from "./requests";
import { beforeSend, personId, placeOf, screenOf, scrubMessage } from "./scrub";

vi.stubGlobal("location", { origin: "https://justworship.uk" });

describe("адреси (TEL-5)", () => {
  it("номери й ключі замінено, сталі частини лишились", () => {
    expect(screenOf("/bands/7/songs/208/edit")).toBe("/bands/:id/songs/:id/edit");
    expect(screenOf("/bands/7/lists/3/gathering")).toBe("/bands/:id/lists/:id/gathering");
    expect(screenOf("/invite/s3cret-token")).toBe("/invite/:id");
    expect(screenOf("/")).toBe("/");
  });

  it("номери гурту, пісні й списку — окремо", () => {
    expect(placeOf("/bands/7/lists/3/songs/208")).toMatchObject({ band_id: 7, list_id: 3, song_id: 208 });
    expect(placeOf("/bands/new").band_id).toBeUndefined();
  });
});

describe("дії із запитів (TEL-3)", () => {
  it("впізнає дію, читання — не дія", () => {
    expect(actionOf("POST", "/bands/7/songs")).toBe("song_added");
    expect(actionOf("PUT", "/bands/7/lists/3")).toBe("list_changed");
    expect(actionOf("POST", "/invites/s3cret/accept")).toBe("invite_accepted");
    expect(actionOf("GET", "/bands/7/songs")).toBeUndefined();
  });

  it("ключ запрошення в адресі запиту не лишається", () => {
    expect(apiPath("/invites/s3cret?x=1")).toBe("/invites/:id");
  });
});

describe("підписи (TEL-5)", () => {
  it("з коду беруться написані підписи й сталі початки шаблонів", () => {
    const { labels, heads } = collectLabels(['<b aria-label="Дрон" title={`Дії: ${name}`}>Нова доріжка</b><i>{song.name}</i>']);
    expect(labels).toEqual(["Дрон", "Нова доріжка"]);
    expect(heads).toEqual(["Дії:"]);
  });

  it("чуже імʼя чи назва — без підпису", () => {
    expect(knownLabel("Автоскрол")).toBe("Автоскрол");
    expect(knownLabel("Дії: Оля Коваль")).toBe("Дії:…");
    expect(knownLabel("Оля Коваль")).toBeUndefined();
    expect(knownLabel("Великий Бог наш")).toBeUndefined();
  });
});

describe("останній шлюз (TEL-4, TEL-5)", () => {
  it("повідомлення помилки — без вмісту", () => {
    const text = scrubMessage('Cannot find a descendant at path [0,1] in node: {"children":[{"text":"Святий Господь"}]} «Оля» olya@mail.com https://x.y/invite/k');
    expect(text).not.toMatch(/Святий|Оля|olya|invite/);
  });

  it("адреса, реферер і імʼя людини не проходять", () => {
    const sent = beforeSend({
      uuid: "u",
      event: "click",
      properties: { $current_url: "https://justworship.uk/invite/s3cret", $referrer: "https://r", $title: "t", title: "Назва пісні", $browser: "Safari", screen: "/invite/:id", band_id: 7 },
      $set: { name: "Оля" },
      $set_once: { $initial_current_url: "https://justworship.uk/auth/google?proof=123" },
    } as CaptureResult, { environment: "preprod" });
    expect(JSON.stringify(sent)).not.toMatch(/s3cret|Оля|proof|https:\/\/r/);
    expect(sent?.properties).toEqual({
      environment: "preprod",
      $browser: "Safari",
      screen: "/invite/:id",
      band_id: 7,
      $pathname: "/invite/:id",
      $current_url: "https://justworship.uk/invite/:id",
    });
  });

  it("про людину проходить лише нікнейм — і з входом, і з уже відомим номером (TEL-4)", () => {
    const set = { username: "olia", name: "Оля Коваль", email: "olya@mail.com" };
    const signedIn = beforeSend({ uuid: "u", event: "$identify", properties: {}, $set: set } as CaptureResult, { environment: "prod" });
    const known = beforeSend({ uuid: "u", event: "$set", properties: { $set: set, $set_once: set } } as unknown as CaptureResult, { environment: "prod" });
    expect(signedIn?.$set).toEqual({ username: "olia" });
    expect(known?.properties).toEqual({ $set: { username: "olia" }, environment: "prod" });
  });

  it("службова подія бібліотеки теж має середовище, а людина з препроду — не та, що в проді (TEL-8)", () => {
    const sent = beforeSend({ uuid: "u", event: "$identify", properties: { distinct_id: "preprod-28" } } as CaptureResult, { environment: "preprod" });
    expect(sent?.properties.environment).toBe("preprod");
    expect(personId(28, "prod")).toBe("28");
    expect(personId(28, "preprod")).toBe("preprod-28");
  });
});
