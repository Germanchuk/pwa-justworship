/**
 * Програвання доріжок у смузі (`PLAY-50`) — і лежачи на телефоні, і на ПК.
 * Звідки грати — тап по таймлайну рядка, без нього — перший рядок біля лівого
 * краю. Голка — риска через усю смугу; смуга плавно пливе під нею
 * (`followNeedle`), доки людина не погортає сама (⌖ повертає).
 *
 * Повтор (↻) — перемикач, і до старту: з ним ▶ крутить рядок старту, тап по
 * таймлайну переносить коло туди, а ■ повтору не знімає.
 *
 * `scroller` — контейнер смуги, що гортається вбік.
 *
 * Хто може правити, має ще 🎤 — запис вокалу в доріжку піаніно (`VocalRecord`):
 * той самий ▶ (звідки, відлік, голка), лише з мікрофоном і без повтору; після
 * ■ замість транспорту — чернетка дубля.
 */
import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type RefObject,
} from "react";
import { Crosshair, Play, Repeat, Square } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  CELL_KINDS,
  readHiddenLanes,
  readTempo,
  songLanes,
  Song,
} from "../../model";
import { lanePlayer } from "../../playback/player";
import { vocalRecorder } from "../../playback/recorder";
import { DraftBar, RecordButton } from "./VocalRecord";
import { linePlan, nextLine, Span } from "../../playback/timeline";
import { followNeedle, frameClock } from "../playback/follow";
import { getPlayMark, onPlayMark, setPlayMark } from "../playback/mark";
import { TempoMenu } from "../playback/Transport";
import { BAR_PX } from "../elements/stepGeometry";
import { STRIP_GUTTER } from "./Strip";

export const STRIP_BUTTON =
  "inline-flex size-10 shrink-0 items-center justify-center rounded-[14px] glass";

type Props = {
  song: Song;
  me: string | null;
  scroller: RefObject<HTMLDivElement | null>;
  menuSide?: "top" | "bottom";
  /** Може правити — є запис вокалу. */
  canEdit?: boolean;
  zoom?: number;
};

export function StripTransport({
  song,
  me,
  scroller,
  menuSide = "bottom",
  canEdit = false,
  zoom,
}: Props) {
  const state = useSyncExternalStore(lanePlayer.listen, lanePlayer.getState);
  const rec = useSyncExternalStore(
    vocalRecorder.listen,
    vocalRecorder.getState,
  );
  const loop = useSyncExternalStore(lanePlayer.listen, lanePlayer.repeating);
  const [count, setCount] = useState<number | null>(null);
  const [follow, setFollow] = useState(true);
  const followRef = useRef(follow);
  followRef.current = follow;
  const hidden = () => (me ? readHiddenLanes(song.doc, me) : []);
  const percent = () => (me ? readTempo(song.doc, me) : 100);
  const root = () => scroller.current ?? document;

  /** Перший рядок, якого видно таймлайн, — біля лівого краю. */
  const firstLine = () => {
    const box = scroller.current?.getBoundingClientRect();
    const rows = Array.from(
      root().querySelectorAll<HTMLElement>("[data-strip-line]"),
    );
    const hit = rows.find((r) => {
      const at = r.getBoundingClientRect();
      return at.right > (box?.left ?? 0) + STRIP_GUTTER + 8;
    });
    return hit ? Number(hit.dataset.stripLine) : 0;
  };
  const spanFrom = (line: number): Span | null => {
    const plan = linePlan(song, line, hidden());
    return plan
      ? { line, from: 0, to: plan.length }
      : (nextLine(song, line, hidden()) ?? nextLine(song, -1, hidden()));
  };
  const play = (from: Span | null) => {
    if (!from) return;
    setFollow(true);
    lanePlayer
      .start({ song, from, hidden, percent })
      .catch((error) => console.error("lane playback", error));
  };

  useEffect(
    () => () => {
      vocalRecorder.discard();
      lanePlayer.reset();
      setPlayMark(null);
    },
    [song],
  );
  // Тап по таймлайну під час гри — грати звідти (з повтором — коло переїжджає туди).
  useEffect(
    () =>
      onPlayMark(() => {
        const mark = getPlayMark();
        if (
          mark !== null &&
          lanePlayer.getState() !== "idle" &&
          vocalRecorder.getState() === "idle"
        )
          play(spanFrom(mark));
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [song, me],
  );
  // Гортаєш сам — стеження вимикається.
  useEffect(() => {
    const el: HTMLElement | Window = scroller.current ?? window;
    if (state === "idle") return;
    const off = () => setFollow(false);
    el.addEventListener("wheel", off, { passive: true });
    el.addEventListener("touchmove", off, { passive: true });
    return () => {
      el.removeEventListener("wheel", off);
      el.removeEventListener("touchmove", off);
    };
  }, [state, scroller]);

  // Голка й стеження — цикл кадрів (позиція — з годинника аудіо).
  useEffect(() => {
    if (state === "idle") return;
    let raf = 0;
    let shownCount: number | null = null;
    let shown: HTMLElement | null = null;
    const clock = frameClock();
    const frame = (now: number) => {
      const dt = clock(now);
      const left = lanePlayer.countLeft();
      if (left !== shownCount) setCount((shownCount = left));
      const needle = lanePlayer.needle();
      const ruler =
        needle &&
        root().querySelector<HTMLElement>(`[data-strip-line="${needle.line}"]`);
      const strip = ruler?.closest<HTMLElement>("[data-strip]");
      const n =
        strip?.querySelector<HTMLElement>("[data-strip-needle]") ?? null;
      if (shown && shown !== n) shown.style.display = "none";
      shown = n;
      if (n && ruler && needle && strip) {
        const cells = Number(ruler.dataset.cells);
        const cellTicks = Number(ruler.dataset.cellTicks);
        const bar = Number(ruler.dataset.barTicks);
        const stepPx = Number(ruler.dataset.stepPx); // розмір кроку (`stepSize`) — той, яким намальовано таймлайн
        const b = Math.floor(needle.tick / bar);
        const within = needle.tick - b * bar;
        const x =
          ruler.offsetLeft +
          b * (BAR_PX + cells * stepPx) +
          BAR_PX +
          (within / cellTicks) * stepPx;
        n.style.display = "block";
        n.style.left = `${x}px`;
        // Смуга вбік — у своєму контейнері, плавно.
        const box = strip.parentElement;
        if (followRef.current && box) followNeedle(box, x, dt, STRIP_GUTTER);
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      if (shown) shown.style.display = "none";
      setCount(null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, scroller]);

  const hasCells = songLanes(song.doc).some((l) =>
    (CELL_KINDS as readonly string[]).includes(l.kind),
  );
  if (!hasCells && !canEdit) return null;
  if (rec === "analyzing" || rec === "review") return <DraftBar />;
  const playing = state !== "idle";
  const recording = rec !== "idle";
  const record = canEdit && (
    <RecordButton
      song={song}
      me={me}
      zoom={zoom}
      from={() => spanFrom(getPlayMark() ?? firstLine())}
      side={menuSide}
    />
  );
  if (!hasCells) return record;
  return (
    <div className="flex items-center gap-1">
      {playing && !follow && (
        <button
          type="button"
          className={STRIP_BUTTON}
          onClick={() => setFollow(true)}
          aria-label="До голки"
          title="До голки"
        >
          <Crosshair className="size-5" />
        </button>
      )}
      {!recording && (
        <button
          type="button"
          className={cn(
            STRIP_BUTTON,
            loop && "bg-primary text-primary-foreground",
          )}
          onClick={() => lanePlayer.setLoop(!loop)}
          aria-pressed={loop}
          aria-label="Повтор"
          title={loop ? "Без повтору" : "Повторювати рядок"}
        >
          <Repeat className="size-5" />
        </button>
      )}
      {playing && (
        <TempoMenu
          song={song}
          me={me}
          className={STRIP_BUTTON}
          side={menuSide}
        />
      )}
      <button
        type="button"
        className={cn(
          STRIP_BUTTON,
          playing && "bg-primary text-primary-foreground",
        )}
        onClick={() =>
          recording
            ? vocalRecorder.stop()
            : playing
              ? lanePlayer.stop()
              : play(spanFrom(getPlayMark() ?? firstLine()))
        }
        aria-label={playing ? "Зупинити" : "Грати доріжки"}
        title={playing ? "Зупинити" : "Грати доріжки"}
      >
        {count !== null ? (
          <span className="text-base font-bold">{count}</span>
        ) : playing ? (
          <Square className="size-4" fill="currentColor" />
        ) : (
          <Play className="size-5" />
        )}
      </button>
      {record}
    </div>
  );
}
