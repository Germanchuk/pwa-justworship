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
 *   рядок:   вертикально — кружечок перед рядком; смуга — підсвічені такти
 *            рядка на таймлайні; нотний стан — підсвічені такти рядка
 *   керує:   ініціатор гортає — позиція переїжджає для всіх туди, де він
 *            відпустив (`SCROLL-25`, `SCROLL-26`)
 *   край:    тонка синя тінь у тих, хто слідує; бурштинова з боків — у того,
 *            з чийого пристрою стартували
 *
 * Стартує будь-хто, зупиняє будь-хто, слідують усі на пісні в читанні. Без
 * «удвічі швидше» — воно лишається в зміні.
 */
import { useEffect, useRef, useState, useSyncExternalStore, type RefObject } from "react";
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
import { readMeta, type Song } from "../model";
import { STRIP_GUTTER } from "../editor/strip/Strip";
import { frameClock } from "../editor/playback/follow";
import { autoscrollChannel, DEVICE_ID, useAutoscrollRun } from "./channel";
import { clickAlong } from "./click";
import { CUES_KEY, partEntries, unlockSpeech } from "./cues";
import { needleLeft } from "../editor/staff/shared";
import { followerStopAt, locate, hasSegments, momentAt, phaseAt, phaseKey, rebase, timedLines, withEnd, barMs, type AutoscrollRun, type Moment, type Phase, type TimedLine } from "./run";

/**
 * Де пісня: рядки згори вниз (вертикальний редактор), смуга вбік
 * (горизонтальний) чи такти згори вниз (таби й кахон на нотному стані).
 */
export type Where = "rows" | "strip" | "staff";
type Box = RefObject<HTMLElement | null>;

const ROWS = "[data-song-editor] .song-row[data-line]";
const BLUE = "rgb(59 130 246)";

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
/** Висота зони «де ми» нотного стану: такт миті стоїть одразу під нею. */
const staffTop = (box: HTMLElement) => (box.querySelector<HTMLElement>("[data-staff-now]")?.offsetHeight ?? 0) + 4;

/**
 * Рядок, з якого стартувати: вертикально — біля центру екрана, у смузі — під
 * чвертю видимої ширини, там, де під час руху стоїть мить (`SCROLL-35`), на
 * нотному стані — рядок такту під зоною «де ми»; а поки видно початок пісні —
 * перший. Тоді стоп і старт знову продовжують з того самого рядка.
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
  if (where === "staff") {
    const bars = Array.from(box.querySelectorAll<HTMLElement>(STAFF_BAR));
    if (!bars.length) return null;
    const lnOf = (bar: HTMLElement) => Number(bar.dataset.staffBar?.split(":")[0]);
    if (box.scrollTop <= 1) return lnOf(bars[0]);
    const y = box.getBoundingClientRect().top + staffTop(box);
    return lnOf(bars.find((b) => b.getBoundingClientRect().top + b.offsetHeight / 2 > y) ?? bars[bars.length - 1]);
  }
  const cells = Array.from(box.querySelectorAll<HTMLElement>("[data-strip-line]"));
  if (!cells.length) return null;
  const left = box.getBoundingClientRect().left + STRIP_GUTTER;
  if (cells[0].getBoundingClientRect().left >= left - 1) return Number(cells[0].dataset.stripLine);
  const x = left + (box.clientWidth - STRIP_GUTTER) * AT;
  return Number((cells.find((c) => c.getBoundingClientRect().right > x) ?? cells[cells.length - 1]).dataset.stripLine);
}

/**
 * Рівний рух миті екран повторює точно, без запізнення; стрибок цілі (старт,
 * повернення після погляду вбік, зміна розмітки) — наздоганяє за `LAG_S`
 * (стала згасання). Більший за `JUMP_PX` крок цілі за кадр — це стрибок.
 */
const LAG_S = 0.35;
const JUMP_PX = 60;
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

function aimRows(lines: TimedLine[], m: Moment): Aim | null {
  const row = (ln: number) => document.querySelector<HTMLElement>(`[data-song-editor] .song-row[data-line="${ln}"]`);
  const cur = row(lines[m.at].ln);
  if (!cur) return null;
  const next = lines[m.at + 1] ? row(lines[m.at + 1].ln) : null;
  const center = (el: HTMLElement) => {
    const r = el.getBoundingClientRect();
    return r.top + window.scrollY + r.height / 2;
  };
  // Між центром цього рядка й наступного — рівно за час рядка: пісня тече, а не стрибає.
  const [a, b] = [center(cur), next ? center(next) : center(cur)];
  const y = a + (b - a) * (m.tick / lines[m.at].ticks);
  return {
    want: clamp(y - window.innerHeight / 2, 0, document.documentElement.scrollHeight - window.innerHeight),
    read: () => window.scrollY,
    write: (v) => window.scrollTo(0, v),
  };
}

function aimStrip(box: HTMLElement | null, marker: HTMLElement | null, lines: TimedLine[], m: Moment): Aim | null {
  const cell = box?.querySelector<HTMLElement>(`[data-strip-line="${lines[m.at].ln}"]`);
  if (!box || !cell) return null;
  const left = box.getBoundingClientRect().left;
  const x = cell.getBoundingClientRect().left - left + box.scrollLeft + xInLine(cell, m.tick, lines[m.at].ticks);
  return {
    want: clamp(x - STRIP_GUTTER - (box.clientWidth - STRIP_GUTTER) * AT, 0, box.scrollWidth - box.clientWidth),
    read: () => box.scrollLeft,
    write: (v) => void (box.scrollLeft = v),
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
  if (!bars.length) return null;
  let i = 0;
  while (i + 1 < bars.length && barFrom(bars[i + 1]) <= m.tick) i++;
  const bar = bars[i];
  const ticks = Number(bar.dataset.ticks) || 1;
  const inBar = clamp(m.tick - barFrom(bar), 0, ticks);
  const top = bar.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop;
  return {
    want: clamp(top - staffTop(box), 0, box.scrollHeight - box.clientHeight),
    read: () => box.scrollTop,
    write: (v) => void (box.scrollTop = v),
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
function useGlide(where: Where, song: Song, songId: string | number | null, run: AutoscrollRun | null, on: boolean, mine: boolean, scroller: Box | undefined, marker: RefObject<HTMLDivElement | null>) {
  useEffect(() => {
    if (!run || !on || songId == null) return;
    let lines = timedLines(song);
    const refresh = window.setInterval(() => (lines = timedLines(song)), 250);
    const clock = frameClock();
    const input = inputTracker();
    const aimOf: AimOf = (m) => {
      const box = scroller?.current ?? null;
      return where === "rows" ? aimRows(lines, m) : where === "strip" ? aimStrip(box, marker.current, lines, m) : aimStaff(box, lines, m);
    };
    let pos: number | null = null; // де екран, з дробом: браузер округлює, і малі кроки губились би
    let wrote: number | null = null; // що браузер показав після мого запису (з округленням і межами)
    let lastWant: number | null = null;
    let glance: number | null = null; // рядок, на якому учасник гортнув сам
    let steer: { read: number; moved: number } | null = null; // ініціатор гортає
    let sent: number | null = null; // коли пішов новий запис ініціатора
    let raf = 0;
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
          const at = locate((a, t) => aimOf({ at: a, tick: t, counting: null })?.want ?? null, lines, read);
          if (at) autoscrollChannel().start(songId, rebase(run, Date.now(), at.at, at.tick, lines));
          steer = null;
          sent = now;
        }
      } else {
        if (manual) glance = m.at;
        if (glance !== null && glance !== m.at) glance = null;
        if (glance !== null) pos = read;
        else {
          const from = (pos ?? read) + (Math.abs(d) < JUMP_PX ? d : 0);
          pos = from + (aim.want - from) * (1 - Math.exp(-dt / LAG_S));
          aim.write(pos);
        }
      }
      wrote = aim.read();
      aim.paint?.();
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      window.clearInterval(refresh);
      input.off();
      staffNeedleOff();
    };
  }, [where, song, songId, run, on, mine, scroller, marker]);
}

/**
 * Мітка рядка — стилем за номером, а не атрибутом на вузлі: рядки
 * перемальовуються, а правило лишається. На відліку мітка блимає на кожну долю.
 */
function markCss(where: Where, ln: number, on: boolean) {
  const alpha = on ? 1 : 0.15;
  if (where === "rows")
    return `[data-song-editor] .song-row[data-line="${ln}"]::before { content: ""; position: absolute; left: 4px; top: 10px; width: 9px; height: 9px; border-radius: 9999px; background: ${BLUE}; opacity: ${alpha}; pointer-events: none; z-index: 2; }`;
  if (where === "staff")
    return `[data-staff-bar^="${ln}:"]::before { content: ""; position: absolute; inset: 0; border-radius: 4px; background: rgb(59 130 246 / ${0.14 * alpha}); box-shadow: inset 3px 0 0 rgb(59 130 246 / ${alpha}); pointer-events: none; }`;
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
 * читанні їдуть з ним — плавно, за миттю (`useGlide`). Глянути вбік можна, але
 * на наступному рядку екран повернеться (`SCROLL-22`); ініціатор, гортаючи,
 * переносить позицію для всіх (`SCROLL-25`). У правці не захоплює
 * (`SCROLL-20`). Тут же кінець пісні (`SCROLL-10`).
 */
export function AutoscrollFollow({ song, where, scroller }: { song: Song; where: Where; scroller?: Box }) {
  const songId = useSongId();
  const run = useAutoscrollRun(songId ?? null);
  const phase = usePhase(song, run);
  const reading = useSongMode() === "read";
  const mine = run?.device === DEVICE_ID;
  const ended = phase?.kind === "ended";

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

  const marker = useRef<HTMLDivElement>(null);
  useGlide(where, song, songId ?? null, run, reading, mine, scroller, marker);

  const ln = reading && phase && phase.kind !== "ended" ? phase.ln : null;
  if (!run || !reading || ln === null) return null;
  return (
    <>
      <style>{markCss(where, ln, phase?.kind !== "count-in" || phase.on)}</style>
      {/* Мить у смузі — тонка риска через усю висоту; ставить її цикл кадрів (`useGlide`). */}
      {where === "strip" && <div ref={marker} aria-hidden className="pointer-events-none fixed left-0 top-0 z-[5] w-0.5" style={{ background: "rgb(59 130 246 / 0.7)", opacity: 0 }} />}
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
    const line = lineHere(where, scroller?.current ?? null);
    if (line === null) return;
    const { bpm, timeSignature } = readMeta(song.doc);
    // Клік іде туди ж, куди йшов би пед (`routeFor`): мій пед звучить тут —
    // клацаю я; хост озброєний — він; інакше — я (`SCROLL-36`).
    const click = routeFor({ localState: DronePlayer.getInstance().getState(), status: hostStatus }) === "host" ? "host" : "device";
    // Аудіо на iOS оживає лише з дотику (`PLAY-15`) — цей тап і є дотиком.
    if (click === "device") Tone.start().catch((error) => console.warn("autoscroll click: audio", error));
    if (click === "device" && cuesFlag.read()) unlockSpeech();
    const draft: AutoscrollRun = {
      line,
      startedAt: Date.now() + START_LEAD_MS,
      bpm: bpm > 0 ? bpm : DEFAULT_BPM,
      timeSignature: /^\d+\/\d+$/.test(timeSignature) ? timeSignature : "4/4",
      device: DEVICE_ID,
      click,
    };
    // Без відліку — такт відліку вже «минув»: рух і клік ідуть з першої долі.
    // Так і клієнти без цього перемикача бачать ту саму позицію.
    if (!readCountIn()) draft.startedAt -= barMs(draft);
    autoscrollChannel().start(songId, withEnd(draft, timedLines(song)));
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
