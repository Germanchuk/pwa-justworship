/**
 * Кеш читань моделі на одну ревізію документа. Смуга на кожне перемальовування
 * питає `layout`, `lineLength`… тисячі разів, а документ між правками той
 * самий: поки він не змінився, відповідь — з кешу.
 *
 * Ревізія росте на початку кожної транзакції — своєї правки, чужої, лагодження.
 * Усередині транзакції кешу немає зовсім (читаємо наживо): документ саме
 * міняється. Поза транзакцією документ змінитись не може, тож кеш свіжий.
 */
import * as Y from "yjs";

const revisions = new WeakMap<Y.Doc, { n: number }>();

/** Ревізія документа; `null` — документ саме міняється (чи його ще немає): не кешувати. */
function revisionOf(doc: Y.Doc | null): number | null {
  if (!doc || doc._transaction) return null;
  let rev = revisions.get(doc);
  if (!rev) {
    const r = { n: 0 };
    doc.on("beforeTransaction", () => void r.n++);
    revisions.set(doc, (rev = r));
  }
  return rev.n;
}

/**
 * `fn(key, arg)`, запам'ятоване для `key` (тип документа) на ревізію його
 * документа; `arg` — рядок (розмір такту), з іншим — рахуємо заново.
 */
export function memoOnDoc<K extends Y.AbstractType<unknown>, T>(fn: (key: K, arg: string) => T): (key: K, arg?: string) => T {
  const cache = new WeakMap<K, { rev: number; arg: string; value: T }>();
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
