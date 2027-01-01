import { fetchAPI } from "#utils/fetch-api";

/**
 * Роль у гурті. Лідер — той, хто гурт створив, чи кому його передали; адміна
 * призначає лідер; гість — обмежений учасник (поки що лише мітка, доступ у
 * нього такий самий). Решта — учасники.
 */
export type BandRole = "leader" | "admin" | "member" | "guest";

export const BAND_ROLE_LABEL: Record<BandRole, string> = {
  leader: "лідер",
  admin: "адмін",
  member: "учасник",
  guest: "гість",
};

/** Запрошує й прибирає людей (`BAND-31`). */
export const managesPeople = (role?: BandRole) => role === "leader" || role === "admin";

/** Кого з такою роллю можна прибрати: лідера — нікому, адміна — лише лідеру (`BAND-56`). Як на сервері. */
export const canRemove = (role: BandRole | undefined, target: BandRole) =>
  managesPeople(role) && target !== "leader" && (role === "leader" || target !== "admin");

export type BandMember = {
  id: number | string;
  /** Ключ у документах пісні (ADR-0020); на екран — `personName`. */
  username: string;
  /** Ім'я з Google (`ACC-23`); `null` — акаунт ще без Google. */
  name?: string | null;
  role: BandRole;
  /** Запрошений: місце в складі є, акаунта ще немає (`BAND-49`). `id` тоді відʼємний. */
  invited?: true;
  /** Ключі, під якими людині лишали примітки до реєстрації (ADR-0052). */
  formerKeys?: string[];
};

/** Запрошення, як його бачать лідер і адміни (`BAND-52`). */
export type BandInvite = { id: number; name: string; email: string | null; token: string };

/** Що вийшло із запрошення: нове місце, людина вже в складі чи «це наявний акаунт — додати?». */
export type InviteResult = { invite?: BandInvite; added?: true; account?: { username: string; name: string | null } };

export const bandApi = {
  // Створює гурт і робить автора його лідером.
  create: (
    name: string,
  ): Promise<{ data: { id: number; name: string; role: BandRole } }> =>
    fetchAPI(
      "/bands/new",
      {},
      {
        method: "POST",
        body: JSON.stringify({ data: { name } }),
      },
    ),

  // `avoidGlobalLoader` — список тягнеться фоном при вході в режим приміток,
  // глобальний лоадер на всю сторінку тут був би зайвим миготінням.
  getMembers: (bandId: number | string): Promise<{ data: BandMember[] }> =>
    fetchAPI(`/bands/${bandId}/members`, {}, {}, true),

  // Запрошення (лідер, адмін). `addExisting` — підтверджено, що знайдений за
  // поштою акаунт — та сама людина (`BAND-53`).
  getInvites: (bandId: number | string): Promise<{ data: BandInvite[] }> => fetchAPI(`/bands/${bandId}/invites`, {}, {}, true),
  invite: (
    bandId: number | string,
    data: { name: string; email: string; addExisting?: boolean },
  ): Promise<{ data: InviteResult }> =>
    fetchAPI(`/bands/${bandId}/invites`, {}, { method: "POST", body: JSON.stringify({ data }) }),
  cancelInvite: (bandId: number | string, inviteId: number): Promise<unknown> =>
    fetchAPI(`/bands/${bandId}/invites/${inviteId}`, {}, { method: "DELETE" }),
  acceptInvite: (token: string): Promise<{ data: { bandId: number } }> =>
    fetchAPI(`/invites/${token}/accept`, {}, { method: "POST" }),

  // Призначити чи зняти адміна — лише лідер (`BAND-63`).
  setAdmin: (bandId: number | string, userId: number | string, admin: boolean): Promise<unknown> =>
    fetchAPI(`/bands/${bandId}/members/${userId}/admin`, {}, { method: "PUT", body: JSON.stringify({ data: { admin } }) }),

  // Прибрати людину (лідер, адмін) і вийти самому; лідер називає наступного.
  removeMember: (bandId: number | string, userId: number | string): Promise<unknown> =>
    fetchAPI(`/bands/${bandId}/members/${userId}`, {}, { method: "DELETE" }),
  leave: (bandId: number | string, newLeaderId?: number): Promise<unknown> =>
    fetchAPI(`/bands/${bandId}/leave`, {}, { method: "POST", body: JSON.stringify({ data: { newLeaderId } }) }),

  // Видалення гурту. На сервері це архівація: гурт зникає з застосунку, але
  // пісні й списки лишаються цілими. Доступно лише лідеру.
  archive: (
    bandId: number | string,
  ): Promise<{ data: { id: number; deletedAt: string } }> =>
    fetchAPI(`/bands/${bandId}/archive`, {}, { method: "PUT" }),

  // Призначити (userId) або зняти (null) хоста звуку гурту.
  // `headers` тут НЕ передаємо: fetchAPI розгортає options поверх дефолтів і
  // власний headers затер би Authorization разом із Content-Type.
  setAudioHost: (
    bandId: number | string,
    userId: number | string | null,
  ): Promise<{ data: { id: number; audioHostUserId: number | null } }> =>
    fetchAPI(
      `/bands/${bandId}/audioHost`,
      {},
      {
        method: "PUT",
        body: JSON.stringify({ data: { userId } }),
      },
      true,
    ),
};
