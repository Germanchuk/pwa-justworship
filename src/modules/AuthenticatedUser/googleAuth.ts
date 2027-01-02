import { getStrapiURL } from "#utils/fetch-api";
import { track } from "@/lib/telemetry";
import { keptInvite, landingPath } from "#modules/Band/inviteLink";

import { clearSession } from "./clearSession";
import { setUser } from "./userSlice";

/**
 * Вхід через Google (ADR-0021): застосунок тримає `secret`, сервер після
 * Google дає шестизначний `proof`. Вікно, що повернулось від Google зі своїм
 * `secret`, забирає вхід саме; окреме вікно Safari (iPhone з іконки) лише
 * показує код, і людина вводить його в застосунку (`ACC-28`).
 */

export type GoogleMode = "login" | "link";

/** Вхід, який чекає на Google. `back` — куди повернутись після привʼязки. */
export type PendingGoogle = { id: string; secret: string; mode: GoogleMode; back: string; at: number };

/** `joinedBandId` — гурт, у який запрошений щойно потрапив (`ACC-33`). */
export type GoogleSession = { jwt: string; user: Record<string, unknown>; joinedBandId?: number | null };
/** Уже в застосунку: куди далі. */
export type SignedIn = { to: string };
/** Google-акаунт, якого застосунок ще не знає (`ACC-24`), чи привʼязка. */
export type GoogleTicket = { ticket: string; name: string | null };

const PENDING_KEY = "jw.google-pending";
/** Як на сервері: далі він цей вхід уже забув. */
const PENDING_TTL_MS = 10 * 60_000;

/** Відмова сервера з причиною (`error.details.code`). */
export class AuthError extends Error {
  constructor(public code: string) {
    super(code);
  }
}

const ERROR_TEXT: Record<string, string> = {
  cancelled: "Вхід у Google скасовано.",
  failed: "Google не підтвердив вхід. Спробуйте ще раз.",
  expired: "Вхід застарів. Почніть ще раз.",
  "bad-proof": "Код не підходить. Перевірте цифри.",
  "not-ready": "Спершу оберіть акаунт у вікні Google.",
  "linked-elsewhere": "Цей Google уже привʼязаний до іншого акаунта. Оберіть інший Google-акаунт.",
  "already-linked": "До цього акаунта вже привʼязаний інший Google.",
  "google-only": "Цей акаунт входить лише через Google.",
  "no-email": "Google не дав адреси пошти. Оберіть інший Google-акаунт.",
  "not-configured": "Вхід через Google ще не налаштований на сервері.",
  blocked: "Акаунт заблоковано.",
  busy: "Забагато входів одночасно. Спробуйте за хвилину.",
  "too-many": "Забагато спроб. Спробуйте за кілька хвилин.",
  offline: "Немає звʼязку з сервером.",
  server: "Сервер зараз не відповідає. Спробуйте за хвилину.",
  "bad-credentials": "Невірний нікнейм або пароль.",
};

export const authErrorText = (error: unknown): string =>
  ERROR_TEXT[error instanceof AuthError ? error.code : String(error)] ?? "Щось пішло не так. Спробуйте ще раз.";

/** Слова самої Strapi про заблокований акаунт: коду причини вона не дає. */
const STRAPI_BLOCKED = "Your account has been blocked by an administrator";

/**
 * Чому сервер відмовив. Збій сервера й блокування — не «невірний пароль» і не
 * «Google не підтвердив»: інакше людина міняла б правильний пароль (`ACC-34`).
 * `otherwise` — причина, коли сервер нічого не пояснив.
 */
export function refusalCode(status: number, body: unknown, otherwise: string): string {
  const error = (body as { error?: { message?: string; details?: { code?: string } } } | null)?.error;
  if (error?.details?.code) return error.details.code;
  if (status === 429) return "too-many";
  if (status >= 500) return "server";
  if (error?.message === STRAPI_BLOCKED) return "blocked";
  return otherwise;
}

async function post<T>(path: string, body: unknown, jwt?: string | null): Promise<T> {
  let response: Response;
  try {
    response = await fetch(getStrapiURL(`/api/google-auth/${path}`), {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(jwt ? { Authorization: `Bearer ${jwt}` } : {}) },
      body: JSON.stringify(body),
    });
  } catch {
    throw new AuthError("offline");
  }
  const json = await response.json().catch(() => null);
  if (!response.ok) {
    throw new AuthError(refusalCode(response.status, json, response.status === 401 ? "unauthorized" : "failed"));
  }
  return json as T;
}

export function readPending(): PendingGoogle | null {
  try {
    const pending = JSON.parse(localStorage.getItem(PENDING_KEY) ?? "null") as PendingGoogle | null;
    if (pending && Date.now() - pending.at < PENDING_TTL_MS) return pending;
  } catch {
    // зіпсований запис — як і нема
  }
  localStorage.removeItem(PENDING_KEY);
  return null;
}

export function clearPending() {
  localStorage.removeItem(PENDING_KEY);
}

/**
 * Запамʼятовує вхід і веде на вибір акаунта Google. Повертає запис, щоб
 * екран одразу показав поле коду: на iPhone з іконки Google відкривається
 * в окремому вікні, а застосунок лишається тут.
 */
export async function goToGoogle(mode: GoogleMode, back = "/"): Promise<PendingGoogle> {
  const { id, secret, url } = await post<{ id: string; secret: string; url: string }>("start", { mode });
  const pending: PendingGoogle = { id, secret, mode, back, at: Date.now() };
  localStorage.setItem(PENDING_KEY, JSON.stringify(pending));
  window.location.assign(url);
  return pending;
}

export const claimGoogle = (pending: PendingGoogle, proof: string) =>
  post<GoogleSession | GoogleTicket>("claim", { id: pending.id, secret: pending.secret, proof: proof.replace(/\D/g, "") });

type Dispatch = (action: unknown) => void;

/** Нова сесія замість старої — як після входу паролем. */
export async function startSession(dispatch: Dispatch, { jwt, user }: GoogleSession) {
  await clearSession(dispatch);
  localStorage.setItem("authToken", jwt);
  dispatch(setUser(user));
  track("signed_in", { method: "google" });
}

/** «Я тут уперше» (`ACC-24`): новий акаунт з цього Google; запрошений — одразу у своєму гурті (`ACC-33`). */
export async function registerWithGoogle(dispatch: Dispatch, ticket: string): Promise<SignedIn> {
  const session = await post<GoogleSession>("register", { ticket, invite: keptInvite() });
  await startSession(dispatch, session);
  return { to: landingPath(session.joinedBandId) };
}

/** Привʼязує Google до акаунта, в якому людина зараз (`ACC-25`). */
export async function linkGoogle(dispatch: Dispatch, ticket: string) {
  const { user } = await post<{ user: Record<string, unknown> }>("link", { ticket }, localStorage.getItem("authToken"));
  dispatch(setUser(user));
}

/**
 * Що вийшло з Google: `SignedIn` — уже в застосунку, `linked` — Google
 * привʼязано, квиток — незнайомий Google на вході (`ACC-24`).
 */
export async function settleGoogle(
  dispatch: Dispatch,
  pending: PendingGoogle,
  proof: string,
): Promise<SignedIn | "linked" | GoogleTicket> {
  let result: GoogleSession | GoogleTicket;
  try {
    result = await claimGoogle(pending, proof);
  } catch (error) {
    // Хибний код можна ввести ще раз, а ліміт спроб (`ACC-35`) — перечекати; решта — вхід почати заново.
    if (!(error instanceof AuthError) || !["bad-proof", "not-ready", "offline", "too-many"].includes(error.code)) clearPending();
    throw error;
  }
  clearPending();
  if ("jwt" in result) {
    await startSession(dispatch, result);
    return { to: landingPath(result.joinedBandId) };
  }
  if (pending.mode === "link") {
    await linkGoogle(dispatch, result.ticket);
    return "linked";
  }
  return result;
}
