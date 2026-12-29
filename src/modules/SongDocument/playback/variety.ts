/** Живий удар: той самий семпл двічі поспіль видно на слух одразу («кулемет»), тож наступний — завжди інший. */
export const otherTake = (last: number | undefined, takes: number, random = Math.random) => {
  if (last === undefined) return Math.floor(random() * takes);
  return (last + 1 + Math.floor(random() * (takes - 1))) % takes;
};
/** Сила удару рука від руки ледь різна: 0.89–1 (до 1 дБ); живість — від варіантів семпла. */
export const humanForce = (random = Math.random) => 0.89 + 0.11 * random();
