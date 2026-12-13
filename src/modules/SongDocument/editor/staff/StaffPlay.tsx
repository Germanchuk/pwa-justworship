/**
 * Програвання доріжки в редакторах на нотному стані (`SONG-150`) — плитки під шапкою справа, стовпчиком:
 *
 *   не грає:  [↻] [▶]
 *   грає:     [⌖] [↻] [70 %] [■]     ⌖ — «до такту, що грає», коли стеження вимкнулось
 *
 * Звучить лише доріжка, що на екрані (таби чи кахон), тактами — послідовністю програвача
 * (`Sequence`). ▶ — від курсора (у читанні — від такту під зоною «де ми») до
 * кінця пісні; з ↻ — по колу виділені такти, без виділення — такт старту. ↻ на
 * ходу й нове виділення діють з кінця такту, що звучить. Це окреме від
 * спільного скролу гурту: лише на цьому пристрої.
 *
 * Такт, що грає, підсвічений, по ньому йде голка; пісня гортається за ним, доки
 * людина не погортає сама. Голку й підсвітку малює цикл кадрів прямо в DOM, як у
 * вертикальному транспорті: React на кожен кадр перемальовував би всі такти.
 */
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Crosshair, Play, Repeat, Square } from "lucide-react";
import { cn } from "@/lib/utils";
import { readTempo, Song } from "../../model";
import { lanePlayer } from "../../playback/player";
import type { Span } from "../../playback/timeline";
import { TempoMenu } from "../playback/Transport";
import { STRIP_BUTTON } from "../strip/StripTransport";
import { needleLeft } from "./shared";

/** Такт, що грає, — жовта накладка з множенням: тонує й підкладки ладів. */
const PLAYING_CSS =
  "[data-staff-bar][data-playing]::after { content: ''; position: absolute; inset: 0; border-radius: 4px; background: rgba(250, 204, 21, 0.3); mix-blend-mode: multiply; pointer-events: none; }";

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
  perBar: number;
  plan: StaffPlan;
  /** Що грає — для кнопки: «таби», «кахон». */
  what: string;
  /** Змінилось виділення — коло на ходу переїжджає на нове. */
  selectionKey: string;
  /** Доріжки, що не звучать: усі, крім тієї, що на екрані. */
  hidden: () => readonly string[];
};

export function StaffPlay({ song, me, perBar, plan, what, selectionKey, hidden }: Props) {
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
    setFollow(true);
    lanePlayer.start({ song, from: spans[0], hidden, percent, sequence: { spans, cycle: loop } }).catch((error) => console.error("lane playback", error));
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
    const scroller = document.querySelector("[data-staff-scroller]");
    if (!playing || !scroller) return;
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
    let key = "";
    let bar: HTMLElement | null = null;
    let shownCount: number | null = null;
    const clear = () => {
      bar?.removeAttribute("data-playing");
      const needle = bar?.querySelector<HTMLElement>("[data-needle]");
      if (needle) needle.style.display = "";
    };
    const frame = () => {
      const left = lanePlayer.countLeft();
      if (left !== shownCount) setCount((shownCount = left));
      const needle = lanePlayer.needle();
      const from = needle ? Math.floor(needle.tick / perBar) * perBar : 0;
      const next = needle ? `${needle.line}:${from}` : "";
      if (next !== key) {
        clear();
        key = next;
        bar = next ? document.querySelector<HTMLElement>(`[data-staff-scroller] [data-staff-bar="${next}"]`) : null;
        bar?.setAttribute("data-playing", "");
        if (bar && followRef.current) toBar(bar);
      }
      const el = bar?.querySelector<HTMLElement>("[data-needle]");
      if (el && needle && bar) {
        el.style.display = "block";
        el.style.left = needleLeft(needle.tick - from, Number(bar.dataset.ticks) || perBar);
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      clear();
      setCount(null);
    };
  }, [state, perBar]);

  // Стеження повернули — одразу до такту, що грає.
  useEffect(() => {
    const bar = follow ? document.querySelector<HTMLElement>("[data-staff-scroller] [data-staff-bar][data-playing]") : null;
    if (bar) toBar(bar);
  }, [follow]);

  return (
    <>
      {playing && <style>{PLAYING_CSS}</style>}
      {playing && !follow && (
        <button type="button" className={STRIP_BUTTON} onClick={() => setFollow(true)} aria-label="До такту, що грає" title="До такту, що грає">
          <Crosshair className="size-5" />
        </button>
      )}
      <button
        type="button"
        className={cn(STRIP_BUTTON, loop && "bg-primary text-primary-foreground")}
        onClick={toggleLoop}
        aria-pressed={loop}
        aria-label="По колу"
        title={loop ? "Не по колу" : "По колу: виділені такти чи такт курсора"}
      >
        <Repeat className="size-5" />
      </button>
      {playing && <TempoMenu song={song} me={me} className={STRIP_BUTTON} side="left" />}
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

/** Такт, що грає, — під зону «де ми», щоб наступні було видно. */
function toBar(bar: HTMLElement) {
  const zone = document.querySelector<HTMLElement>("[data-staff-now]");
  bar.style.scrollMarginTop = `${(zone?.offsetHeight ?? 0) + 4}px`;
  bar.scrollIntoView({ block: "start", behavior: "smooth" });
}
