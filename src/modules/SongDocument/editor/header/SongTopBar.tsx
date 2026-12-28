/**
 * Шапка пісні — одна для кожного редактора, крім смуги (Герман 2026-12-13,
 * `SONG-151`; кнопка назви — `SongTitle` — та сама й у смузі, `SONG-162`):
 *
 *   [←] [Назва пісні ⌄]          [⋯] [📖|✏️]
 *        4/4 · 72 BPM · Am · капо 2   ← розмір, темп, тональність, капо (якщо діє)
 *
 * Назва відкриває деталі пісні — назву, темп, розмір, тональність, капо, показ
 * (`SongHeader`), як у смузі. Редактор міняють у «⋯» → «Редактор». Кнопки
 * звуку тут не живуть: у кожного редактора вони свої, плитками під шапкою.
 */
import { useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { ArrowLeftIcon } from "@heroicons/react/24/outline";
import { BookOpen, ChevronDown, Pencil } from "lucide-react";
import { cn } from "@/lib/utils";
import { songScreen } from "#layout/BottomBar/path";
import { useSetSongMode, useSongMode, type SongMode } from "#modules/SingleSong/mode";
import { useConnectionIndicator } from "#modules/SingleSong/components/ConnectionStatus/useConnectionIndicator";
import { SongActions } from "#modules/SingleSong/components/SongControls/SongActions";
import { readCapo, readMeta, type Song } from "../../model";
import { useDocVersion } from "../useLinesDoc";
import { SongHeader } from "./SongHeader";

/** Кругла кнопка панелі горизонтальних редакторів (смуга, нотний стан). */
export const STRIP_BUTTON = "inline-flex size-10 shrink-0 items-center justify-center rounded-[14px] glass";

export const MODES: { key: SongMode; label: string; Icon: typeof BookOpen }[] = [
  { key: "read", label: "Читання — програвання акордів", Icon: BookOpen },
  { key: "edit", label: "Редагування пісні", Icon: Pencil },
];

/** Кнопки меню пісні в шапці менші (40 px): місце на екрані — пісні. */
export const SMALL_TILES = "[&_.size-13]:size-10 [&_.size-13]:rounded-[14px] [&_svg]:max-h-6 [&_svg]:max-w-6";
const PAPER = "#f8f5eb";

type Props = {
  song: Song;
  me: string | null;
  canEdit: boolean;
  capoApplies: boolean;
  /** Вузьке вікно: у деталях лише перемикачі слів і акордів (`SONG-97`). */
  simple?: boolean;
  className?: string;
};

/**
 * Кнопка назви пісні — однакова в шапці кожного редактора, і в смузі теж
 * (`SONG-151`, `SONG-162`): назва, а під нею розмір, темп, тональність і капо,
 * якщо воно зараз діє (як «З капою» в деталях). Тап відкриває деталі пісні.
 */
export function SongTitle({ song, me, capoApplies, open, onToggle, className }: { song: Song; me: string | null; capoApplies: boolean; open: boolean; onToggle: () => void; className?: string }) {
  const meta = readMeta(song.doc);
  const capo = me ? readCapo(song.doc, me) : null;
  const facts = [
    meta.timeSignature,
    meta.bpm > 0 && `${meta.bpm} BPM`,
    meta.key.replace("sharp", "#"),
    capo && capo.fret > 0 && !capo.off && capoApplies && `капо ${capo.fret}`,
  ].filter(Boolean);
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={open}
      className={cn("flex h-10 min-w-0 flex-col justify-center rounded-lg px-1.5 text-left hover:bg-black/5", className)}
      title="Про пісню: темп, розмір, тональність, капо, показ"
    >
      <span className="flex max-w-full min-w-0 items-center gap-1">
        <span className="truncate text-base leading-5 font-bold text-[#1e3a8a]">{meta.name || "Без назви"}</span>
        <ChevronDown className={cn("size-4 shrink-0 text-stone-500 transition-transform", open && "rotate-180")} />
      </span>
      <span data-song-facts="" className="max-w-full truncate text-xs leading-4 font-semibold text-stone-500">
        {facts.join(" · ")}
      </span>
    </button>
  );
}

export function SongTopBar({ song, me, canEdit, capoApplies, simple, className }: Props) {
  // Шапка — екрана, а не редактора: на правки назви, темпу, капо й показу вона перемальовується сама.
  useDocVersion(song.doc);
  const [open, setOpen] = useState(false);
  return (
    <header
      data-song-top-bar=""
      className={cn("sticky top-0 z-[45] border-b border-stone-300", className)}
      style={{ background: PAPER, paddingTop: "max(0.25rem, env(safe-area-inset-top))" }}
    >
      {/* Тап будь-де поза деталями їх закриває. */}
      {open && <button type="button" aria-label="Закрити деталі пісні" tabIndex={-1} className="fixed inset-0 cursor-default" onClick={() => setOpen(false)} />}
      <div className={cn("relative flex items-center gap-1.5 px-1.5 pb-1", SMALL_TILES)}>
        <BackButton />
        <SongTitle song={song} me={me} capoApplies={capoApplies} open={open} onToggle={() => setOpen((v) => !v)} className="flex-1" />
        <SongActions />
        <ModeToggle />
      </div>
      {open && (
        <div className="absolute top-full left-1.5 mt-1 max-h-[70dvh] w-[min(28rem,calc(100%-0.75rem))] overflow-auto rounded-xl border border-stone-200 bg-[#f8f5eb] p-2 shadow-lg">
          <SongHeader song={song} me={me} canEdit={canEdit} capoApplies={capoApplies} simple={simple} />
        </div>
      )}
    </header>
  );
}

/**
 * Перемикач режимів — у рядок. Рамка — стан звʼязку (`COLLAB-5`): шапка видна
 * завжди, тож і звʼязок видно завжди.
 */
export function ModeToggle() {
  const mode = useSongMode();
  const setMode = useSetSongMode();
  const connection = useConnectionIndicator();
  return (
    <>
      <div
        role="radiogroup"
        aria-label="Режим пісні"
        className="glass flex shrink-0 items-center gap-0.5 rounded-[14px] p-0.5"
        style={connection.color ? { borderColor: connection.color } : undefined}
      >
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
      <span className="sr-only" role="status">
        {connection.label}
      </span>
    </>
  );
}

/** «Назад» — туди, звідки прийшли; з першого екрана сесії — рівнем вище (`APP-25`). */
export function BackButton() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const fallback = songScreen(pathname)?.back;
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
