/**
 * Екран пісні (зміна `song-views`, ADR-0024, ADR-0025): одна пісня — від
 * одного до чотирьох виглядів, над ними — одна шапка й один стовпчик плиток.
 *
 *   [←] [Назва ⌄]                         [⋯] [📖|✏️]   ← шапка екрана (`SONG-151`)
 *   ┌ Аркуш ⌄ [В]         ✕ ┐┌ Таби · Акім ⌄      ✕ ┐   ← шапка вигляду, коли їх кілька (`SONG-164`)
 *   │ Am      F             ││ e ┤──10──8──────── │  │
 *   │ Ти святий, Господь    ││ …                    │   ← кожен гортає свою коробку;
 *   └───────────────────────┘└──────────────────────┘     місце в пісні — одне (`SONG-168`)
 *
 * Смуга сама на екрані має свою панель (`SONG-98`) — тоді шапки екрана й
 * стовпчика плиток немає. Над табами й кахоном, коли вигляд один, — вигляд
 * пісні (`CompanionPane`, `SONG-173`).
 */
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ChevronDown, ChevronUp, FileText, Rows3, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { useCanEditContent, useCapoApplies } from "#modules/SingleSong/mode";
import { useConnectionStatus } from "#modules/SingleSong/redux/selectors";
import { useCurrentUsername } from "#modules/SingleSong/components/SlateLyricsPlayground/elements/hooks";
import { SongControls } from "#modules/SingleSong/components/SongControls/SongControls";
import { usePaneTilesSlot } from "#modules/SingleSong/components/SongControls/menuSlot";
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import type { Song } from "../model";
import { AutoscrollScreen } from "../autoscroll/Autoscroll";
import { START_BAR_CSS, type Where } from "../autoscroll/axes";
import { SheetEditor } from "../editor/SongEditor";
import { StripSong } from "../editor/strip/StripSong";
import { StaffSong } from "../editor/staff/StaffSong";
import { SongTopBar } from "../editor/header/SongTopBar";
import { EditorPicker, useEditorName } from "../editor/header/EditorPicker";
import { AudienceItems, useAudience } from "../editor/notes/NotesAudienceSelect";
import { useNameOf } from "#modules/SingleSong/components/SlateLyricsPlayground/comments/useBandMembers";
import { useLinesDoc } from "../editor/useLinesDoc";
import { useSongSession } from "../editor/useSongSession";
import { formatOf, NARROW, type SongFormat } from "../editor/useSongFormat";
import { openSongLayout, removePane, setCompanion, useCompanion, usePanes, type Pane } from "./layout";
import { useLimits } from "./limits";
import { PaneContext, usePane, type PaneCtx, type PaneSize } from "./pane";
import { registerPane } from "./place";

const PAPER = "#f8f5eb";
/** Висота шапки вигляду з рискою: стовпчик плиток екрана стає під неї. */
const PANE_HEAD_PX = 37;
/** Вигляд над табами розміру «рядок» (`SONG-173`): рядок пісні (акорди й слова) і рядок картки над ним. */
const ROW_PX: Record<"vertical" | "horizontal", number> = { vertical: 100, horizontal: 132 };

const DESKTOP = "(hover: hover) and (pointer: fine)";
const media = (q: string) => (typeof window === "undefined" ? null : window.matchMedia(q));
function useMedia(q: string): boolean {
  return useSyncExternalStore(
    (fn) => {
      const m = media(q);
      m?.addEventListener("change", fn);
      return () => m?.removeEventListener("change", fn);
    },
    () => !!media(q)?.matches,
  );
}

export function SongScreen({ songId }: { songId: string | number }) {
  const { song, synced } = useLinesDoc(songId);
  // Розкладку пристрій пам'ятає (`SONG-124`, `SONG-167`): одразу, ще до першого показу — інакше мигнув би вигляд за екраном.
  useState(() => openSongLayout(songId, true));
  useEffect(() => openSongLayout(songId), [songId]);
  const status = useConnectionStatus();
  if (status === "error") {
    return (
      <div className="text-red-600 text-sm p-4 border border-red-200 rounded bg-red-50">
        Немає доступу до цієї пісні. Зверніться до власника бенду.
      </div>
    );
  }
  if (!synced) return <div className="text-gray-400 text-sm p-4">Підключення до сервера…</div>;
  return <Screen song={song} />;
}

function Screen({ song }: { song: Song }) {
  // Сесія пісні — одна на екран, хоч би скільки виглядів: undo, дрон, лікування слотів, «⋯».
  useSongSession(song);
  const me = useCurrentUsername() ?? null;
  const canEdit = useCanEditContent();
  const capoApplies = useCapoApplies();
  const panes = usePanes();
  const { max, column } = useLimits();
  const shown = panes.slice(0, max);
  const narrowWindow = useMedia(NARROW);
  useMedia(DESKTOP); // формат смуги — за мишею: перерахувати, коли зміниться
  const alone = shown.length === 1;
  const aloneFormat = alone ? formatOf(shown[0].kind, narrowWindow) : null;
  const stripAlone = aloneFormat === "landscape" || aloneFormat === "desktop";

  // Сторінка під екраном не гортається: гортаються вигляди.
  useEffect(() => {
    const html = document.documentElement;
    const was = html.style.overflow;
    html.style.overflow = "hidden";
    return () => void (html.style.overflow = was);
  }, []);

  return (
    <div className="fixed inset-0 z-50 flex flex-col" style={{ background: PAPER, paddingLeft: "env(safe-area-inset-left)", paddingRight: "env(safe-area-inset-right)" }}>
      {/* Картка примітки над табами в правці — один рядок (`SONG-173`). */}
      <style>{`[data-companion="row"] [data-note-cards] textarea { max-height: 1.6em; overflow: hidden; }`}</style>
      {/* Підсвітка такту старту автоскролу — правило стале, такт отримує атрибут (`markStartBar`). */}
      <style>{START_BAR_CSS}</style>
      {!stripAlone && <SongTopBar song={song} me={me} canEdit={canEdit} capoApplies={capoApplies} simple={aloneFormat === "phone"} className="shrink-0" />}
      <div className={cn("flex min-h-0 flex-1", column ? "flex-col" : "flex-row")}>
        {shown.map((p, i) => (
          <PaneView key={p.id} pane={p} index={i} count={shown.length} column={column} song={song} />
        ))}
      </div>
      <SongControls tiles={!stripAlone} below={alone ? 0 : PANE_HEAD_PX} viewingAs={alone} />
      <AutoscrollScreen song={song} />
    </div>
  );
}

/** Вузький, як телефон стоячи (`SONG-97`): за коробкою вигляду, а не вікном. */
function useNarrow(root: React.RefObject<HTMLElement | null>, initial: boolean): boolean {
  const [narrow, setNarrow] = useState(initial);
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const measure = () => setNarrow(el.clientWidth < 640 && el.clientHeight > el.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [root]);
  return narrow;
}

const whereOf = (format: SongFormat): Where => (format === "lane" ? "staff" : format === "landscape" || format === "desktop" ? "strip" : "rows");

/** Коробка вигляду: її реєструє місце в пісні, щойно редактор її поставив. */
function usePaneBox(id: string, where: Where, song: Song, row = false) {
  const scroller = useRef<HTMLElement | null>(null);
  const [box, setBox] = useState<HTMLElement | null>(null);
  const setScroller = useCallback((el: HTMLElement | null) => {
    scroller.current = el;
    setBox(el);
  }, []);
  useEffect(() => (box ? registerPane(id, where, box, song, { row }) : undefined), [box, id, where, song, row]);
  return { scroller, setScroller };
}

function PaneView({ pane, index, count, column, song }: { pane: Pane; index: number; count: number; column: boolean; song: Song }) {
  const root = useRef<HTMLElement>(null);
  const narrow = useNarrow(root, !!media(NARROW)?.matches);
  useMedia(DESKTOP);
  const format = formatOf(pane.kind, narrow);
  const { scroller, setScroller } = usePaneBox(pane.id, whereOf(format), song);
  const ctx = useMemo<PaneCtx>(() => ({ pane, count, size: "full", narrow, companion: false, scroller, setScroller }), [pane, count, narrow, scroller, setScroller]);
  return (
    <PaneContext.Provider value={ctx}>
      <section
        ref={root}
        data-pane={pane.id}
        className={cn("relative flex min-h-0 min-w-0 flex-1 basis-0 flex-col border-stone-400", index > 0 && (column ? "border-t-2" : "border-l-2"))}
      >
        {count > 1 && <PaneHeader pane={pane} />}
        <PaneEditor format={format} song={song} narrow={narrow} />
      </section>
    </PaneContext.Provider>
  );
}

function PaneEditor({ format, song, narrow }: { format: SongFormat; song: Song; narrow: boolean }) {
  if (format === "lane") return <StaffSong song={song} />;
  if (format === "landscape" || format === "desktop") return <StripSong song={song} format={format} />;
  return <SheetEditor song={song} simple={format === "phone" || (format === "tablet" && narrow)} />;
}

/**
 * Шапка вигляду (`SONG-164`): редактор ⌄ (той самий список, що й у «⋯»), чиїми
 * очима — для цього вигляду (`SONG-169`), ✕ — прибрати.
 */
function PaneHeader({ pane }: { pane: Pane }) {
  const [picker, setPicker] = useState(false);
  const editor = useEditorName();
  const audience = useAudience();
  const nameOf = useNameOf();
  const others = audience && !audience.viewingSelf;
  const label = audience ? audience.viewers.map(nameOf).join(", ") : "";
  return (
    <div className="flex h-9 shrink-0 items-center gap-1 border-b border-stone-300 px-1" style={{ background: PAPER }} data-pane-head="">
      <button
        type="button"
        onClick={() => setPicker(true)}
        className="flex h-8 min-w-0 items-center gap-1.5 rounded-lg px-1.5 text-sm font-bold text-[#1e3a8a] hover:bg-black/5"
        title="Редактор цього вигляду"
      >
        <editor.Icon className="size-4 shrink-0" />
        <span className="truncate">{editor.name}</span>
        <ChevronDown className="size-4 shrink-0 text-stone-500" />
      </button>
      {audience && (
        <DropdownMenu>
          <DropdownMenuTrigger
            aria-label={others ? `Очима: ${label}` : "Чиїми очима дивиться цей вигляд"}
            title={others ? `Очима: ${label}` : "Чиїми очима дивиться цей вигляд"}
            className={cn(
              "flex h-7 min-w-7 shrink-0 items-center justify-center rounded-lg border px-1.5 text-xs font-semibold uppercase",
              others ? "border-amber-400 bg-amber-100 text-amber-900" : "border-stone-300 text-stone-500",
            )}
          >
            {others ? (audience.viewers.length === 1 ? nameOf(audience.viewers[0]).trim().charAt(0) : audience.viewers.length) : "Я"}
          </DropdownMenuTrigger>
          <DropdownMenuContent side="bottom" align="start" className="min-w-48">
            <AudienceItems audience={audience} />
          </DropdownMenuContent>
        </DropdownMenu>
      )}
      <span className="flex-1" />
      <button type="button" onClick={() => removePane(pane.id)} aria-label="Прибрати вигляд" title="Прибрати вигляд" className="flex size-8 items-center justify-center rounded-lg text-stone-500 hover:bg-black/5">
        <X className="size-4" />
      </button>
      <EditorPicker open={picker} onOpenChange={setPicker} />
    </div>
  );
}

/**
 * Над табами й кахоном — сама пісня (`SONG-173`): Аркуш чи Смуга, справжній
 * редактор, що лише показує. У читанні — пів вигляду, гортається разом з
 * тактами; у правці — рядок місця й картка над ним, тап розгортає на пів.
 */
export function CompanionPane({ song, size }: { song: Song; size: Exclude<PaneSize, "full"> }) {
  const parent = usePane();
  const kind = useCompanion();
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [size]);
  const actual: PaneSize = size === "row" && open ? "half" : size;
  const id = `${parent?.pane.id ?? "solo"}:companion`;
  const desktop = useMedia(DESKTOP);
  const narrow = parent?.narrow ?? true;
  const where: Where = kind === "horizontal" ? "strip" : "rows";
  const { scroller, setScroller } = usePaneBox(id, where, song, actual === "row");
  const pane = useMemo<Pane>(() => ({ id, kind, lane: null, viewers: parent?.pane.viewers ?? null }), [id, kind, parent?.pane.viewers]);
  const ctx = useMemo<PaneCtx>(() => ({ pane, count: 1, size: actual, narrow, companion: true, scroller, setScroller }), [pane, actual, narrow, scroller, setScroller]);
  return (
    <PaneContext.Provider value={ctx}>
      <div
        data-companion={actual}
        className="relative z-[5] flex min-h-0 flex-col border-b-2 border-stone-400"
        style={{ flex: actual === "half" ? "0 0 45%" : `0 0 ${ROW_PX[kind]}px` }}
      >
        {kind === "horizontal" ? <StripSong song={song} format={desktop ? "desktop" : "landscape"} /> : <SheetEditor song={song} simple={narrow} />}
        {/* Рядок лише показує: тап — розгорнути на пів, щоб дочитати картку. */}
        {actual === "row" && <button type="button" aria-label="Розгорнути пісню над тактами" className="absolute inset-0 z-[4] cursor-pointer" onClick={() => setOpen(true)} />}
        {/* На самій межі з тактами, посередині: справа — стовпчик плиток екрана, у рядку — акорди. */}
        <div className="glass absolute bottom-0 left-1/2 z-[6] flex -translate-x-1/2 translate-y-1/2 items-center gap-0.5 rounded-[12px] p-0.5">
          {size === "row" && open && (
            <button type="button" aria-label="Згорнути до рядка" title="Згорнути до рядка" onClick={() => setOpen(false)} className="flex size-7 items-center justify-center rounded-[9px] text-stone-600 hover:bg-black/5">
              <ChevronUp className="size-4" />
            </button>
          )}
          <CompanionToggle current={kind} />
        </div>
      </div>
    </PaneContext.Provider>
  );
}

function CompanionToggle({ current }: { current: "vertical" | "horizontal" }) {
  const items = [
    { kind: "vertical", label: "Аркуш", Icon: FileText },
    { kind: "horizontal", label: "Смуга", Icon: Rows3 },
  ] as const;
  return (
    <>
      {items.map(({ kind, label, Icon }) => (
        <button
          key={kind}
          type="button"
          aria-pressed={current === kind}
          aria-label={label}
          title={label}
          onClick={() => setCompanion(kind)}
          className={cn("flex size-7 items-center justify-center rounded-[9px]", current === kind ? "bg-[#1e3a8a] text-white" : "text-stone-600 hover:bg-black/5")}
        >
          <Icon className="size-4" />
        </button>
      ))}
    </>
  );
}

/** Кнопки вигляду в стовпчику плиток екрана (`SONG-171`): ↻ ▶ доріжки. */
export function PaneTiles({ children }: { children: ReactNode }) {
  const slot = usePaneTilesSlot();
  return slot ? createPortal(children, slot) : null;
}
