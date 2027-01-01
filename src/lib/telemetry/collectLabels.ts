const CYRILLIC = /[а-яіїєґ]/i;

/**
 * Підписи, буквально написані в коді інтерфейсу (`TEL-5`): телеметрія надсилає
 * підпис кнопки, лише якщо він тут є. Назви пісень, імена й слова в код не
 * вписані, тож назовні не йдуть — і нова кнопка з імʼям теж, без жодної згадки
 * про неї. Від шаблону `Дії: ${імʼя}` лишається сталий початок.
 */
export function collectLabels(sources: string[]): { labels: string[]; heads: string[] } {
  const labels = new Set<string>();
  const heads = new Set<string>();
  const add = (to: Set<string>, text: string) => CYRILLIC.test(text) && to.add(text.replace(/\s+/g, " ").trim());
  for (const code of sources) {
    for (const [, text] of code.matchAll(/"([^"\n]{1,60})"/g)) add(labels, text);
    for (const [, text] of code.matchAll(/>\s*([^<>{}\n]{1,60}?)\s*</g)) add(labels, text);
    for (const [, text] of code.matchAll(/`([^`$\n]{3,40})\$\{/g)) add(heads, text);
  }
  return { labels: [...labels].sort(), heads: [...heads].sort() };
}
