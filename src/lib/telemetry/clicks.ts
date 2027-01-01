import ui from "virtual:ui-labels";

import { screenOf } from "./scrub";

const LABELS = new Set(ui.labels);
const CONTROL = "button, a, label, summary, input[type=checkbox], input[type=radio], [role=button], [role=switch], [role=tab], [role=option], [role^=menuitem]";

/** Підпис, якщо він написаний у коді інтерфейсу; інакше це чиєсь імʼя, назва чи слова (`TEL-5`). */
export function knownLabel(raw: string | null | undefined): string | undefined {
  const text = raw?.replace(/\s+/g, " ").trim();
  if (!text) return undefined;
  if (LABELS.has(text)) return text;
  const head = ui.heads.find((start) => text.startsWith(start));
  return head && `${head}…`;
}

/** Що натиснули; повз кнопки й посилання — нічого. */
export function controlOf(target: EventTarget | null) {
  const el = target instanceof Element ? target.closest(CONTROL) : null;
  if (!el) return null;
  const label = knownLabel(el.getAttribute("aria-label")) ?? knownLabel(el.textContent) ?? knownLabel(el.getAttribute("title"));
  const to = el instanceof HTMLAnchorElement && el.origin === location.origin ? screenOf(el.pathname) : undefined;
  return { label, to, control: el.getAttribute("role") ?? el.tagName.toLowerCase() };
}

/** Меню Radix відкривається вже на дотик і глушить `click` — його кнопку ловимо раніше. */
const OPENS_ON_PRESS = '[aria-haspopup="menu"][data-state]';

export function watchClicks(onClick: (control: NonNullable<ReturnType<typeof controlOf>>) => void) {
  const listen = (type: "click" | "pointerdown") =>
    document.addEventListener(
      type,
      (e) => {
        const control = controlOf(e.target);
        const early = e.target instanceof Element && !!e.target.closest(OPENS_ON_PRESS);
        if (control && early === (type === "pointerdown")) onClick(control);
      },
      true,
    );
  listen("click");
  listen("pointerdown");
}
