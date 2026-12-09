/**
 * Горизонтальний редактор пісні (`SONG-120`) — ПК і телефон лежачи, один
 * вигляд на весь екран, поверх звичайних барів (`SONG-97`, `SONG-98`).
 *
 * Згори — **одна панель** з усім керуванням, як у DAW (Герман 2026-12-06):
 *
 *   [←] [Назва ▾]          [темп 🎤 ⌖ ↻ ▶] [дрон]          [⋯] [📖|✏️]
 *    проєкт                 транспорт — посередині          меню й режим
 *
 * Назва — уся мета-дата пісні (темп, розмір, тональність, капо, «Показ»,
 * «Доріжки») окремою панеллю, щоб не забирала місце в пісні. Під панеллю —
 * таймлайн і сама пісня однією смугою (`Strip`), гортається вбік і вниз;
 * таймлайн завжди згори.
 *
 * Правка — задуми динаміки й довжина рядка (`usePlanEdit`), ноти піаніно, як
 * у FL Studio (`usePianoEdit`), лежачи ще таби — дошкою ладів справа
 * (`StripCellEditor`); слова й акорди наявних рядків — на місці, тапом
 * (`SONG-130`, `Strip`); структура — у вертикальному редакторі.
 * Примітки — в обох режимах, на кроках (`useStripSteps`: лежачи — довгим
 * натиском, на ПК — затримкою кнопки чи протягом): палітра й меню позначки —
 * панеллю справа (`StripNotes`). Лежачи у правці виділені кроки ще копіюють і
 * переносять (`clip.ts`).
 */
import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { ArrowLeftIcon } from "@heroicons/react/24/outline";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { barSpot } from "#layout/BottomBar/path";
import { useCanAnnotate, useCanEditContent, useCanPlay, useCapoApplies, useSetSongMode, useSongMode } from "#modules/SingleSong/mode";
import { MODES } from "#modules/SingleSong/components/SongControls/ModeSwitch/ModeSwitch";
import { PlaybackControls } from "#modules/SingleSong/components/SongControls/PlaybackControls";
import { SongActions } from "#modules/SingleSong/components/SongControls/SongActions";
import { readMeta, Song, songLanes } from "../../model";
import { AutoscrollButton, AutoscrollFollow, CountInToggle } from "../../autoscroll/Autoscroll";
import { SongHeader } from "../header/SongHeader";
import { Strip } from "./Strip";
import { STRIP_BUTTON, StripTransport } from "./StripTransport";
import { useDynamicsLanes, useStripView } from "./useStripView";
import { StripCellEditor } from "./StripCellEditor";
import { StripNotes } from "./StripNotes";
import { usePianoEdit } from "./usePianoEdit";
import { usePlanEdit } from "./usePlanEdit";
import { useStripSteps } from "./useStripSteps";

/** Кнопки меню пісні в панелі менші: висота екрана лежачи — на вагу золота, а на ПК — місце доріжкам. */
const SMALL_TILES = "[&_.size-13]:size-10 [&_.size-13]:rounded-[14px] [&_svg]:max-h-6 [&_svg]:max-w-6";
/** Кнопки палітри й меню позначки — теж менші. */
const SMALL_ITEMS = "[&_.size-11]:size-9 [&_.size-11]:rounded-[11px] [&_svg]:max-h-5 [&_svg]:max-w-5";
const PAPER = "#f8f5eb";

const HINT = {
  desktop:
    "На ПК правляться задуми динаміки (клік по доріжці — новий задум, краї тягнуться, клік по тексту — коментар і колір), довжина рядка (квадратик на початку рядка на таймлайні) і піаніно — як у FL Studio: клік ставить ноту, протяг переносить, край — довжина, правий клік стирає. Слова й акорди — клік по них (Enter — записати, Esc — скасувати); структуру — у вертикальному редакторі (⋯ → «Відкрити вертикальний редактор»).",
  landscape:
    "Лежачи правляться задуми динаміки (тап по доріжці — новий задум, краї тягнуться, тап по тексту — коментар і колір), довжина рядка (квадратик на початку рядка на таймлайні), таби (дошка справа) і піаніно: тап ставить ноту, тап по ноті стирає, протяг ноти переносить, край — довжина. Слова й акорди — тап по них; структуру — у вертикальному редакторі (⋯ → «Відкрити вертикальний редактор»).",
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
  const phone = format === "landscape";
  const dynamicsLanes = useDynamicsLanes(song, me);
  const tabsShown = songLanes(song.doc).some((l) => l.kind === "tab" && view.lanes.includes(l.id));
  // Кроки — в обох режимах: примітки; лежачи у правці ще копіювати й переносити.
  const sel = useStripSteps(scroller, { song, zoom: view.zoom, notes: view.notes, on: canAnnotate && !!me, edit: phone && canEdit, pianoEdit: canEdit });
  usePianoEdit(scroller, { song, zoom: view.zoom, on: canEdit });
  // Задуми динаміки — в обох режимах, як примітки на кроках (`SONG-106`, `SONG-120`).
  const plans = usePlanEdit({ song, me, zoom: view.zoom, stepPx: view.stepPx, on: canAnnotate });
  const notesUi = !!me && (!!sel.steps || sel.picked.length > 0);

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
          <StripTransport song={song} me={me} scroller={scroller} canEdit={canEdit} zoom={view.zoom} />
          <PlaybackControls />
          {/* Автоскрол гурту — біля дрона, лише в читанні (`SCROLL-4`, `SCROLL-5`). */}
          {reading && <AutoscrollButton song={song} where="strip" scroller={scroller} />}
          {reading && <CountInToggle song={song} />}
        </div>
        <div className="flex min-w-0 items-center justify-end gap-1.5">
          <SongActions />
          <ModeToggle />
        </div>
      </header>
      {metaOpen && (
        <div className="absolute left-1.5 top-12 z-10 max-h-[70dvh] w-[min(28rem,calc(100%-0.75rem))] overflow-auto rounded-xl border border-stone-200 bg-[#f8f5eb] p-2 shadow-lg">
          <SongHeader song={song} me={me} canEdit={canEdit} capoApplies={capoApplies} change={(fn) => song.doc.transact(fn)} dynamicsLanes={dynamicsLanes} />
          {canEdit && <p className="mt-1 px-1.5 text-xs text-stone-500">{HINT[format]}</p>}
        </div>
      )}
      <div className="flex min-h-0 flex-1">
        <div ref={scroller} className="min-h-0 min-w-0 flex-1 overflow-auto overscroll-contain" onClick={() => metaOpen && setMetaOpen(false)}>
          <Strip song={song} {...view} steps={sel.steps} cardsEdit={canAnnotate && me ? { viewers: view.viewers, ...sel } : undefined} edit={canEdit} plans={plans} lengthEdit={canEdit} />
        </div>
        {/* Лежачи у правці — таби: дошка ладів справа (`StripCellEditor`). */}
        {phone && canEdit && tabsShown && <StripCellEditor song={song} me={me} scroller={scroller} paused={notesUi} clip={sel.clip} />}
        {/* Палітра й меню позначки на виділених кроках — панеллю справа. */}
        <AutoscrollFollow song={song} where="strip" scroller={scroller} />
        {notesUi && me && (
          <div className="flex shrink-0 flex-col overflow-y-auto border-l border-stone-300 bg-[#f8f5eb] p-1.5">
            <StripNotes song={song} me={me} viewers={view.viewers} notes={view.notes} {...sel} edit={phone && canEdit} className={SMALL_ITEMS} />
          </div>
        )}
      </div>
    </div>
  );
}

/** Перемикач режимів — у рядок: панель низька. */
function ModeToggle() {
  const mode = useSongMode();
  const setMode = useSetSongMode();
  return (
    <div role="radiogroup" aria-label="Режим пісні" className="glass flex items-center gap-0.5 rounded-[14px] p-0.5">
      {MODES.map(({ key, label, Icon }) => (
        <button
          key={key}
          type="button"
          role="radio"
          aria-checked={mode === key}
          aria-label={label}
          title={label}
          onClick={() => setMode(key)}
          className={cn("inline-flex size-9 items-center justify-center rounded-[11px]", mode === key ? "bg-primary text-primary-foreground" : "text-muted-foreground")}
        >
          <Icon className="size-5" />
        </button>
      ))}
    </div>
  );
}

/** «Назад» — як у нижньому барі, якого тут не видно. */
function BackButton() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const fallback = barSpot(pathname).back;
  return (
    <button
      type="button"
      aria-label="Назад"
      className={STRIP_BUTTON}
      onClick={() => ((window.history.state?.idx ?? 0) > 0 ? navigate(-1) : fallback && navigate(fallback))}
    >
      <ArrowLeftIcon className="size-5" />
    </button>
  );
}
