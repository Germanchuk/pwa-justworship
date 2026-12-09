/**
 * Автоскрол на екрані (`changes/autoscroll/`, ADR-0012) — однаково у
 * вертикальному редакторі (рядки згори вниз) і в горизонтальному (смуга
 * вбік), щоб на репетиції всі були на одному рядку, хоч би як тримали
 * телефон (Герман 2026-12-09).
 *
 *   кнопка:  [⌄⌄] / [»]  біля дрона, лише в читанні; іде — залита, тап — стоп;
 *            на такт відліку на ній долі, що лишились: 4 3 2 1
 *   рядок:   вертикально — кружечок перед рядком, рядок по центру екрана;
 *            смуга — підсвічені такти рядка на таймлайні, рядок біля лівого краю
 *   край:    тонка синя тінь у тих, хто слідує; бурштинова з боків — у того,
 *            з чийого пристрою стартували
 *
 * Мінімальна версія (Герман 2026-12-09): стартує будь-хто, зупиняє будь-хто,
 * слідують усі на пісні в читанні. Без «удвічі швидше» й без «скрол того, хто
 * стартував, рухає гурт» — вони лишаються в зміні.
 */
import { useEffect, useState, type RefObject } from "react";
import { ChevronsDown, ChevronsRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useBandOnline } from "#modules/Band/room/useBandRoom";
import { useSongMode } from "#modules/SingleSong/mode";
import { useSongId } from "#modules/SingleSong/redux/selectors";
import { MENU_TILE } from "#modules/SingleSong/components/SongControls/tile";
import { DEFAULT_BPM } from "#modules/SingleSong/services/songChords/songDefaults";
import { readMeta, type Song } from "../model";
import { STRIP_GUTTER } from "../editor/strip/Strip";
import { autoscrollChannel, DEVICE_ID, useAutoscrollRun } from "./channel";
import { barMs, phaseAt, phaseKey, timedLines, type AutoscrollRun, type Phase } from "./run";

/** Де пісня: рядки згори вниз (вертикальний редактор) чи смуга вбік (горизонтальний). */
type Where = "rows" | "strip";
type Box = RefObject<HTMLElement | null>;

const ROWS = "[data-song-editor] .song-row[data-line]";
const BLUE = "rgb(59 130 246)";

/** Як часто перераховувати позицію: рядок триває секунди, а долю відліку треба блимнути вчасно. */
const TICK_MS = 50;

/** Фаза автоскролу на цій пісні; `null` — не йде (чи в пісні немає рядків, що звучать). */
function usePhase(song: Song | null, run: AutoscrollRun | null): Phase | null {
  const [state, setState] = useState<{ run: AutoscrollRun; phase: Phase } | null>(null);
  useEffect(() => {
    if (!song || !run) return setState(null);
    let key: string | null = null;
    const tick = () => {
      const lines = timedLines(song);
      const phase = lines.length ? phaseAt(run, Date.now(), lines) : null;
      if (phaseKey(phase) === key) return;
      key = phaseKey(phase);
      setState(phase && { run, phase });
    };
    tick();
    const timer = window.setInterval(tick, TICK_MS);
    return () => window.clearInterval(timer);
  }, [song, run]);
  // На новий запис стара фаза ще один рендер лежить у стані — її не показуємо.
  return state && state.run === run ? state.phase : null;
}

/**
 * Рядок, з якого стартувати: вертикально — біля центру екрана (а поки видно
 * початок пісні — перший); у смузі — біля лівого краю, як «грати» (`PLAY-50`).
 */
function lineHere(where: Where, box: HTMLElement | null): number | null {
  if (where === "rows") {
    const rows = Array.from(document.querySelectorAll<HTMLElement>(ROWS)).filter((r) => Number(r.dataset.line) >= 0);
    if (!rows.length) return null;
    if (rows[0].getBoundingClientRect().top >= 0) return Number(rows[0].dataset.line);
    const y = window.innerHeight / 2;
    return Number((rows.find((r) => r.getBoundingClientRect().bottom > y) ?? rows[rows.length - 1]).dataset.line);
  }
  if (!box) return null;
  const x = box.getBoundingClientRect().left + STRIP_GUTTER + 1;
  const hit = Array.from(box.querySelectorAll<HTMLElement>("[data-strip-line]")).find((c) => c.getBoundingClientRect().right > x);
  return hit ? Number(hit.dataset.stripLine) : null;
}

/** Підвезти рядок `ln`: вертикально — до центру екрана, у смузі — до лівого краю (за полем доріжок). */
function bringLine(where: Where, ln: number, box: HTMLElement | null) {
  if (where === "rows") {
    document.querySelector<HTMLElement>(`[data-song-editor] .song-row[data-line="${ln}"]`)?.scrollIntoView({ block: "center", behavior: "smooth" });
    return;
  }
  const cell = box?.querySelector<HTMLElement>(`[data-strip-line="${ln}"]`);
  if (!box || !cell) return;
  const left = cell.getBoundingClientRect().left - box.getBoundingClientRect().left + box.scrollLeft - STRIP_GUTTER;
  box.scrollTo({ left: Math.max(0, left), behavior: "smooth" });
}

/**
 * Мітка рядка — стилем за номером, а не атрибутом на вузлі: рядки
 * перемальовуються, а правило лишається. На відліку мітка блимає на кожну долю.
 */
function markCss(where: Where, ln: number, on: boolean) {
  const alpha = on ? 1 : 0.15;
  if (where === "rows")
    return `[data-song-editor] .song-row[data-line="${ln}"]::before { content: ""; position: absolute; left: 4px; top: 10px; width: 9px; height: 9px; border-radius: 9999px; background: ${BLUE}; opacity: ${alpha}; pointer-events: none; z-index: 2; }`;
  return `[data-strip-line="${ln}"] { background: rgb(59 130 246 / ${0.18 * alpha}); box-shadow: inset 0 -3px 0 rgb(59 130 246 / ${alpha}); }`;
}

const AMBER = "rgb(245 158 11 / 0.55)";
const AMBER_GLOW = "rgb(245 158 11 / 0.45)";
const EDGE = {
  // Лише ліворуч і праворуч: від'ємний розкид ховає тінь зверху й знизу (`SCROLL-29`).
  starter: [`inset 3px 0 0 ${AMBER}`, `inset -3px 0 0 ${AMBER}`, `inset 28px 0 28px -14px ${AMBER_GLOW}`, `inset -28px 0 28px -14px ${AMBER_GLOW}`].join(", "),
  follower: "inset 0 0 0 1px rgb(59 130 246 / 0.35), inset 0 0 16px rgb(59 130 246 / 0.25)",
};

/**
 * Слідування (`SCROLL-19`…`SCROLL-24`): поки автоскрол іде, усі на пісні в
 * читанні їдуть з ним — на кожен новий рядок екран підвозить його сам. Глянути
 * вбік можна, але на наступному рядку екран повернеться (`SCROLL-22`). У правці
 * не захоплює (`SCROLL-20`). Тут же кінець пісні (`SCROLL-10`).
 */
export function AutoscrollFollow({ song, where, scroller }: { song: Song; where: Where; scroller?: Box }) {
  const songId = useSongId();
  const run = useAutoscrollRun(songId ?? null);
  const phase = usePhase(song, run);
  const reading = useSongMode() === "read";
  const mine = run?.device === DEVICE_ID;
  const ended = phase?.kind === "ended";

  // Кінець пісні: стоп пише той, хто стартував; решта — такт по тому: годинник,
  // що спішить, не мусить зупинити гурт раніше, а того, хто стартував, на пісні вже може й не бути.
  useEffect(() => {
    if (!run || !ended || songId == null) return;
    if (mine) return autoscrollChannel().stop(songId);
    const timer = window.setTimeout(() => autoscrollChannel().stop(songId), barMs(run));
    return () => window.clearTimeout(timer);
  }, [run, ended, mine, songId]);

  const ln = reading && phase && phase.kind !== "ended" ? phase.ln : null;
  useEffect(() => {
    if (ln !== null) bringLine(where, ln, scroller?.current ?? null);
  }, [ln, where, scroller]);

  if (!run || !reading || ln === null) return null;
  return (
    <>
      <style>{markCss(where, ln, phase?.kind !== "count-in" || phase.on)}</style>
      <div aria-hidden className="pointer-events-none fixed inset-0 z-[60]" style={{ boxShadow: EDGE[mine ? "starter" : "follower"] }} />
    </>
  );
}

/**
 * Кнопка автоскролу — біля дрона, з ним не повʼязана (`SCROLL-4`), лише в
 * читанні (`SCROLL-5`). Тап — старт звідси (`lineHere`); поки йде — стоп, і
 * зупинити може будь-хто. Без звʼязку з кімнатою гурту неактивна: автоскрол
 * буває лише спільним (`SCROLL-11`).
 */
export function AutoscrollButton({ song, where, scroller, className }: { song: Song | null; where: Where; scroller?: Box; className?: string }) {
  const songId = useSongId();
  const run = useAutoscrollRun(songId ?? null);
  const phase = usePhase(song, run);
  const online = useBandOnline();
  const Icon = where === "rows" ? ChevronsDown : ChevronsRight;

  const toggle = () => {
    if (songId == null || !song) return;
    if (run) return autoscrollChannel().stop(songId);
    const line = lineHere(where, scroller?.current ?? null);
    if (line === null) return;
    const { bpm, timeSignature } = readMeta(song.doc);
    autoscrollChannel().start(songId, {
      line,
      startedAt: Date.now(),
      bpm: bpm > 0 ? bpm : DEFAULT_BPM,
      timeSignature: /^\d+\/\d+$/.test(timeSignature) ? timeSignature : "4/4",
      device: DEVICE_ID,
    });
  };

  return (
    <Button
      variant="ghost"
      size="icon"
      className={cn(MENU_TILE, run && "border-primary bg-primary text-primary-foreground shadow-md hover:bg-primary/90 hover:text-primary-foreground", className)}
      onClick={toggle}
      disabled={!online || songId == null || !song}
      aria-pressed={!!run}
      aria-label="Автоскрол"
      title={!online ? "Автоскрол — немає звʼязку з сервером" : run ? "Зупинити автоскрол для всіх" : "Запустити автоскрол звідси для всього гурту"}
    >
      {phase?.kind === "count-in" ? <span className="text-xl font-bold tabular-nums">{phase.left}</span> : <Icon className="size-6" strokeWidth={2.25} />}
    </Button>
  );
}
