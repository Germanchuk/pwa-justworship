/**
 * Кеш читань моделі на одну ревізію документа. Смуга на кожне перемальовування
 * питає `layout`, `lineLength`… тисячі разів, а документ між правками той
 * самий: поки він не змінився, відповідь — з кешу.
 *
 * Ревізія росте на початку кожної транзакції — своєї правки, чужої, лагодження.
 * Усередині транзакції документ міняється між читаннями, тож там ревізія — ще й
 * скільки вже вставлено та стерто: інших змін у Yjs немає. Без цього правка, що
 * переписує всю пісню (`placeTaps`), перечитувала б її сотні разів. Поза
 * транзакцією документ змінитись не може, тож кеш свіжий.
 */
import * as Y from "yjs";

const revisions = new WeakMap<Y.Doc, { n: number }>();

/** Ревізія документа; `null` — документа ще немає: не кешувати. */
function revisionOf(doc: Y.Doc | null): string | null {
  if (!doc) return null;
  let rev = revisions.get(doc);
  if (!rev) {
    const r = { n: 0 };
    doc.on("beforeTransaction", () => void r.n++);
    revisions.set(doc, (rev = r));
  }
  const now = doc._transaction;
  if (!now) return `${rev.n}`;
  let [inserted, deleted] = [0, 0];
  doc.store.clients.forEach((_, client) => (inserted += Y.getState(doc.store, client)));
  now.deleteSet.clients.forEach((items) => (deleted += items.length));
  return `${rev.n}:${inserted}:${deleted}`;
}

/**
 * `fn(key, arg)`, запам'ятоване для `key` (тип документа) на ревізію його
 * документа; `arg` — рядок (розмір такту), з іншим — рахуємо заново.
 */
export function memoOnDoc<K extends Y.AbstractType<unknown>, T>(fn: (key: K, arg: string) => T): (key: K, arg?: string) => T {
  const cache = new WeakMap<K, { rev: string; arg: string; value: T }>();
  return (key, arg = "") => {
    const rev = revisionOf(key.doc);
    if (rev === null) return fn(key, arg);
    const hit = cache.get(key);
    if (hit && hit.rev === rev && hit.arg === arg) return hit.value;
    const value = fn(key, arg);
    cache.set(key, { rev, arg, value });
    return value;
  };
}
