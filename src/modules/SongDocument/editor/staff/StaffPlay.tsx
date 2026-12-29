/**
 * Програвання доріжки в редакторах на нотному стані (`SONG-150`) — плитки під шапкою справа, стовпчиком:
 *
 *   не грає:  [↻] [⏱] [♩] [▶]            ⏱ — такт відліку перед ▶: так чи ні (`PLAY-69`, вокал і кахон)
 *   грає:     [⌖] [↻] [70 %] [♩] [■]     ⌖ — «до такту, що грає», коли стеження вимкнулось
 *                                        ♩ — метроном, поки грає (`PLAY-71`, вокал і кахон)
 *
 * У правці вокалу й кахона плитки — в нижньому ряду клавіатури, під великим пальцем.
 *
 * Звучить лише доріжка, що на екрані, — у вокалу й кахона під нею тихо акорди (`sound`), —
 * тактами: послідовністю програвача (`Sequence`). ▶ — від курсора (у читанні — від такту під зоною «де ми») до
 * кінця пісні; з ↻ — по колу виділені такти, без виділення — такт старту. ↻ на
 * ходу й нове виділення діють з кінця такту, що звучить. Це окреме від
 * спільного скролу гурту: лише на цьому пристрої.
 *
 * Такт, що грає, підсвічений, по ньому йде голка; пісня гортається за ним, доки
 * людина не погортає сама. У вокалі такти йдуть убік (`roll`): голка стоїть на
 * чверті ширини, а такти плавно течуть під нею, як у смузі. Голку й підсвітку малює цикл кадрів прямо в DOM, як у
 * вертикальному транспорті: React на кожен кадр перемальовував би всі такти.
 */
import { useEffect, useRef, useState, useSyncExternalStore, type RefObject } from "react";
import { Crosshair, Metronome, Play, Repeat, Square, Timer, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import type { DeviceFlag } from "#utils/deviceFlag";
import { readTempo, Song } from "../../model";
import { lanePlayer } from "../../playback/player";
import type { Samples } from "../../playback/instruments";
import type { LinePlan, Span } from "../../playback/timeline";
import { PaneTiles } from "../../views/SongScreen";
import { TempoMenu } from "../playback/Transport";
import { STRIP_BUTTON } from "../header/SongTopBar";
import { hideNeedle, rollX, showNeedle, staffSpot } from "../../autoscroll/axes";
import { followNeedle, frameClock } from "../playback/follow";
import { KEYS_PX } from "../vocal/roll";

/** Такт, що грає, — накладка з множенням: тонує й підкладки ладів. Такт моменту (`NOW_BLEED`) підсвічено й без неї. */
const PLAYING_CSS =
  "[data-staff-bar][data-playing]:not(:has(> [data-staff-now]))::after { content: ''; position: absolute; inset: 0; border-radius: 4px; background: rgba(243, 180, 67, 0.28); mix-blend-mode: multiply; pointer-events: none; }";

/** Що грати — проміжки тактів по черзі. */
export type StaffPlan = {
  /** Від місця старту до кінця пісні. */
  toEnd: () => Span[];
  /** По колу: виділені такти, без них — такт, де `last`, чи такт старту. */
  loop: (last: Span | null) => Span[];
  /** Такти після того, де `last`, — до кінця пісні. */
  after: (last: Span) => Span[];
};

type Props = {
  song: Song;
  me: string | null;
  plan: StaffPlan;
  /** Що грає — для кнопки: «таби», «кахон». */
  what: string;
  /** Змінилось виділення — коло на ходу переїжджає на нове. */
  selectionKey: string;
  /** Доріжки, що не звучать: усі, крім тієї, що на екрані. */
  hidden: () => readonly string[];
  /** Що звучить у рядку, коли це не сама доріжка, — вона й акорди (`vocalPlan`, `cajonPlan`). */
  sound?: (line: number) => LinePlan | null;
  /** Семпли, яких вистачить для `sound`. */
  samples?: () => Promise<Samples>;
  /** Вмикач відліку (⏱); без нього відлік є завжди. */
  countIn?: DeviceFlag;
  /** Вмикач метронома; без нього метронома немає. */
  click?: DeviceFlag;
  /** Коробка вигляду табів: такти шукаю лише в ній (зміна `song-views`). */
  scroller: RefObject<HTMLElement | null>;
  /** Такти стоять у ряд і гортаються вбік (вокал). */
  roll?: boolean;
  /** Пишуть ритм (`SONG-203`): він іде вперед, тож кола немає. */
  recording?: boolean;
  /** Плитки стоять у ряду клавіатури, де місця обмаль: «⌖» — окремо, у стовпчику плиток екрана. */
  aside?: boolean;
};

export function StaffPlay({ song, me, plan, what, selectionKey, hidden, sound, samples, countIn, click, scroller: box, roll, recording, aside }: Props) {
  const state = useSyncExternalStore(lanePlayer.listen, lanePlayer.getState);
  const [loop, setLoop] = useState(false);
  const [count, setCount] = useState<number | null>(null);
  const [follow, setFollow] = useState(true);
  const followRef = useRef(follow);
  followRef.current = follow;
  const percent = () => (me ? readTempo(song.doc, me) : 100);
  const playing = state !== "idle";

  const play = () => {
    const spans = loop ? plan.loop(null) : plan.toEnd();
    if (!spans.length) return;
    lanePlayer
      .start({ song, from: spans[0], hidden, percent, sequence: { spans, cycle: loop }, plan: sound, samples, countIn: countIn?.read(), click: click?.read })
      .catch((error) => console.error("lane playback", error));
  };

  /** ↻ — і до старту; на ходу — з кінця такту, що звучить: коло тут чи далі до кінця. */
  const toggleLoop = () => {
    const on = !loop;
    setLoop(on);
    if (lanePlayer.getState() === "idle") return;
    const last = lanePlayer.lastSpan();
    lanePlayer.setSequence({ spans: on ? plan.loop(last) : last ? plan.after(last) : plan.toEnd(), cycle: on });
  };

  // Нове виділення під час кола — крутити його.
  useEffect(() => {
    if (loop && lanePlayer.getState() !== "idle") lanePlayer.setSequence({ spans: plan.loop(lanePlayer.lastSpan()), cycle: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectionKey]);

  // Пішли з редактора чи з пісні — тиша.
  useEffect(() => () => lanePlayer.reset(), [song]);

  // Гортаєш сам — стеження вимикається.
  useEffect(() => {
    const scroller = box.current;
    if (!playing || !scroller) return;
    setFollow(true);
    const off = () => setFollow(false);
    scroller.addEventListener("touchmove", off, { passive: true });
    scroller.addEventListener("wheel", off, { passive: true });
    return () => {
      scroller.removeEventListener("touchmove", off);
      scroller.removeEventListener("wheel", off);
    };
  }, [playing]);

  // Відлік, такт, що грає, голка, стеження — цикл кадрів.
  useEffect(() => {
    if (state === "idle") return;
    let raf = 0;
    let bar: HTMLElement | null = null;
    let shownCount: number | null = null;
    const clock = frameClock();
    const clear = () => {
      bar?.removeAttribute("data-playing");
      hideNeedle(bar);
    };
    const frame = (now: number) => {
      const dt = clock(now);
      const left = lanePlayer.countLeft();
      if (left !== shownCount) setCount((shownCount = left));
      const needle = lanePlayer.needle();
      const spot = needle && box.current ? staffSpot(box.current, needle.line, needle.tick) : null;
      if ((spot?.bar ?? null) !== bar) {
        clear();
        bar = spot?.bar ?? null;
        bar?.setAttribute("data-playing", "");
        if (bar && followRef.current && !roll) toBar(bar);
      }
      if (spot) showNeedle(spot);
      if (spot && roll && followRef.current) followNeedle(box.current!, rollX(box.current!, spot), dt, KEYS_PX);
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      clear();
      setCount(null);
    };
  }, [state, roll]);

  // Стеження повернули — одразу до такту, що грає (убік доїжджає сам цикл кадрів).
  useEffect(() => {
    const bar = follow && !roll ? (box.current?.querySelector<HTMLElement>("[data-staff-bar][data-playing]") ?? null) : null;
    if (bar) toBar(bar);
  }, [follow, roll]);

  const back = playing && !follow && (
    <button type="button" className={STRIP_BUTTON} onClick={() => setFollow(true)} aria-label="До такту, що грає" title="До такту, що грає">
      <Crosshair className="size-5" />
    </button>
  );

  return (
    <>
      {playing && !roll && <style>{PLAYING_CSS}</style>}
      {aside ? <PaneTiles>{back}</PaneTiles> : back}
      <button
        type="button"
        className={cn(STRIP_BUTTON, "disabled:opacity-35", loop && "bg-primary text-primary-foreground")}
        onClick={toggleLoop}
        disabled={recording}
        aria-pressed={loop}
        aria-label="По колу"
        title={loop ? "Не по колу" : "По колу: виділені такти чи такт курсора"}
      >
        <Repeat className="size-5" />
      </button>
      {/* Те саме місце: до старту — відлік, на ходу — темп, тож сусідні кнопки не зсуваються. */}
      {playing ? (
        <TempoMenu song={song} me={me} className={STRIP_BUTTON} side="left" />
      ) : (
        countIn && <FlagButton flag={countIn} icon={Timer} label="Відлік перед програванням" on="Перед програванням — такт відліку" off="Грає одразу, без відліку" />
      )}
      {click && <FlagButton flag={click} icon={Metronome} label="Метроном" on="Метроном клацає, поки грає" off="Грає без метронома" />}
      <button
        type="button"
        className={cn(STRIP_BUTTON, playing && "bg-primary text-primary-foreground")}
        onClick={() => (playing ? lanePlayer.stop() : play())}
        aria-label={playing ? "Зупинити" : `Грати ${what}`}
        title={playing ? "Зупинити" : `Грати ${what}`}
      >
        {count !== null ? <span className="text-base font-bold">{count}</span> : playing ? <Square className="size-4" fill="currentColor" /> : <Play className="size-5" />}
      </button>
    </>
  );
}

/** Вмикач — на вигляд як перемикач відліку в автоскролу (`SCROLL-37`): увімкнений — у темному контурі, вимкнений — блідий. `on`, `off` — підказки. */
function FlagButton({ flag, icon: Icon, label, on: whenOn, off: whenOff }: { flag: DeviceFlag; icon: LucideIcon; label: string; on: string; off: string }) {
  const on = useSyncExternalStore(flag.subscribe, flag.read);
  return (
    <button
      type="button"
      className={cn(STRIP_BUTTON, on ? "border-primary text-primary" : "text-stone-400")}
      onClick={() => flag.write(!on)}
      aria-pressed={on}
      aria-label={label}
      title={on ? whenOn : whenOff}
    >
      <Icon className="size-5" />
    </button>
  );
}

/** Такт, що грає, — згори вигляду, щоб наступні було видно. */
function toBar(bar: HTMLElement) {
  bar.style.scrollMarginTop = "4px";
  bar.scrollIntoView({ block: "start", behavior: "smooth" });
}
