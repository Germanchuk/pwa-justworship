/** Як виглядає динаміка: кольори кроків на смужці й у блоках задумів. */
import { getDynamicsStepColor, SILENCE, type DynamicsStepKey } from "../../model";

/** Задум без кольору — лише коментар: нейтральна смужка, щоб було куди клікнути. */
export const NO_COLOR = "rgba(120, 95, 50, 0.35)";
/** Одна ширина в усіх режимах. Не вужче за плитку тиші — інакше косих рисок не видно. */
export const STRIP_WIDTH = 8;

/** Тиша — закреслена лінія: тонка вертикаль, яку перетинають косі риски. Плитка 8×16, повторюється вниз. */
export const silenceTile = (ink: string) =>
  `url("data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns='http://www.w3.org/2000/svg' width='8' height='16'><g stroke='${ink}'><line x1='4' y1='0' x2='4' y2='16' stroke-width='2'/><line x1='0' y1='11' x2='8' y2='5' stroke-width='1.5'/></g></svg>`,
  )}") center top / 8px 16px repeat-y`;

export const stripBackground = (key: DynamicsStepKey | null) => {
  if (!key) return NO_COLOR;
  return key === SILENCE ? silenceTile(getDynamicsStepColor(key)) : getDynamicsStepColor(key);
};


/**
 * Блок задуму в смузі: блідий колір кроку з рамкою трохи темнішою; тиша —
 * косі риски; без кроку (лише коментар) — папір і пунктир.
 */
export function blockLook(key: DynamicsStepKey | null): { background: string; borderColor: string; borderStyle?: string } {
  if (!key) return { background: "rgba(255, 255, 255, 0.7)", borderColor: "rgba(120, 95, 50, 0.45)", borderStyle: "dashed" };
  const color = getDynamicsStepColor(key);
  if (key === SILENCE) return { background: `repeating-linear-gradient(135deg, ${color}55 0 2px, transparent 2px 7px), #f3f4f6`, borderColor: color };
  return { background: `${color}cc`, borderColor: color };
}
