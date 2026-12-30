/**
 * Вмикачі програвача доріжок — одні на редактори вокалу, табів і кахона: пристрій
 * пам'ятає їх для всіх пісень. Окремо від автоскролу — там відлік чує весь гурт.
 */
import { deviceFlag } from "#utils/deviceFlag";

/** Такт відліку перед ▶ (`PLAY-69`). */
export const countIn = deviceFlag("vocal-count-in", true);
/** Метроном, поки грає (`PLAY-71`). */
export const click = deviceFlag("vocal-click", false);
