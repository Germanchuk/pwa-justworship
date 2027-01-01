import { describe, expect, it } from "vitest";

import { AuthError, authErrorText, refusalCode } from "./googleAuth";

/** Текст, який побачить людина на старому вході за такою відповіддю сервера. */
const loginText = (status: number, body: unknown) =>
  authErrorText(new AuthError(refusalCode(status, body, "bad-credentials")));

describe("refusalCode (ACC-34)", () => {
  it("keeps wrong nickname and wrong password one message (ACC-9)", () => {
    const body = { error: { message: "Invalid identifier or password", details: {} } };
    expect(loginText(400, body)).toBe("Невірний нікнейм або пароль.");
  });
  it("does not blame the password for a server failure", () => {
    expect(loginText(500, { error: { message: "Internal Server Error" } })).toMatch(/^Сервер зараз не відповідає/);
    expect(loginText(502, null)).toMatch(/^Сервер зараз не відповідає/);
  });
  it("says a blocked account is blocked", () => {
    const body = { error: { message: "Your account has been blocked by an administrator", details: {} } };
    expect(loginText(400, body)).toBe("Акаунт заблоковано.");
  });
  it("prefers the reason the server named", () => {
    expect(refusalCode(400, { error: { details: { code: "google-only" } } }, "bad-credentials")).toBe("google-only");
    expect(refusalCode(429, null, "failed")).toBe("busy");
    expect(refusalCode(400, null, "failed")).toBe("failed");
  });
});
