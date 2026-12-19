/**
 * Автоскрол на екрані (`changes/autoscroll/`, ADR-0012) — за одними правилами
 * у вертикальному редакторі (рядки згори вниз), у горизонтальному (смуга
 * вбік) і в редакторах доріжок на нотному стані (таби, кахон: такти згори
 * вниз), щоб на репетиції всі були на одному рядку, хоч би як тримали
 * телефон (Герман 2026-12-09, JUS-60).
 *
 *   кнопка:  [⌄⌄] / [»]  біля дрона, лише в читанні; іде — залита, тап — стоп;
 *            на такт відліку на ній долі, що лишились: 4 3 2 1
 *   відлік:  [⏱] поруч — вмикає й вимикає такт відліку перед рухом, мій на
 *            пристрої; поки автоскрол іде, його не видно
 *   клік:    метроном — лише під автоскрол, у його такт (`click.ts`): клацає
 *            хост звуку, а без нього — пристрій, з якого стартували
 *   голос:   [📣] поруч — підказки структури поверх кліку на моєму пристрої
 *            (`cues.ts`, JUS-62): «Брідж… три, два, один»; типово вимкнені
 *   рух:     плавний, кадр за кадром (Герман 2026-12-09): вертикально пісня
 *            тече вгору так, що рядок автоскролу тримається біля центру; у
 *            смузі мить (тонка синя риска) тримається на чверті видимої
 *            ширини — зліва видно, що щойно пройшло; на нотному стані такт
 *            миті стоїть під зоною «де ми», по ньому йде голка
 *   голка:   аркуш — та сама лінія, що й мітка, проходить рядок згори донизу
 *            за його час; смуга — синя риска на чверті ширини; нотний стан —
 *            голка в такті під «де ми»
 *   рядок:   аркуш — увесь рядок пісні (акорди, картки, слова) блідим тлом;
 *            смуга — підсвічені такти рядка на таймлайні; нотний стан —
 *            ледь підсвічені такти рядка
 *   правка:  пісню поправили, поки йде, — позиція тримається свого рядка
 *            (`reanchor`): переносить ініціатор
 *   мітка:   поки не йде — бліда лінія через увесь екран: рядок під нею —
 *            той, з якого стартує (`SCROLL-1`); на краях пісні вона
 *            з'їжджає, тож досяжний кожен рядок (`focus.ts`)
 *   керує:   ініціатор гортає — позиція переїжджає для всіх туди, де він
 *            відпустив (`SCROLL-25`, `SCROLL-26`)
 *   край:    тонка синя тінь у тих, хто слідує; бурштинова з боків — у того,
 *            з чийого пристрою стартували
 *
 * Стартує будь-хто, зупиняє будь-хто, слідують усі на пісні в читанні. Без
 * «удвічі швидше» — воно лишається в зміні.
 */
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type RefObject } from "react";
import * as Tone from "tone";
import { ChevronsDown, ChevronsRight, Megaphone, Timer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useBandOnline } from "#modules/Band/room/useBandRoom";
import { useSongMode } from "#modules/SingleSong/mode";
import { useSongId } from "#modules/SingleSong/redux/selectors";
import { MENU_TILE } from "#modules/SingleSong/components/SongControls/tile";
import { DEFAULT_BPM } from "#modules/SingleSong/services/songChords/songDefaults";
import DronePlayer from "#modules/SingleSong/services/DronePlayer/DronePlayer";
import { routeFor } from "#modules/Band/audio/hostView";
import { useAudioHostStatus } from "#modules/Band/audio/useBandAudio";
import { layout, readMeta, type Song } from "../model";
import { STRIP_GUTTER } from "../editor/strip/Strip";
import { frameClock } from "../editor/playback/follow";
import { lanePlayer } from "../playback/player";
import { autoscrollChannel, DEVICE_ID, useAutoscrollRun } from "./channel";
import { focusAt, scrollFor, type Track } from "./focus";
import { clickAlong } from "./click";
import { CUES_KEY, partEntries, unlockSpeech } from "./cues";
import { needleLeft } from "../editor/staff/shared";
import { followerStopAt, locate, hasSegments, momentAt, phaseAt, phaseKey, reanchor, rebase, startRun, timedKeys, timedLines, type AutoscrollRun, type Moment, type Phase, type Timed, type TimedLine } from "./run";

/**
 * Де пісня: рядки згори вниз (вертикальний редактор), смуга вбік
 * (горизонтальний) чи такти згори вниз (таби й кахон на нотному стані).
 */
export type Where = "rows" | "strip" | "staff";
type Box = RefObject<HTMLElement | null>;

const ROWS = "[data-song-editor] .song-row[data-line]";

/**
 * Перша доля — трохи після тапу: аудіо встигає прокинутись (`Tone.start`), і
 * перший клік не спізнюється на тлі руху, що вже пішов.
 */
const START_LEAD_MS = 150;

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
      // Пісня ще не прийшла — фази немає; прийшла без тактів — автоскрол скінчився (`hasSegments`).
      const phase = lines.length || hasSegments(song) ? phaseAt(run, Date.now(), lines) : null;
      if (phaseKey(phase) === key) return;
      key = phaseKey(phase);
      setState(phase && { run, phase });
    };
    tick();
    const timer = window.setInterval(tick, TICK_MS);
    return () => window.clearInterval(timer);
  }, [song, run]);
  // На новий запис (ініціатор погортав) стара фаза ще один рендер лежить у стані — рахую нову одразу, щоб мітка й тінь не блимали.
  if (!song || !run) return null;
  if (state?.run === run) return state.phase;
  const lines = timedLines(song);
  return lines.length || hasSegments(song) ? phaseAt(run, Date.now(), lines) : null;
}

/** Такти нотного стану: `data-staff-bar` — «рядок:початок». */
const STAFF_BAR = "[data-staff-bar]";
const staffBarsOf = (box: HTMLElement, ln: number) => Array.from(box.querySelectorAll<HTMLElement>(`[data-staff-bar^="${ln}:"]`));
const barFrom = (bar: HTMLElement) => Number(bar.dataset.staffBar?.split(":")[1]) || 0;
const barLine = (bar: HTMLElement) => Number(bar.dataset.staffBar?.split(":")[0]);
/** Висота зони «де ми» нотного стану: такт миті стоїть одразу під нею. */
const staffTop = (box: HTMLElement) => (box.querySelector<HTMLElement>("[data-staff-now]")?.offsetHeight ?? 0) + 4;

/**
 * Вісь прокрутки редактора — для мітки фокусу (`focus.ts`) і для руху: що
 * гортається, де мітка, де стоять рядки й як намалювати лінію мітки.
 */
type Axis = {
  read: () => number;
  write: (v: number) => void;
  max: number;
  /** Місце мітки — px від початку видимої області: центр екрана, чверть ширини смуги, низ зони «де ми». */
  spot: number;
  /** Де рядок `ln` на осі, px від початку вмісту: вертикально — верх, у смузі — початок тактів, на нотному стані — верх першого такту. */
  pos: (ln: number) => number | null;
  /** Де мітка стоїть на останньому рядку, коли далі гортати нікуди: вертикально — низ рядка; немає — там само, де `pos`. */
  end?: (ln: number) => number | null;
  /** Рядок під точкою `c` вмісту. */
  lineAt: (c: number) => number | null;
  /** Поставити лінію мітки на точку `c` вмісту (`SCROLL-1`). */
  show: (el: HTMLElement, c: number) => void;
  /**
   * Такт старту під точкою `c` (`SCROLL-46`): тік його початку в рядку `ln` і
   * CSS, що його підсвічує. Немає — рядок стартує з початку (аркуш).
   */
  barAt?: (ln: number, c: number) => { tick: number; css: string } | null;
};

/** Такт, з якого стартує автоскрол (`SCROLL-46`), — та сама підсвітка, що й такти рядка в русі, лише одним тактом. */
const START_BAR = "box-shadow: inset 0 0 0 999px rgb(59 130 246 / 0.16), inset 0 -3px 0 rgb(59 130 246 / 0.7);";

/**
 * Рядок пісні в аркуші — від верху першого рядка тексту до низу останнього:
 * акорди, картки приміток над словами, слова (ADR-0013). Усі вони несуть той
 * самий `data-line`, тож рядок — це їх усі разом, а не перший. px від початку
 * вмісту; `null` — рядка не видно.
 */
function rowSpan(ln: number): { top: number; bottom: number } | null {
  const els = document.querySelectorAll<HTMLElement>(`[data-song-editor] .song-row[data-line="${ln}"]`);
  if (!els.length) return null;
  let top = Infinity;
  let bottom = -Infinity;
  els.forEach((el) => {
    const r = el.getBoundingClientRect();
    top = Math.min(top, r.top);
    bottom = Math.max(bottom, r.bottom);
  });
  return { top: top + window.scrollY, bottom: bottom + window.scrollY };
}

function rowsAxis(): Axis {
  const height = window.innerHeight;
  return {
    read: () => window.scrollY,
    write: (v) => window.scrollTo(0, v),
    max: document.documentElement.scrollHeight - height,
    spot: height / 2,
    // Мітка заходить у рядок на піксель: на самій межі вона читалась би як попередній.
    pos: (ln) => {
      const r = rowSpan(ln);
      return r && r.top + 1;
    },
    end: (ln) => {
      const r = rowSpan(ln);
      return r && r.bottom - 1;
    },
    lineAt: (c) => {
      const y = c - window.scrollY;
      const rows = Array.from(document.querySelectorAll<HTMLElement>(ROWS)).filter((r) => Number(r.dataset.line) >= 0);
      const hit = rows.find((r) => r.getBoundingClientRect().bottom > y) ?? rows[rows.length - 1];
      return hit ? Number(hit.dataset.line) : null;
    },
    show: (el, c) => {
      el.style.transform = `translateY(${c - window.scrollY}px)`;
      el.style.width = "100%";
      el.style.height = "1px";
      el.style.opacity = "1";
    },
  };
}

function stripAxis(box: HTMLElement): Axis {
  const left = () => box.getBoundingClientRect().left;
  return {
    read: () => box.scrollLeft,
    write: (v) => void (box.scrollLeft = v),
    max: box.scrollWidth - box.clientWidth,
    spot: STRIP_GUTTER + (box.clientWidth - STRIP_GUTTER) * AT,
    pos: (ln) => {
      const cell = box.querySelector<HTMLElement>(`[data-strip-line="${ln}"]`);
      return cell ? cell.getBoundingClientRect().left - left() + box.scrollLeft : null;
    },
    lineAt: (c) => {
      const x = c - box.scrollLeft + left();
      const cells = Array.from(box.querySelectorAll<HTMLElement>("[data-strip-line]"));
      const hit = cells.find((cell) => cell.getBoundingClientRect().right > x + 0.5) ?? cells[cells.length - 1];
      return hit ? Number(hit.dataset.stripLine) : null;
    },
    barAt: (ln, c) => {
      const cell = box.querySelector<HTMLElement>(`[data-strip-line="${ln}"]`);
      if (!cell) return null;
      const x = c - box.scrollLeft + left();
      const bars = Array.from(cell.children) as HTMLElement[];
      let b = bars.findIndex((bar) => bar.getBoundingClientRect().right > x + 0.5);
      if (b < 0) b = bars.length - 1;
      return { tick: b * (Number(cell.dataset.barTicks) || 0), css: `[data-strip-line="${ln}"] > :nth-child(${b + 1}) { ${START_BAR} }` };
    },
    show: (el, c) => {
      const r = box.getBoundingClientRect();
      const at = c - box.scrollLeft;
      el.style.transform = `translate(${r.left + at}px, ${r.top}px)`;
      el.style.width = "1px";
      el.style.height = `${box.clientHeight}px`;
      el.style.opacity = at < STRIP_GUTTER || at > box.clientWidth ? "0" : "1";
    },
  };
}

function staffAxis(box: HTMLElement): Axis {
  const top = () => box.getBoundingClientRect().top;
  return {
    read: () => box.scrollTop,
    write: (v) => void (box.scrollTop = v),
    max: box.scrollHeight - box.clientHeight,
    spot: staffTop(box),
    pos: (ln) => {
      const bar = staffBarsOf(box, ln)[0];
      return bar ? bar.getBoundingClientRect().top - top() + box.scrollTop : null;
    },
    lineAt: (c) => {
      const y = c - box.scrollTop + top();
      const bars = Array.from(box.querySelectorAll<HTMLElement>(STAFF_BAR));
      const hit = bars.find((bar) => bar.getBoundingClientRect().bottom > y + 0.5) ?? bars[bars.length - 1];
      return hit ? barLine(hit) : null;
    },
    barAt: (ln, c) => {
      const y = c - box.scrollTop + top();
      const bars = staffBarsOf(box, ln);
      const hit = bars.find((bar) => bar.getBoundingClientRect().bottom > y + 0.5) ?? bars[bars.length - 1];
      return hit ? { tick: barFrom(hit), css: `[data-staff-bar="${hit.dataset.staffBar}"]::before { content: ""; position: absolute; inset: 0; pointer-events: none; ${START_BAR} }` } : null;
    },
    show: (el, c) => {
      const r = box.getBoundingClientRect();
      el.style.transform = `translate(${r.left}px, ${r.top + c - box.scrollTop}px)`;
      el.style.width = `${box.clientWidth}px`;
      el.style.height = "1px";
      el.style.opacity = "1";
    },
  };
}

const axisOf = (where: Where, box: HTMLElement | null): Axis | null => (where === "rows" ? rowsAxis() : !box ? null : where === "strip" ? stripAxis(box) : staffAxis(box));

/**
 * Межі мітки на осі: від першого рядка, що звучить, до останнього (`focus.ts`)
 * — з тих, що намальовані. Зі схованими акордами рядків лише з акордами
 * (вступ, програш) в аркуші немає зовсім; до 2.30.0 тоді, якщо пісня ними
 * починалась, мітки не було, екран за автоскролом не їхав, а кнопка не
 * стартувала (репетиція 2026-12-19).
 */
function trackOf(axis: Axis, lines: TimedLine[]): Track | null {
  let first: number | null = null;
  for (let i = 0; i < lines.length && first === null; i++) first = axis.pos(lines[i].ln);
  let last: number | null = null;
  for (let i = lines.length - 1; i >= 0 && last === null; i--) last = (axis.end ?? axis.pos)(lines[i].ln);
  return first === null || last === null ? null : { max: axis.max, spot: axis.spot, first, last };
}

/**
 * Де в аркуші рядок `lines[at]`, навіть якщо його не намальовано (сховані
 * акорди — рядка лише з акордами немає): сховані рядки поспіль ділять між
 * собою проміжок між сусідніми видимими за своєю довжиною. Проміжку немає —
 * голка чекає на межі, поки звучить схований рядок, і рушає з наступним.
 */
function rowSpanAt(lines: TimedLine[], at: number): { top: number; bottom: number } | null {
  const own = rowSpan(lines[at].ln);
  if (own) return own;
  let p = at - 1;
  let prev: { top: number; bottom: number } | null = null;
  for (; p >= 0 && !(prev = rowSpan(lines[p].ln)); p--);
  let n = at + 1;
  let next: { top: number; bottom: number } | null = null;
  for (; n < lines.length && !(next = rowSpan(lines[n].ln)); n++);
  if (!prev && !next) return null;
  const top = prev ? prev.bottom : next!.top;
  const bottom = next ? Math.max(top, next.top) : top;
  let before = 0;
  let all = 0;
  for (let i = p + 1; i < n; i++) {
    if (i < at) before += lines[i].ticks;
    all += lines[i].ticks;
  }
  const h = bottom - top;
  return { top: top + (h * before) / all, bottom: top + (h * (before + lines[at].ticks)) / all };
}

/**
 * Звідки стартує автоскрол — рядок під міткою (`SCROLL-3`), а в смузі й на
 * нотному стані — ще й такт під нею (`SCROLL-46`); `css` — підсвітка цього
 * такту. Тож стоп і новий старт продовжують з того самого місця. На краях
 * пісні мітка з'їжджає (`SCROLL-2`), тож скролом досяжний кожен рядок і такт.
 */
function focusStart(where: Where, box: HTMLElement | null, lines: TimedLine[]): { line: number; tick: number; css: string } | null {
  const axis = axisOf(where, box);
  const track = axis && trackOf(axis, lines);
  if (!axis || !track) return null;
  const c = focusAt(track, axis.read());
  const line = axis.lineAt(c);
  if (line === null) return null;
  // Рядок без часу під міткою — старт з наступного, що звучить, з його початку.
  const timed = lines.find((t) => t.ln >= line);
  const bar = timed?.ln === line ? axis.barAt?.(line, c) : null;
  return { line, tick: bar && timed ? Math.min(bar.tick, timed.ticks - 1) : 0, css: bar?.css ?? "" };
}

/**
 * Рівний рух миті екран повторює точно, без запізнення; стрибок цілі (старт,
 * повернення після погляду вбік, зміна розмітки, голка аркуша через
 * структурну примітку) — наздоганяє за `LAG_S` (стала згасання). Крок цілі,
 * швидший за `JUMP_PX_S`, — це стрибок: рівний рух — десятки, щонайбільше
 * сотня-дві px за секунду (смуга), а стрибок — увесь за один кадр. За
 * швидкістю, а не кроком: на кадрі, що загаявся, рівний крок більший.
 */
const LAG_S = 0.35;
const JUMP_PX_S = 500;
/** Де в смузі стоїть мить — частка видимої ширини пісні: зліва видно, що щойно пройшло (Герман 2026-12-09). */
const AT = 0.25;

const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), Math.max(lo, hi));

/**
 * X миті від початку рядка в смузі — за справжньою шириною тактів таймлайну
 * (`cell` — кнопка тактів рядка, такт — її дитина). Крізь такт мить іде рівно,
 * разом із рискою, щоб не смикалась на межі тактів.
 */
function xInLine(cell: HTMLElement, tick: number, ticks: number): number {
  const per = Number(cell.dataset.barTicks) || ticks;
  const bars = Array.from(cell.children) as HTMLElement[];
  const b = Math.floor(tick / per);
  let x = 0;
  for (let i = 0; i < b && i < bars.length; i++) x += bars[i].offsetWidth;
  const bar = bars[b];
  return bar ? x + ((tick - b * per) / Math.max(1, Math.min(per, ticks - b * per))) * bar.offsetWidth : x;
}

/**
 * Куди тягнути екран, щоб мить `m` стала на місце (`want`), як прочитати й
 * записати прокрутку і що домалювати на кадр (`paint`: риска смуги, голка
 * нотного стану).
 */
type Aim = { want: number; read: () => number; write: (v: number) => void; paint?: () => void };
type AimOf = (m: Moment) => Aim | null;

/**
 * Голка аркуша — та сама лінія, що й мітка (`SCROLL-1`), лише тепер вона —
 * мить автоскролу (`SCROLL-45`): за час рядка проходить його згори донизу,
 * тож лінія завжди лежить на рядку, що звучить, і цей рядок підсвічений. Мить
 * стоїть там, де стояла б мітка (`focus.ts`): посередині пісні — на своєму
 * місці, на краях — з'їжджає. Структурну примітку й порожній рядок між
 * рядками голка перескакує, екран доганяє плавно (`JUMP_PX_S`).
 */
function aimRows(lines: TimedLine[], marker: HTMLElement | null, m: Moment): Aim | null {
  const axis = rowsAxis();
  const track = trackOf(axis, lines);
  const r = rowSpanAt(lines, m.at);
  if (!track || !r) return null;
  // Намальований рядок голка проходить, зайшовши в нього на піксель; схований без місця — стоїть на межі.
  const pad = r.bottom - r.top > 2 ? 1 : 0;
  const a = r.top + pad;
  const y = a + (r.bottom - pad - a) * (m.tick / lines[m.at].ticks);
  return {
    want: scrollFor(track, y),
    read: axis.read,
    write: axis.write,
    paint: () => marker && axis.show(marker, y),
  };
}

function aimStrip(box: HTMLElement | null, marker: HTMLElement | null, lines: TimedLine[], m: Moment): Aim | null {
  const cell = box?.querySelector<HTMLElement>(`[data-strip-line="${lines[m.at].ln}"]`);
  if (!box || !cell) return null;
  const axis = stripAxis(box);
  const track = trackOf(axis, lines);
  if (!track) return null;
  const left = box.getBoundingClientRect().left;
  const x = cell.getBoundingClientRect().left - left + box.scrollLeft + xInLine(cell, m.tick, lines[m.at].ticks);
  return {
    want: scrollFor(track, x),
    read: axis.read,
    write: axis.write,
    paint: () => {
      if (!marker) return;
      const at = x - box.scrollLeft;
      const r = box.getBoundingClientRect();
      marker.style.transform = `translate(${r.left + at}px, ${r.top}px)`;
      marker.style.height = `${box.clientHeight}px`;
      marker.style.opacity = at < STRIP_GUTTER || at > box.clientWidth ? "0" : "1";
    },
  };
}

/** Такт нотного стану, на якому зараз голка автоскролу: його голку треба сховати, коли мить піде далі. */
let staffNeedleBar: HTMLElement | null = null;
function staffNeedleOff() {
  const needle = staffNeedleBar?.querySelector<HTMLElement>("[data-needle]");
  if (needle) needle.style.display = "";
  staffNeedleBar = null;
}

/**
 * Нотний стан: такт миті стоїть під зоною «де ми» цілим, як і такт, що грає, у
 * програванні доріжки (`StaffPlay`), — по ньому йде голка, а на новий такт
 * екран плавно переїжджає. Плавно крізь такт, як рядки, тут не можна: такт —
 * на всю висоту, і посеред такту він ховався б під зону.
 */
function aimStaff(box: HTMLElement | null, lines: TimedLine[], m: Moment): Aim | null {
  if (!box) return null;
  const bars = staffBarsOf(box, lines[m.at].ln);
  const axis = staffAxis(box);
  const track = trackOf(axis, lines);
  if (!bars.length || !track) return null;
  let i = 0;
  while (i + 1 < bars.length && barFrom(bars[i + 1]) <= m.tick) i++;
  const bar = bars[i];
  const ticks = Number(bar.dataset.ticks) || 1;
  const inBar = clamp(m.tick - barFrom(bar), 0, ticks);
  const top = bar.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop;
  return {
    want: scrollFor(track, top),
    read: axis.read,
    write: axis.write,
    paint: () => {
      if (staffNeedleBar !== bar) staffNeedleOff();
      const needle = bar.querySelector<HTMLElement>("[data-needle]");
      if (!needle) return;
      staffNeedleBar = bar;
      needle.style.display = "block";
      needle.style.left = needleLeft(inBar, ticks);
    },
  };
}

/** Відпустив — це палець знято (кнопка миші відпущена), сторінка стоїть і ввід стих щонайменше стільки (`SCROLL-26`). */
const SETTLE_MS = 250;
/** Прокрутка, що розійшлась із записаною, — жест людини, лише якщо був ввід щойно (інакше це зміна розмітки). */
const INPUT_MS = 700;
/** Скільки чекати свого нового запису після відпускання, перш ніж знову їхати за старим. */
const SENT_MS = 1000;
const SCROLL_KEYS = new Set(["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "PageUp", "PageDown", "Home", "End", " "]);

/**
 * Дотик, колесо, клавіші прокрутки й натиск (смуга прокрутки) — жести людини:
 * лише вони гортають сторінку не автоскролом. Тап — теж ввід, але сам нічого
 * не гортає, тож нічого й не рухає.
 */
function inputTracker() {
  const state = { holding: false, last: -Infinity };
  const hold = () => ((state.holding = true), (state.last = performance.now()));
  const release = () => ((state.holding = false), (state.last = performance.now()));
  const touch = () => void (state.last = performance.now());
  const key = (e: KeyboardEvent) => void (SCROLL_KEYS.has(e.key) && touch());
  const opts = { passive: true, capture: true } as const;
  window.addEventListener("touchstart", hold, opts);
  window.addEventListener("touchend", release, opts);
  window.addEventListener("touchcancel", release, opts);
  window.addEventListener("pointerdown", hold, opts);
  window.addEventListener("pointerup", release, opts);
  window.addEventListener("pointercancel", release, opts);
  window.addEventListener("wheel", touch, opts);
  window.addEventListener("keydown", key, opts);
  return {
    state,
    off: () => {
      window.removeEventListener("touchstart", hold, opts);
      window.removeEventListener("touchend", release, opts);
      window.removeEventListener("touchcancel", release, opts);
      window.removeEventListener("pointerdown", hold, opts);
      window.removeEventListener("pointerup", release, opts);
      window.removeEventListener("pointercancel", release, opts);
      window.removeEventListener("wheel", touch, opts);
      window.removeEventListener("keydown", key, opts);
    },
  };
}

/**
 * Плавний рух (Герман 2026-12-09): кожен кадр екран підтягується до точної
 * миті автоскролу. Учасник гортнув сам — до наступного рядка екран не тягне,
 * далі повертається (`SCROLL-22`). Ініціатор гортнув — екран його не тягне, а
 * коли він відпустив, позицією для всіх стає мить на місці миті його екрана
 * (`SCROLL-25`, `SCROLL-26`). Риску смуги й голку нотного стану малює цей самий
 * цикл — прямо в DOM: React на кожен кадр — надто дорого.
 */
/** Що ініціатор бачить, поки гортає (`SCROLL-47`): лінія мітки й підсвітка такту, з якого гурт продовжить. */
type SteerView = { guide: RefObject<HTMLDivElement | null>; css: RefObject<HTMLStyleElement | null> };

function useGlide(where: Where, song: Song, songId: string | number | null, run: AutoscrollRun | null, on: boolean, mine: boolean, scroller: Box | undefined, marker: RefObject<HTMLDivElement | null>, view: SteerView) {
  useEffect(() => {
    if (!run || !on || songId == null) return;
    let lines = timedLines(song);
    const refresh = window.setInterval(() => (lines = timedLines(song)), 250);
    const clock = frameClock();
    const input = inputTracker();
    const aimOf: AimOf = (m) => {
      const box = scroller?.current ?? null;
      return where === "rows" ? aimRows(lines, marker.current, m) : where === "strip" ? aimStrip(box, marker.current, lines, m) : aimStaff(box, lines, m);
    };
    let pos: number | null = null; // де екран, з дробом: браузер округлює, і малі кроки губились би
    let wrote: number | null = null; // що браузер показав після мого запису (з округленням і межами)
    let lastWant: number | null = null;
    let glance: number | null = null; // рядок, на якому учасник гортнув сам
    let steer: { read: number; moved: number } | null = null; // ініціатор гортає
    let sent: number | null = null; // коли пішов новий запис ініціатора
    let raf = 0;
    /**
     * Ініціатор гортає (`SCROLL-47`): замість голки гурту — мітка, як до
     * старту, і підсвічений такт під нею; відпустить — гурт продовжить звідти.
     * `false` — сховати й повернути голку.
     */
    const showSteer = (on: boolean) => {
      const box = scroller?.current ?? null;
      const guide = view.guide.current;
      const axis = on ? axisOf(where, box) : null;
      const track = axis && trackOf(axis, lines);
      if (guide) {
        if (axis && track) axis.show(guide, focusAt(track, axis.read()));
        else guide.style.opacity = "0";
      }
      const css = on ? (focusStart(where, box, lines)?.css ?? "") : "";
      if (view.css.current && view.css.current.textContent !== css) view.css.current.textContent = css;
      if (on) {
        if (marker.current) marker.current.style.opacity = "0";
        staffNeedleOff();
      }
    };
    /**
     * Звідки гурт продовжить, коли ініціатор відпустив: у смузі й на нотному
     * стані — з початку такту під міткою (`SCROLL-47`, як і старт, `SCROLL-46`);
     * в аркуші — з миті під лінією-голкою (`locate`).
     */
    const resumeAt = (read: number): { at: number; tick: number } | null => {
      if (where !== "rows") {
        const from = focusStart(where, scroller?.current ?? null, lines);
        const i = from ? lines.findIndex((t) => t.ln >= from.line) : -1;
        if (from && i >= 0) return { at: i, tick: lines[i].ln === from.line ? from.tick : 0 };
      }
      return locate((a, t) => aimOf({ at: a, tick: t, counting: null })?.want ?? null, lines, read);
    };
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = clock(now);
      const m = lines.length ? momentAt(run, Date.now(), lines) : null;
      const aim = m && aimOf(m);
      if (!m || !aim) return;
      const d = lastWant === null ? 0 : aim.want - lastWant;
      lastWant = aim.want;
      const read = aim.read();
      const manual = wrote !== null && Math.abs(read - wrote) > 2 && (input.state.holding || now - input.state.last < INPUT_MS);
      if (sent !== null) {
        // Новий запис уже в мапі — цикл от-от перезапуститься з ним; до того екран лишається, де його кинули.
        // Запис так і не прийшов (звʼязок пропав) — екран знову їде з гуртом.
        if (now - sent > SENT_MS) sent = null;
      } else if (mine && (steer || manual)) {
        if (!steer || Math.abs(read - steer.read) > 0.5) steer = { read, moved: now };
        if (!input.state.holding && now - steer.moved > SETTLE_MS && now - input.state.last > SETTLE_MS) {
          const at = resumeAt(read);
          if (at) autoscrollChannel().start(songId, rebase(run, Date.now(), at.at, at.tick, lines));
          steer = null;
          sent = now;
        }
      } else {
        if (manual) glance = m.at;
        if (glance !== null && glance !== m.at) glance = null;
        if (glance !== null) pos = read;
        else {
          const from = (pos ?? read) + (Math.abs(d) < Math.max(2, JUMP_PX_S * dt) ? d : 0);
          pos = from + (aim.want - from) * (1 - Math.exp(-dt / LAG_S));
          aim.write(pos);
        }
      }
      wrote = aim.read();
      // Гортаю я — видно, звідки гурт продовжить; поки чекаю свого запису — теж, щоб голка не блимнула на старому місці.
      if (mine && (steer || sent !== null)) showSteer(true);
      else {
        showSteer(false);
        aim.paint?.();
      }
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      window.clearInterval(refresh);
      input.off();
      staffNeedleOff();
      showSteer(false);
    };
  }, [where, song, songId, run, on, mine, scroller, marker, view]);
}

/**
 * Мітка рядка — стилем за номером, а не атрибутом на вузлі: рядки
 * перемальовуються, а правило лишається. На відліку мітка блимає на кожну долю.
 */
function markCss(where: Where, ln: number, on: boolean) {
  const alpha = on ? 1 : 0.15;
  // Аркуш — увесь рядок пісні (акорди, картки, слова) блідим тлом, як такти рядка в смузі: по ньому йде голка.
  // Саме колір тла: лінія поля — фоновим зображенням рядка, її не чіпаю.
  if (where === "rows") return `[data-song-editor] .song-row[data-line="${ln}"] { background-color: rgb(59 130 246 / ${0.1 * alpha}); }`;
  // Нотний стан — ледь-ледь (Герман 2026-12-18: «значно менш нав'язливо»): головне там — голка.
  if (where === "staff")
    return `[data-staff-bar^="${ln}:"]::before { content: ""; position: absolute; inset: 0; background: rgb(59 130 246 / ${0.05 * alpha}); box-shadow: inset 2px 0 0 rgb(59 130 246 / ${0.35 * alpha}); pointer-events: none; }`;
  return `[data-strip-line="${ln}"] { background: rgb(59 130 246 / ${0.18 * alpha}); box-shadow: inset 0 -3px 0 rgb(59 130 246 / ${alpha}); }`;
}

const AMBER = "rgb(245 158 11 / 0.5)";
const AMBER_GLOW = "rgb(245 158 11 / 0.18)";
const EDGE = {
  // Лише ліворуч і праворуч (`SCROLL-29`): тонка риска й вузький відсвіт біля неї (Герман 2026-12-18: «зменш»).
  // Від'ємний розкид ховає відсвіт зверху й знизу.
  starter: [`inset 2px 0 0 ${AMBER}`, `inset -2px 0 0 ${AMBER}`, `inset 8px 0 8px -6px ${AMBER_GLOW}`, `inset -8px 0 8px -6px ${AMBER_GLOW}`].join(", "),
  follower: "inset 0 0 0 1px rgb(59 130 246 / 0.35), inset 0 0 16px rgb(59 130 246 / 0.25)",
};

const GUIDE = "rgb(59 130 246 / 0.45)";
const NEEDLE = "rgb(59 130 246 / 0.7)";

/**
 * Рядки, що звучать, — свіжі на кожну правку пісні: `Song` той самий обʼєкт і
 * після правки, тож `useMemo` за ним віддавав би рядки з моменту відкриття, і
 * мітка після правки стояла б не там, звідки стартує автоскрол.
 */
function useTimedLines(song: Song): TimedLine[] {
  // `timedLines` щоразу дає новий масив — тримаю той самий, доки не змінилась ревізія (`layout` запам'ятований на неї).
  const cache = useRef<{ key: unknown; lines: TimedLine[] } | null>(null);
  const subscribe = useCallback(
    (fn: () => void) => {
      song.doc.on("afterTransaction", fn);
      return () => song.doc.off("afterTransaction", fn);
    },
    [song],
  );
  return useSyncExternalStore(subscribe, () => {
    const key = layout(song);
    if (cache.current?.key !== key) cache.current = { key, lines: timedLines(song) };
    return cache.current.lines;
  });
}

/**
 * Пісню поправили, поки автоскрол іде (`SCROLL-44`): ініціатор переносить
 * запис так, щоб позиція лишилась на тому самому рядку й миті (`reanchor`) —
 * інакше додали такт у рядок, що минув, і гурт відкотився б на такт назад;
 * вставили рядок вище — перескочив би на сусідній. Пише лише ініціатор, де б
 * він не був на пісні (і в правці теж): записів має бути один. Слухаю саму
 * транзакцію: на моєму екрані стрибка немає зовсім, у решти — до приходу
 * нового запису.
 */
function useKeepAnchor(song: Song, songId: string | number | null, run: AutoscrollRun | null, mine: boolean) {
  useEffect(() => {
    if (!run || !mine || songId == null) return;
    const snap = (): Timed => ({ lines: timedLines(song), keys: timedKeys(song) });
    let was = snap();
    // Свій новий запис React принесе лише з наступним рендером, а правка тягне за собою ще транзакції
    // (лікування слотів) — тож далі рахую від щойно записаного, а не від `run`, інакше переніс би вдруге.
    let cur = run;
    const onChange = () => {
      const is = snap();
      const next = reanchor(cur, Date.now(), was, is);
      was = is;
      if (!next) return;
      cur = next;
      autoscrollChannel().start(songId, next);
    };
    song.doc.on("afterTransaction", onChange);
    return () => song.doc.off("afterTransaction", onChange);
  }, [song, songId, run, mine]);
}

/**
 * Лінія мітки (`SCROLL-1`, Герман 2026-12-18: «завжди бачити, з якого рядка
 * почнеться автоскрол»): тонка бліда лінія через увесь екран, як у
 * телесуфлері, — вертикально й на нотному стані лежить упоперек, у смузі —
 * уздовж. Рядок під нею — фокусний. Стоїть на своєму місці, на краях пісні
 * з'їжджає (`focus.ts`). Ставлю її прямо в DOM на прокрутку: React на кожну —
 * надто дорого.
 */
function FocusGuide({ where, scroller, lines }: { where: Where; scroller?: Box; lines: TimedLine[] }) {
  const guide = useRef<HTMLDivElement>(null);
  const barCss = useRef<HTMLStyleElement>(null);
  useEffect(() => {
    let raf = 0;
    const paint = () => {
      raf = 0;
      const el = guide.current;
      const axis = axisOf(where, scroller?.current ?? null);
      const track = axis && trackOf(axis, lines);
      if (!el) return;
      if (!axis || !track) return void (el.style.opacity = "0");
      axis.show(el, focusAt(track, axis.read()));
      // Такт старту — підсвіткою, стилем прямо в DOM: клітинки смуги мемо, а правило лишається (`SCROLL-46`).
      const css = focusStart(where, scroller?.current ?? null, lines)?.css ?? "";
      if (barCss.current && barCss.current.textContent !== css) barCss.current.textContent = css;
    };
    const ask = () => {
      if (!raf) raf = requestAnimationFrame(paint);
    };
    const target: HTMLElement | Window = (where !== "rows" && scroller?.current) || window;
    target.addEventListener("scroll", ask, { passive: true });
    window.addEventListener("resize", ask);
    // Розмітка міняється й без прокрутки: правка гурту, картки приміток, шрифти.
    const timer = window.setInterval(ask, 500);
    ask();
    return () => {
      cancelAnimationFrame(raf);
      target.removeEventListener("scroll", ask);
      window.removeEventListener("resize", ask);
      window.clearInterval(timer);
    };
  }, [where, scroller, lines]);
  return (
    <>
      <style ref={barCss} />
      <div ref={guide} aria-hidden className="pointer-events-none fixed left-0 top-0 z-[5]" style={{ background: GUIDE, opacity: 0 }} />
    </>
  );
}

/**
 * Слідування (`SCROLL-19`…`SCROLL-24`): поки автоскрол іде, усі на пісні в
 * читанні їдуть з ним — плавно, за миттю (`useGlide`). Глянути вбік можна, але
 * на наступному рядку екран повернеться (`SCROLL-22`); ініціатор, гортаючи,
 * переносить позицію для всіх (`SCROLL-25`). У правці не захоплює
 * (`SCROLL-20`). Тут же кінець пісні (`SCROLL-10`). Поки автоскрол не йде —
 * лінія мітки (`FocusGuide`); поки грають доріжки, її не видно: там своя голка.
 */
export function AutoscrollFollow({ song, where, scroller }: { song: Song; where: Where; scroller?: Box }) {
  const songId = useSongId();
  const run = useAutoscrollRun(songId ?? null);
  const phase = usePhase(song, run);
  const reading = useSongMode() === "read";
  const mine = run?.device === DEVICE_ID;
  const ended = phase?.kind === "ended";
  const lines = useTimedLines(song);
  const playing = useSyncExternalStore(lanePlayer.listen, lanePlayer.getState) !== "idle";

  // Кінець пісні: запис стирає той, хто стартував, — за своїм рахунком. Решта —
  // лише як він пішов: з запасом після кінця за його рахунком (`followerStopAt`).
  // Інакше пристрій, що рахує коротше (стара версія), зупиняв гурт до кінця пісні (JUS-60).
  useEffect(() => {
    if (!run || songId == null) return;
    if (mine) return void (ended && autoscrollChannel().stopIf(songId, run));
    const at = followerStopAt(run, timedLines(song));
    if (at === null) return;
    const timer = window.setTimeout(() => autoscrollChannel().stopIf(songId, run), Math.max(0, at - Date.now()));
    return () => window.clearTimeout(timer);
  }, [run, ended, mine, songId, song]);

  // Клік тут — лише в того, з чийого пристрою стартували, і лише в читанні:
  // вийшов у правку чи з пісні — мій звук стихає (`PLAY-5`), хост клацає далі.
  useEffect(() => {
    if (!run || !reading || !mine || run.click !== "device") return;
    return clickAlong(run, () => timedLines(song), { parts: () => partEntries(song), on: cuesFlag.read });
  }, [run, reading, mine, song]);

  useKeepAnchor(song, songId ?? null, run, mine);

  const marker = useRef<HTMLDivElement>(null);
  const steerGuide = useRef<HTMLDivElement>(null);
  const steerCss = useRef<HTMLStyleElement>(null);
  const view = useMemo(() => ({ guide: steerGuide, css: steerCss }), []);
  useGlide(where, song, songId ?? null, run, reading, mine, scroller, marker, view);

  const ln = reading && phase && phase.kind !== "ended" ? phase.ln : null;
  if (!reading) return null;
  // Пісня без тактів не рушає (`SCROLL-13`) — показувати нема з чого.
  if (!run) return lines.length > 0 && !playing ? <FocusGuide where={where} scroller={scroller} lines={lines} /> : null;
  if (ln === null) return null;
  return (
    <>
      <style>{markCss(where, ln, phase?.kind !== "count-in" || phase.on)}</style>
      {/* Гортає ініціатор — мітка й такт, з якого гурт продовжить (`SCROLL-47`); ставить їх цикл кадрів. Після стилю руху — щоб перекрити. */}
      <style ref={steerCss} />
      <div ref={steerGuide} aria-hidden className="pointer-events-none fixed left-0 top-0 z-[5]" style={{ background: GUIDE, opacity: 0 }} />
      {/* Мить у смузі — тонка риска через усю висоту; ставить її цикл кадрів (`useGlide`). */}
      {where === "strip" && <div ref={marker} aria-hidden className="pointer-events-none fixed left-0 top-0 z-[5] w-0.5" style={{ background: "rgb(59 130 246 / 0.7)", opacity: 0 }} />}
      {/* Голка аркуша — та сама лінія, що й мітка, трохи яскравіша (`aimRows`). */}
      {where === "rows" && <div ref={marker} aria-hidden className="pointer-events-none fixed left-0 top-0 z-[5]" style={{ background: NEEDLE, opacity: 0 }} />}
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
  const hostStatus = useAudioHostStatus();
  const Icon = where === "strip" ? ChevronsRight : ChevronsDown;

  const toggle = () => {
    if (songId == null || !song) return;
    if (run) return autoscrollChannel().stop(songId);
    // Пісня без тактів — автоскрол скінчився, щойно стартував (`SCROLL-13`), звідки б не почати.
    const lines = timedLines(song);
    const from = lines.length ? focusStart(where, scroller?.current ?? null, lines) : { line: 0, tick: 0 };
    if (!from) return;
    const { bpm, timeSignature } = readMeta(song.doc);
    // Клік іде туди ж, куди йшов би пед (`routeFor`): мій пед звучить тут —
    // клацаю я; хост озброєний — він; інакше — я (`SCROLL-36`).
    const click = routeFor({ localState: DronePlayer.getInstance().getState(), status: hostStatus }) === "host" ? "host" : "device";
    // Аудіо на iOS оживає лише з дотику (`PLAY-15`) — цей тап і є дотиком.
    if (click === "device") Tone.start().catch((error) => console.warn("autoscroll click: audio", error));
    if (click === "device" && cuesFlag.read()) unlockSpeech();
    const base = { bpm: bpm > 0 ? bpm : DEFAULT_BPM, timeSignature: /^\d+\/\d+$/.test(timeSignature) ? timeSignature : "4/4", device: DEVICE_ID, click } as const;
    // Без відліку — такт відліку вже «минув»: рух і клік ідуть з першої долі.
    // Так і клієнти без цього перемикача бачать ту саму позицію (`startRun`).
    autoscrollChannel().start(songId, startRun(base, from.line, from.tick, Date.now() + START_LEAD_MS, readCountIn(), lines));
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

/**
 * Вмикач на цьому пристрої (localStorage): діє на старти й клік звідси. Без
 * сховища живе до перезавантаження — і так годиться.
 */
function deviceFlag(key: string, fallback: boolean) {
  const listeners = new Set<() => void>();
  const read = (): boolean => {
    try {
      const v = localStorage.getItem(key);
      return v === null ? fallback : v !== "off";
    } catch {
      return fallback;
    }
  };
  const write = (on: boolean) => {
    try {
      localStorage.setItem(key, on ? "on" : "off");
    } catch {
      // див. вище
    }
    listeners.forEach((fn) => fn());
  };
  const subscribe = (fn: () => void) => {
    listeners.add(fn);
    return () => void listeners.delete(fn);
  };
  return { read, write, subscribe };
}

/** Такт відліку перед рухом (`SCROLL-7`, `SCROLL-37`): типово ввімкнений. */
const countIn = deviceFlag("autoscroll-count-in", true);
const readCountIn = countIn.read;

/** Голосові підказки структури (`SCROLL-41`, JUS-62): типово вимкнені. */
const cuesFlag = deviceFlag(CUES_KEY, false);

/**
 * Перемикач відліку — поруч із кнопкою автоскролу (`SCROLL-37`): увімкнений —
 * залитий контур, вимкнений — блідий. Поки автоскрол іде, його не видно:
 * відлік уже був або його не було.
 */
export function CountInToggle({ song, className }: { song: Song | null; className?: string }) {
  const songId = useSongId();
  const run = useAutoscrollRun(songId ?? null);
  const on = useSyncExternalStore(countIn.subscribe, countIn.read);
  if (run || !song) return null;
  return (
    <Button
      variant="ghost"
      size="icon"
      className={cn(MENU_TILE, on ? "border-primary text-primary" : "text-stone-400", className)}
      onClick={() => countIn.write(!on)}
      aria-pressed={on}
      aria-label="Відлік перед автоскролом"
      title={on ? "Відлік у такт перед автоскролом — увімкнено" : "Автоскрол рушає одразу, без відліку"}
    >
      <Timer className="size-6" strokeWidth={2.25} />
    </Button>
  );
}

/**
 * Перемикач голосових підказок (`SCROLL-41`, JUS-62) — поруч із відліком.
 * Діє там, де клацає мій пристрій (`SCROLL-36`): поверх кліку голос каже
 * наступну частину й відлічує вхід. Видно й поки автоскрол іде — перемкнути
 * можна посеред пісні.
 */
export function CuesToggle({ song, className }: { song: Song | null; className?: string }) {
  const on = useSyncExternalStore(cuesFlag.subscribe, cuesFlag.read);
  if (!song) return null;
  return (
    <Button
      variant="ghost"
      size="icon"
      className={cn(MENU_TILE, on ? "border-primary text-primary" : "text-stone-400", className)}
      onClick={() => {
        if (!on) unlockSpeech(); // iOS говорить лише після дотику
        cuesFlag.write(!on);
      }}
      aria-pressed={on}
      aria-label="Голосові підказки структури"
      title={on ? "Голос каже наступну частину й відлічує «три, два, один» — увімкнено" : "Голосові підказки структури вимкнені"}
    >
      <Megaphone className="size-6" strokeWidth={2.25} />
    </Button>
  );
}
