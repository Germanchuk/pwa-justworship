/**
 * Іконка доріжки за видом — одна на застосунок: вибір доріжок у шапці пісні й
 * поле доріжок горизонтального формату (там таби й кахон підписані назвами
 * ліній, іконка — решті). Поки що з lucide; повний список іконок проєкту —
 * `justworship-meta/.scratch/icons/inventory.md`.
 */
import { ArrowDownUp, ChartNoAxesGantt, Clock, Drum, Guitar, Megaphone, Mic, MicVocal, Milestone, Music2, Piano, UsersRound, type LucideIcon } from "lucide-react";
import type { LaneKind } from "../model";

export const LANE_ICON: Record<LaneKind, LucideIcon> = {
  words: MicVocal, // слова — те, що співають
  chords: Music2, // акорди (власної іконки акорду в наборі немає)
  text: Megaphone, // вигуки
  vocal: Mic, // ноти на склади слів
  blocks: ChartNoAxesGantt, // прямокутники — смуги на сітці, як діаграма Ганта
  tab: Guitar,
  cajon: Drum,
  guitar: ArrowDownUp, // бій: удари вниз і вгору
  piano: Piano, // piano roll
};

/** Ряд структурних приміток у смузі — як доріжка: вказівник, звідки почалась частина пісні. */
export const SECTION_ICON: LucideIcon = Milestone;
/** Загальна доріжка динаміки в смузі — динаміка всього гурту (доріжки учасників — іменами). */
export const SHARED_DYNAMICS_ICON: LucideIcon = UsersRound;
/** Таймлайн смуги (такти пісні наскрізно) — теж як доріжка. */
export const TIMELINE_ICON: LucideIcon = Clock;
