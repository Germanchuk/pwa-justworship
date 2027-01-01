import { getStrapiURL } from "#utils/fetch-api";
import { AuthError, refusalCode } from "#modules/AuthenticatedUser/googleAuth";

/** Старий вхід нікнеймом (`ACC-7`); привʼязаному акаунту сервер відмовляє `google-only`. */
export async function loginUser({ username, password }) {
  let response: Response;
  try {
    response = await fetch(getStrapiURL("/api/auth/local"), {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        identifier: username,
        password,
      }),
    });
  } catch {
    throw new AuthError("offline");
  }
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new AuthError(refusalCode(response.status, data, "bad-credentials"));
  }
  return data;
}
