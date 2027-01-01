/**
 * Колишні ключі акаунтів (ADR-0052). Запрошеному в гурт лишають примітки ще до
 * реєстрації — під ключем запрошення. Новий акаунт цей ключ і отримує, а от
 * людина, що прийшла за посиланням з наявним акаунтом, має свій. Тоді ключ
 * запрошення стає її колишнім: у піснях він лишається як є (відкриття пісні її
 * не переписує), а читаємо його як теперішній.
 */
type Keyed = { username?: string | null; formerKeys?: readonly string[] | null };

const current = new Map<string, string>();

export function rememberKeys(people: readonly Keyed[]) {
  for (const { username, formerKeys } of people) {
    if (username) formerKeys?.forEach((key) => current.set(key, username));
  }
}

/** Ключ, під яким людина тепер; незнайомий — як є. */
export const currentKey = (key: string): string => current.get(key) ?? key;

/** Примітка з теперішніми ключами; нічого міняти — той самий обʼєкт. */
export function withCurrentKeys<T extends { author: string; visibleFor: string[] }>(note: T): T {
  if (!current.has(note.author) && !note.visibleFor.some((key) => current.has(key))) return note;
  return { ...note, author: currentKey(note.author), visibleFor: [...new Set(note.visibleFor.map(currentKey))] };
}
