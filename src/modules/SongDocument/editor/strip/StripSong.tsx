/**
 * Горизонтальний редактор пісні (`SONG-120`) — ПК і телефон лежачи, один
 * вигляд на весь екран, поверх звичайних барів (`SONG-97`, `SONG-98`).
 *
 * Згори — **одна панель** з усім керуванням, як у DAW (Герман 2026-12-06):
 *
 *   [←] [Назва ▾]          [дрон] [автоскрол]          [⋯] [📖|✏️]
 *    проєкт                 посередині — звук гурту        меню й режим
 *
 * Назва — уся мета-дата пісні (темп, розмір, тональність, капо, «Показ»,
 * «Доріжки») окремою панеллю, щоб не забирала місце в пісні. Під панеллю —
 * таймлайн і сама пісня однією смугою (`Strip`), гортається вбік і вниз;
 * таймлайн завжди згори.
 *
 * Клітинкових доріжок (таби, кахон, піаніно, прямокутники) у смузі немає (з
 * 2026-12-18): таби й кахон — у своїх редакторах.
 *
 * Правка — задуми на загальній доріжці й примітки на доріжках учасників
 * (`usePlanEdit`), в обох режимах; слова й акорди наявних рядків — на місці,
 * тапом (`SONG-130`, `Strip`); структура — в Аркуші (вертикальному редакторі).
 */
import { useEffect, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { useCanAnnotate, useCanEditContent, useCanPlay, useCapoApplies } from "#modules/SingleSong/mode";
import { PlaybackControls } from "#modules/SingleSong/components/SongControls/PlaybackControls";
import { SongActions } from "#modules/SingleSong/components/SongControls/SongActions";
import { readMeta, Song } from "../../model";
import { AutoscrollButton, AutoscrollFollow, CountInToggle, CuesToggle } from "../../autoscroll/Autoscroll";
import { SongHeader } from "../header/SongHeader";
import { BackButton, ModeToggle, SMALL_TILES } from "../header/SongTopBar";
import { Strip } from "./Strip";
import { useDynamicsLanes, useStripView } from "./useStripView";
import { usePlanEdit } from "./usePlanEdit";

const PAPER = "#f8f5eb";

const HINT = {
  desktop:
    "На ПК правляться задуми на загальній доріжці й примітки на доріжках учасників (клік по доріжці — контур, клік по контуру — новий блок; краї тягнуться, блок переносять; клік по виділеному — текст і колір). Слова й акорди — клік по них (Enter — записати, Esc — скасувати); структуру — в Аркуші (⋯ → «Редактор» → «Аркуш»).",
  landscape:
    "Лежачи правляться задуми на загальній доріжці й примітки на доріжках учасників (тап по доріжці — контур, тап по контуру — новий блок; краї тягнуться, блок переносять затримавши палець; тап по виділеному — текст і колір). Слова й акорди — тап по них; структуру — в Аркуші (⋯ → «Редактор» → «Аркуш»).",
};

export function StripSong({ song, format }: { song: Song; format: "desktop" | "landscape" }) {
  const view = useStripView(song);
  const { me } = view;
  const canEdit = useCanEditContent();
  const canAnnotate = useCanAnnotate();
  const capoApplies = useCapoApplies();
  const reading = useCanPlay();
  const [metaOpen, setMetaOpen] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  const meta = readMeta(song.doc);
  const dynamicsLanes = useDynamicsLanes(song, me);
  // Задуми й примітки на доріжках — в обох режимах (`SONG-106`, `SONG-120`).
  const plans = usePlanEdit({ song, me, zoom: view.zoom, stepPx: view.stepPx, on: canAnnotate });

  // Сторінка під цим виглядом не гортається: гортається сама смуга.
  useEffect(() => {
    const html = document.documentElement;
    const was = html.style.overflow;
    html.style.overflow = "hidden";
    return () => void (html.style.overflow = was);
  }, []);

  return (
    <div className="fixed inset-0 z-50 flex flex-col" style={{ background: PAPER, paddingLeft: "env(safe-area-inset-left)", paddingRight: "env(safe-area-inset-right)" }}>
      {/* Панель: ліворуч — пісня, посередині — транспорт, праворуч — меню й режим. Межа — явна лінія; тіні немає: вона лягала б на таймлайн. */}
      <header
        className={cn("relative z-[6] grid shrink-0 grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-1.5 border-b border-stone-300 px-1.5 py-1", SMALL_TILES)}
        style={{ background: PAPER, paddingTop: "max(0.25rem, env(safe-area-inset-top))" }}
      >
        <div className="flex min-w-0 items-center gap-1.5">
          <BackButton />
          <button
            type="button"
            onClick={() => setMetaOpen((v) => !v)}
            aria-expanded={metaOpen}
            className="flex min-w-0 items-center gap-1 rounded-lg px-1.5 py-1 text-left hover:bg-black/5"
            title="Про пісню: темп, розмір, тональність, капо, показ, доріжки"
          >
            <span className="truncate text-base font-bold text-[#1e3a8a]">{meta.name || "Без назви"}</span>
            <ChevronDown className={cn("size-4 shrink-0 text-stone-500 transition-transform", metaOpen && "rotate-180")} />
          </button>
        </div>
        <div className="flex items-center gap-1.5">
          <PlaybackControls />
          {/* Автоскрол гурту — біля дрона, лише в читанні (`SCROLL-4`, `SCROLL-5`). */}
          {reading && <AutoscrollButton song={song} where="strip" scroller={scroller} />}
          {reading && <CountInToggle song={song} />}
          {reading && <CuesToggle song={song} />}
        </div>
        <div className="flex min-w-0 items-center justify-end gap-1.5">
          <SongActions />
          <ModeToggle />
        </div>
      </header>
      {metaOpen && (
        <div className="absolute left-1.5 top-12 z-10 max-h-[70dvh] w-[min(28rem,calc(100%-0.75rem))] overflow-auto rounded-xl border border-stone-200 bg-[#f8f5eb] p-2 shadow-lg">
          <SongHeader song={song} me={me} canEdit={canEdit} capoApplies={capoApplies} dynamicsLanes={dynamicsLanes} />
          {canEdit && <p className="mt-1 px-1.5 text-xs text-stone-500">{HINT[format]}</p>}
        </div>
      )}
      <div className="flex min-h-0 flex-1">
        <div ref={scroller} className="min-h-0 min-w-0 flex-1 overflow-auto overscroll-contain" onClick={() => metaOpen && setMetaOpen(false)}>
          <Strip song={song} {...view} edit={canEdit} plans={plans} />
        </div>
        <AutoscrollFollow song={song} where="strip" scroller={scroller} />
      </div>
    </div>
  );
}

