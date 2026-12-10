/**
 * Автоскрол на екрані (`changes/autoscroll/`, ADR-0012) — однаково у
 * вертикальному редакторі (рядки згори вниз) і в горизонтальному (смуга
 * вбік), щоб на репетиції всі були на одному рядку, хоч би як тримали
 * телефон (Герман 2026-12-09).
 *
 *   кнопка:  [⌄⌄] / [»]  біля дрона, лише в читанні; іде — залита, тап — стоп;
 *            на такт відліку на ній долі, що лишились: 4 3 2 1
 *   відлік:  [⏱] поруч — вмикає й вимикає такт відліку перед рухом, мій на
 *            пристрої; поки автоскрол іде, його не видно
 *   клік:    метроном — лише під автоскрол, у його такт (`click.ts`): клацає
 *            хост звуку, а без нього — пристрій, з якого стартували
 *   рух:     плавний, кадр за кадром (Герман 2026-12-09): вертикально пісня
 *            тече вгору так, що рядок автоскролу тримається біля центру; у
 *            смузі мить (тонка синя риска) тримається на чверті видимої
 *            ширини — зліва видно, що щойно пройшло
 *   рядок:   вертикально — кружечок перед рядком; смуга — підсвічені такти
 *            рядка на таймлайні
 *   край:    тонка синя тінь у тих, хто слідує; бурштинова з боків — у того,
 *            з чийого пристрою стартували
 *
 * Мінімальна версія (Герман 2026-12-09): стартує будь-хто, зупиняє будь-хто,
 * слідують усі на пісні в читанні. Без «удвічі швидше» й без «скрол того, хто
 * стартував, рухає гурт» — вони лишаються в зміні.
 */
import { useEffect, useRef, useState, useSyncExternalStore, type RefObject } from "react";
import * as Tone from "tone";
import { ChevronsDown, ChevronsRight, Timer } from "lucide-react";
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
import { barMs, hasSegments, momentAt, phaseAt, phaseKey, timedLines, type AutoscrollRun, type Moment, type Phase, type TimedLine } from "./run";

/** Де пісня: рядки згори вниз (вертикальний редактор) чи смуга вбік (горизонтальний). */
type Where = "rows" | "strip";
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
  // На новий запис стара фаза ще один рендер лежить у стані — її не показуємо.
  return state && state.run === run ? state.phase : null;
}

/**
 * Рядок, з якого стартувати: вертикально — біля центру екрана, у смузі — під
 * чвертю видимої ширини, там, де під час руху стоїть мить (`SCROLL-35`); а
 * поки видно початок пісні — перший. Тоді стоп і старт знову продовжують з
 * того самого рядка.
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

/** Куди тягнути екран, щоб мить `m` стала на місце, і де мить на екрані (лише смуга). */
type Aim = { want: number; read: () => number; write: (v: number) => void; mark?: () => number | null };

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

function aimStrip(box: HTMLElement | null, lines: TimedLine[], m: Moment): Aim | null {
  const cell = box?.querySelector<HTMLElement>(`[data-strip-line="${lines[m.at].ln}"]`);
  if (!box || !cell) return null;
  const left = box.getBoundingClientRect().left;
  const x = cell.getBoundingClientRect().left - left + box.scrollLeft + xInLine(cell, m.tick, lines[m.at].ticks);
  return {
    want: clamp(x - STRIP_GUTTER - (box.clientWidth - STRIP_GUTTER) * AT, 0, box.scrollWidth - box.clientWidth),
    read: () => box.scrollLeft,
    write: (v) => void (box.scrollLeft = v),
    mark: () => x - box.scrollLeft,
  };
}

/**
 * Плавний рух (Герман 2026-12-09): кожен кадр екран підтягується до точної
 * миті автоскролу. Людина гортнула сама — до наступного рядка екран не тягне,
 * далі повертається (`SCROLL-22`). Риску миті в смузі малює цей самий цикл —
 * прямо в DOM: React на кожен кадр — надто дорого.
 */
function useGlide(where: Where, song: Song, run: AutoscrollRun | null, on: boolean, scroller: Box | undefined, marker: RefObject<HTMLDivElement | null>) {
  useEffect(() => {
    if (!run || !on) return;
    let lines = timedLines(song);
    const refresh = window.setInterval(() => (lines = timedLines(song)), 250);
    const clock = frameClock();
    let pos: number | null = null; // де екран, з дробом: браузер округлює, і малі кроки губились би
    let lastWant: number | null = null;
    let glance: number | null = null; // рядок, на якому людина гортнула сама
    let raf = 0;
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = clock(now);
      const m = lines.length ? momentAt(run, Date.now(), lines) : null;
      const box = scroller?.current ?? null;
      const aim = m && (where === "rows" ? aimRows(lines, m) : aimStrip(box, lines, m));
      if (!m || !aim) return;
      const d = lastWant === null ? 0 : aim.want - lastWant;
      lastWant = aim.want;
      if (pos !== null && Math.abs(aim.read() - pos) > 2) glance = m.at;
      if (glance !== null && glance !== m.at) glance = null;
      if (glance !== null) pos = aim.read();
      else {
        const from = (pos ?? aim.read()) + (Math.abs(d) < JUMP_PX ? d : 0);
        pos = from + (aim.want - from) * (1 - Math.exp(-dt / LAG_S));
        aim.write(pos);
      }
      const mk = marker.current;
      const x = aim.mark?.();
      if (mk && box && x != null) {
        const r = box.getBoundingClientRect();
        mk.style.transform = `translate(${r.left + x}px, ${r.top}px)`;
        mk.style.height = `${box.clientHeight}px`;
        mk.style.opacity = x < STRIP_GUTTER || x > box.clientWidth ? "0" : "1";
      }
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      window.clearInterval(refresh);
    };
  }, [where, song, run, on, scroller, marker]);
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
 * читанні їдуть з ним — плавно, за миттю (`useGlide`). Глянути вбік можна, але
 * на наступному рядку екран повернеться (`SCROLL-22`). У правці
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

  // Клік тут — лише в того, з чийого пристрою стартували, і лише в читанні:
  // вийшов у правку чи з пісні — мій звук стихає (`PLAY-5`), хост клацає далі.
  useEffect(() => {
    if (!run || !reading || !mine || run.click !== "device") return;
    return clickAlong(run, () => timedLines(song));
  }, [run, reading, mine, song]);

  const marker = useRef<HTMLDivElement>(null);
  useGlide(where, song, run, reading, scroller, marker);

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
  const Icon = where === "rows" ? ChevronsDown : ChevronsRight;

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
    autoscrollChannel().start(songId, draft);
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
 * Такт відліку перед рухом (`SCROLL-7`) — вмикач на цьому пристрої: діє на
 * старти звідси. Типово ввімкнений.
 */
const COUNT_IN_KEY = "autoscroll-count-in";
const countInListeners = new Set<() => void>();

function readCountIn(): boolean {
  try {
    return localStorage.getItem(COUNT_IN_KEY) !== "off";
  } catch {
    return true;
  }
}

function writeCountIn(on: boolean) {
  try {
    localStorage.setItem(COUNT_IN_KEY, on ? "on" : "off");
  } catch {
    // Без сховища перемикач живе до перезавантаження — і так годиться.
  }
  countInListeners.forEach((fn) => fn());
}

const subscribeCountIn = (fn: () => void) => {
  countInListeners.add(fn);
  return () => void countInListeners.delete(fn);
};

/**
 * Перемикач відліку — поруч із кнопкою автоскролу (`SCROLL-37`): увімкнений —
 * залитий контур, вимкнений — блідий. Поки автоскрол іде, його не видно:
 * відлік уже був або його не було.
 */
export function CountInToggle({ song, className }: { song: Song | null; className?: string }) {
  const songId = useSongId();
  const run = useAutoscrollRun(songId ?? null);
  const on = useSyncExternalStore(subscribeCountIn, readCountIn);
  if (run || !song) return null;
  return (
    <Button
      variant="ghost"
      size="icon"
      className={cn(MENU_TILE, on ? "border-primary text-primary" : "text-stone-400", className)}
      onClick={() => writeCountIn(!on)}
      aria-pressed={on}
      aria-label="Відлік перед автоскролом"
      title={on ? "Відлік у такт перед автоскролом — увімкнено" : "Автоскрол рушає одразу, без відліку"}
    >
      <Timer className="size-6" strokeWidth={2.25} />
    </Button>
  );
}
