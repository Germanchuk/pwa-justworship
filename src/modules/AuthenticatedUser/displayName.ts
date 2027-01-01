import { currentKey } from "@/lib/accountKeys";

/**
 * Ключ акаунта (`username`) — для документів пісні, на екрані — ім'я з Google
 * (`ACC-23`, ADR-0020). Один на весь застосунок перехід «ключ → що показати».
 */
export type Person = { username?: string | null; name?: string | null };

/** Google не дав імені, а ключ людині нічого не скаже (`ACC-31`). */
export const NAMELESS = "Учасник";

/** Ключ нового акаунта: `u-` + 10 символів. Старі ключі — колишні нікнейми. */
const isGeneratedKey = (key: string) => /^u-[a-z0-9]{10}$/.test(key);

/** Ім'я з Google; акаунт без Google — старим нікнеймом. */
export function personName(person: Person | null | undefined): string {
  const name = person?.name?.trim();
  if (name) return name;
  const key = person?.username ?? "";
  return key && !isGeneratedKey(key) ? key : NAMELESS;
}

/** Ім'я за ключем серед відомих людей; незнайомий старий ключ — як є. */
export function nameOfKey(key: string, people: readonly (Person | null | undefined)[]): string {
  const now = currentKey(key);
  return personName(people.find((p) => p?.username === now) ?? { username: now });
}

/** Ініціали для кружечка: перші літери двох слів імені, інакше дві перші літери. */
export function initials(person: Person | null | undefined): string {
  const words = personName(person).split(/\s+/).filter(Boolean);
  const letters = words.length > 1 ? [...words[0]][0] + [...words[1]][0] : [...(words[0] ?? "")].slice(0, 2).join("");
  return letters.toUpperCase();
}
