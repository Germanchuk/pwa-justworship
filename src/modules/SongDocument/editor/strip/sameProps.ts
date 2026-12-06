/**
 * Порівняння пропсів для `memo` у смузі: усі — як є (`Object.is`), крім
 * названих — масивів, що щоразу нові; їх порівнюють за відбитком, який
 * передають поруч окремим пропсом-рядком (`marksKey`, `piecesKey`…).
 */
export const sameProps =
  <P extends object>(...skip: (keyof P)[]) =>
  (a: P, b: P) => {
    const keys = Object.keys(a) as (keyof P)[];
    return keys.length === Object.keys(b).length && keys.every((k) => skip.includes(k) || Object.is(a[k], b[k]));
  };
