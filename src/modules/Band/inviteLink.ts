import { fetchAPI } from "#utils/fetch-api";
import { bandPath, invitePath, Routes } from "#constants/routes";

/**
 * Особисте запрошення в гурт (`BAND-52`, `BAND-54`). Хто відкрив посилання без
 * входу, спершу йде до Google й повертається вже іншою адресою — тому
 * запрошення чекає в браузері.
 */
const KEY = "jw.invite";
const TTL_MS = 60 * 60_000;

export type InviteInfo = { name: string; band: { id: number; name: string } };

export const getInvite = async (token: string): Promise<InviteInfo> => (await fetchAPI(`/invites/${token}`, {}, { headers: {} }, true)).data;

export const inviteUrl = (token: string) => window.location.origin + invitePath(token);

/** Запрошення з вставленого тексту: саме посилання чи повідомлення з ним. */
export const tokenIn = (text: string): string | null => /\/invite\/([\w-]{20,})/.exec(text)?.[1] ?? null;

export const keepInvite = (token: string) => localStorage.setItem(KEY, JSON.stringify({ token, at: Date.now() }));
export const forgetInvite = () => localStorage.removeItem(KEY);

export function keptInvite(): string | null {
  try {
    const kept = JSON.parse(localStorage.getItem(KEY) ?? "null") as { token: string; at: number } | null;
    if (kept && Date.now() - kept.at < TTL_MS) return kept.token;
  } catch {
    // зіпсований запис — як і нема
  }
  forgetInvite();
  return null;
}

/**
 * Куди після входу: у гурт, у склад якого щойно потрапили; на запрошення, що
 * чекає; інакше — на головний екран.
 */
export function landingPath(joinedBandId?: number | null): string {
  const token = keptInvite();
  forgetInvite();
  if (joinedBandId) return bandPath.home(joinedBandId);
  return token ? invitePath(token) : Routes.Root;
}

const ERROR_TEXT: Record<string, string> = {
  "invite-expired": "Запрошення вже не діє: його використали або скасували. Попросіть нове.",
  "already-member": "Ця людина вже в гурті.",
  "already-invited": "Цю пошту вже запрошено.",
  "bad-email": "Це не схоже на адресу пошти.",
  empty: "Вкажіть імʼя або пошту.",
  "long-name": "Імʼя — не довше за 60 символів.",
  "leader-only": "Це може лише лідер гурту.",
  "need-leader": "Оберіть, хто буде лідером.",
  "last-member": "Ви в гурті одні. Гурт можна лише видалити.",
  "not-member": "Цієї людини вже немає в гурті.",
};

export const bandErrorText = (error: unknown): string =>
  ERROR_TEXT[(error as { code?: string })?.code ?? ""] ?? "Не вийшло. Перевірте звʼязок і спробуйте ще раз.";
