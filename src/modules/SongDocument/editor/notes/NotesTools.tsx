/**
 * Палітра й меню позначки (`NOTE-6`–`NOTE-9`, `NOTE-36`–`NOTE-44`) — одразу
 * під меню пісні, порталом у його слот. Лише в читанні: у правці примітки —
 * сірі якорі (`NOTE-15`), і ні палітри, ні меню там немає:
 *
 *  - виділив текст — палітра: тап по кольору (чи закресленню) ставить
 *    позначку й одразу обирає її (`NOTE-7`). Виділення крізь рядки тексту
 *    пісні — одна позначка від першого виділеного символу до останнього
 *    (ADR-0022; підсвічені слова кожного рядка, акорди й структурні —
 *    транзитом). Клітинкова доріжка — псевдо-текст: виділені в ній кроки
 *    (`bridge/cells.ts`) — лише в одній доріжці одного рядка;
 *  - тап по позначеному тексту обирає позначки під пальцем — їхнє меню:
 *    колір, область, хто бачить, додати чи прибрати текст, видалити.
 *
 * Діапазон живе тут, а не в `view.selection`: у читанні редактор read-only, і
 * slate-react на кожен `selectionchange` знімає своє виділення. Тож джерело —
 * виділення браузера (і тап), як у старому редакторі.
 */
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Range, type BaseRange } from "slate";
import { ReactEditor } from "slate-react";
import { Highlighter, MessageSquareOff, MessageSquarePlus, Strikethrough, TextSelect, Trash2, Users } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { MENU_GROUP, MENU_GROUP_ITEM, MENU_TILE } from "#modules/SingleSong/components/SongControls/tile";
import { useSongMenuSlot } from "#modules/SingleSong/components/SongControls/menuSlot";
import {
  cardBorder,
  COMMENT_PALETTE,
  highlightBg,
  isStrike,
  selectedBg,
  STRIKE_COLOR,
} from "#modules/SingleSong/components/SlateLyricsPlayground/comments/colors";
import { setPendingFocus } from "#modules/SingleSong/components/SlateLyricsPlayground/comments/pendingFocus";
import { useBandMembers, useNameOf } from "#modules/SingleSong/components/SlateLyricsPlayground/comments/useBandMembers";
import { addNote, addNoteText, isTimeRange, laneOfText, moveNoteText, moveNoteTo, textOfLane, othersSeeing, removeNote, undoable, updateNote, type NoteView, type Pos, type Song } from "../../model";
import type { LaneView } from "../../bridge/laneView";

/** Позначає інтерфейс приміток: тап по ньому не скидає ні виділення, ні обрану позначку. */
export const NOTES_UI = "data-notes-ui";
export const KEEP = `[${NOTES_UI}], [role="menu"]`;

export const newId = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`);
const keep = (e: React.MouseEvent) => e.preventDefault(); // тап по кнопці не знімає виділення

const elementOf = (node: Node | null) => (node?.nodeType === Node.ELEMENT_NODE ? (node as Element) : node?.parentElement);

/**
 * Вузол — текст пісні, а не острівець усередині редактора (картка примітки,
 * смужка динаміки). У читанні сам корінь `contenteditable="false"`, тож
 * острівець — найближчий такий предок, що не корінь. Кроки клітинкової
 * доріжки — теж текст пісні (псевдо-текст), хоч і острівець для Slate. І
 * транспонована капо назва акорду (`Leaf`) — точка в ній означає її акорд
 * (`capoChord`).
 */
function isSongText(root: HTMLElement, node: Node | null) {
  if (!node || !root.contains(node)) return false;
  const island = elementOf(node)?.closest('[contenteditable="false"]');
  return !island || island === root || island.hasAttribute("data-capo-name");
}

/** Точка в транспонованій капо назві — межі її акорду в рядку тексту (`KEY-20`); інакше `null`. */
function capoChord(node: Node | null): [number, number] | null {
  const name = elementOf(node)?.closest("[data-capo-name]");
  return name ? [Number(name.getAttribute("data-capo-from")), Number(name.getAttribute("data-capo-to"))] : null;
}

/** Виділення браузера в пісні й позначки, обрані тапом. */
function useNotesSelection(lanes: LaneView) {
  const { view } = lanes;
  const [range, setRange] = useState<BaseRange | null>(null);
  const [picked, setPicked] = useState<string[]>([]);

  useEffect(() => {
    const root = ReactEditor.toDOMNode(view, view);
    const onSelectionChange = () => {
      const sel = window.getSelection();
      if (!sel || !sel.rangeCount || sel.isCollapsed) return; // згорнуте — вирішує тап
      if (!isSongText(root, sel.anchorNode) || !isSongText(root, sel.focusNode)) return;
      let next = ReactEditor.toSlateRange(view, sel, { exactMatch: false, suppressThrow: true });
      if (!next) return;
      // Край виділення в транспонованій назві (капо) — увесь її акорд: Slate ставить таку точку на початок акорду.
      const [a, f] = [capoChord(sel.anchorNode), capoChord(sel.focusNode)];
      if (a || f) {
        const back = Range.isBackward(next);
        next = {
          anchor: a ? { ...next.anchor, offset: a[back ? 1 : 0] } : next.anchor,
          focus: f ? { ...next.focus, offset: f[back ? 0 : 1] } : next.focus,
        };
      }
      if (Range.isCollapsed(next)) return;
      setRange((prev) => (prev && Range.equals(prev, next) ? prev : next));
      setPicked([]);
    };
    const onClick = (e: MouseEvent) => {
      if (!isSongText(root, e.target as Node)) return;
      const sel = window.getSelection();
      if (sel && !sel.isCollapsed) return; // протягування — уже підхопив selectionchange
      setRange(null);
      const ids = (e.target as Element).closest?.("[data-notes]")?.getAttribute("data-notes");
      setPicked(ids ? ids.split(" ") : []);
    };
    const onClickOutside = (e: MouseEvent) => {
      // Шлях, а не `closest`: кнопка палітри, що зникла від свого ж тапу, вже відірвана від сторінки.
      const path = e.composedPath();
      if (path.includes(root)) return;
      if (path.some((n) => n instanceof Element && n.matches(KEEP))) return;
      const sel = window.getSelection();
      if (sel && !sel.isCollapsed) return; // протягування мишею закінчилось поза піснею
      setRange(null);
      setPicked([]);
    };
    document.addEventListener("selectionchange", onSelectionChange);
    document.addEventListener("click", onClickOutside);
    root.addEventListener("click", onClick);
    return () => {
      document.removeEventListener("selectionchange", onSelectionChange);
      document.removeEventListener("click", onClickOutside);
      root.removeEventListener("click", onClick);
    };
  }, [view, lanes]);

  /** Шматки виділення в моделі: доріжка рядка — один шматок. */
  const pieces = (): { anchor: Pos; focus: Pos }[] => {
    try {
      return range ? lanes.modelPieces(range) : [];
    } catch {
      return []; // діапазон застарів — документ змінився під ногами
    }
  };
  /** Обрати позначку програмно: нативне виділення знімаємо, щоб не висіло поверх. */
  const pick = (ids: string[]) => {
    window.getSelection()?.removeAllRanges();
    setRange(null);
    setPicked(ids);
  };
  return { range, picked, pieces, pick };
}

/** Шматок виділення (рядок тексту) — у рядку пісні й доріжці, як адресуються примітки. */
const span = (song: Song, p: { anchor: Pos; focus: Pos }) => {
  const [from, to] = [p.anchor.offset, p.focus.offset].sort((a, b) => a - b);
  return { ...laneOfText(song, p.anchor.line), from, to };
};

/**
 * Виділення крізь рядки тексту пісні — межі однієї позначки: перший виділений
 * символ першого шматка й останній — останнього (ADR-0022). `null` — шматок
 * не з тексту пісні (клітинкова доріжка, вигуки): такого крізь рядки не позначити.
 */
function across(pieces: { anchor: Pos; focus: Pos }[]): { a: Pos; f: Pos } | null {
  if (pieces.length < 2 || pieces.some((p) => p.anchor.line < 0 || p.anchor.line !== p.focus.line)) return null;
  const first = pieces[0];
  const last = pieces[pieces.length - 1];
  return {
    a: { line: first.anchor.line, offset: Math.min(first.anchor.offset, first.focus.offset) },
    f: { line: last.anchor.line, offset: Math.max(last.anchor.offset, last.focus.offset) },
  };
}

/** Обрані позначки — густіше й підкреслені своїм кольором (`NOTE-36`); `!important` — фон стоїть інлайном. */
export const pickedCss = (views: NoteView[]) =>
  views
    .map(({ note }) => {
      // Крок клітинкової доріжки підсвічує не сам себе (його фон — риска й смуга долі), а шар позначки.
      const id = CSS.escape(note.id);
      const sel = `[data-notes~="${id}"]:not([data-step]), [data-note-fill~="${id}"]`;
      return `${sel} { background: ${selectedBg(note.color)} !important; box-shadow: inset 0 -2px 0 ${cardBorder(note.color)}; }`;
    })
    .join("\n");

type Props = {
  song: Song;
  lanes: LaneView;
  me: string;
  viewers: string[];
  notes: NoteView[];
  addDraft: (id: string) => void;
  dropDraft: (id: string) => void;
};

export function NotesTools({ song, lanes, me, viewers, notes, addDraft, dropDraft }: Props) {
  const slot = useSongMenuSlot();
  const { range, picked, pieces, pick } = useNotesSelection(lanes);
  // Позначка, чию область зараз змінюють (`NOTE-43`): виділення тоді — нова область.
  const [resizing, setResizing] = useState<string | null>(null);

  const one = !resizing && range ? pieces() : [];
  const many = across(one);
  const palette = !resizing && (one.length === 1 || !!many);
  const pickedViews = resizing ? [] : notes.filter((n) => picked.includes(n.note.id) && n.status === "visible");
  const visible = !!resizing || palette || pickedViews.length > 0;

  const apply = (color: string) => {
    if (!palette) return;
    const id = newId();
    // Адресати — ті, чиїми очима дивлюсь, одним записом (`NOTE-21`); автор — я.
    const fields = { id, author: me, visibleFor: [...viewers], color, body: "", t: Date.now() };
    if (many) undoable(song, () => addNoteText(song, many.a, many.f, fields));
    else {
      const { line, lane, from, to } = span(song, one[0]);
      if (line < 0) return;
      undoable(song, () => addNote(song, line, lane, from, to, fields));
    }
    pick([id]);
  };

  const startResize = (n: NoteView) => {
    // Позначка на кроках правиться в смузі.
    if (isTimeRange(n.note)) return;
    const sel = window.getSelection();
    const tl = n.at ? textOfLane(song, n.at.line, n.lane) : -1;
    // Межі самої позначки (крізь рядки — від першого символу до останнього), а не шматки показу:
    // показ обрізає й сусідній рядок тексту (`NOTE-51`), а виділяти треба те, що позначено.
    const first = n.ends ? { tl: n.ends.a.line, from: n.ends.a.offset } : (n.pieces[0] ?? (n.at && { tl, from: n.at.from }));
    const last = n.ends ? { tl: n.ends.f.line, to: n.ends.f.offset } : (n.pieces[n.pieces.length - 1] ?? (n.at && { tl, to: n.at.to }));
    const anchor = first && first.tl >= 0 && lanes.toView({ line: first.tl, offset: first.from });
    const focus = last && last.tl >= 0 && lanes.toView({ line: last.tl, offset: last.to });
    if (!sel || !anchor || !focus) return;
    try {
      const dom = ReactEditor.toDOMRange(lanes.view, { anchor, focus });
      sel.removeAllRanges();
      sel.addRange(dom);
    } catch {
      return;
    }
    setResizing(n.note.id);
  };
  // Той самий тап застосовує; виділення зняли чи воно через кілька рядків — область та сама.
  const finishResize = () => {
    const n = notes.find((v) => v.note.id === resizing);
    const now = range ? pieces() : [];
    const wide = across(now);
    if (n && wide) undoable(song, () => moveNoteText(song, n.holder, n.lane, n.note.id, wide.a, wide.f));
    else if (n && now.length === 1) {
      const { line, lane, from, to } = span(song, now[0]);
      undoable(song, () => moveNoteTo(song, n.holder, n.lane, n.note.id, line, lane, from, to));
    }
    pick(resizing ? [resizing] : []);
    setResizing(null);
  };

  if (!slot) return null;
  return createPortal(
    <div
      {...{ [NOTES_UI]: "" }}
      className="flex flex-col items-end gap-2 transition-opacity duration-200"
      style={{ opacity: visible ? 1 : 0, pointerEvents: visible ? "auto" : "none" }}
      onMouseDown={keep}
    >
      {pickedViews.length > 0 && <style>{pickedCss(pickedViews)}</style>}

      {resizing && (
        <Button variant="ghost" size="icon" className={cn(MENU_TILE, "bg-accent")} onClick={finishResize} aria-label="Застосувати область" title="Застосувати область">
          <TextSelect className="size-6" />
        </Button>
      )}

      {palette && (
        <div className={cn(MENU_GROUP, "flex-col")}>
          {COMMENT_PALETTE.map((c) => (
            <Swatch key={c.name} color={c.hex} title={`Виділити: ${c.name}`} onClick={() => apply(c.hex)}>
              <Highlighter className="size-6" />
            </Swatch>
          ))}
          {/* Іконка інша: кольорові розрізняються кольором, а закреслення його не має. */}
          <Swatch color={STRIKE_COLOR} title="Закреслити" onClick={() => apply(STRIKE_COLOR)}>
            <Strikethrough className="size-6" />
          </Swatch>
        </div>
      )}

      {pickedViews.map((n) => {
        const noted = !!n.note.body;
        // Скільки адресатів переживе видалення — кнопка каже чесно (`NOTE-25`).
        const rest = othersSeeing(n.note, viewers);
        const deleteTitle = rest > 0 ? `Видалити у вибраних (лишиться ще в ${rest})` : "Видалити повністю";
        const noteTitle = noted ? "Прибрати нотатку, лишити виділення" : "Додати нотатку";
        const change = (patch: Parameters<typeof updateNote>[3]) => undoable(song, () => updateNote(n.holder, n.lane, n.note.id, patch));
        return (
          <div key={n.note.id} className={cn(MENU_GROUP, "flex-col")}>
            <ColorMenu color={n.note.color} onPick={(color) => change({ color })} />
            <Button variant="ghost" size="icon" className={MENU_GROUP_ITEM} onClick={() => startResize(n)} aria-label="Змінити область" title="Змінити область">
              <TextSelect className="size-6" />
            </Button>
            <AudienceMenu me={me} visibleFor={n.note.visibleFor} onChange={(visibleFor) => change({ visibleFor })} />
            <Button
              variant="ghost"
              size="icon"
              className={MENU_GROUP_ITEM}
              aria-label={noteTitle}
              title={noteTitle}
              onClick={() => {
                if (noted) {
                  // Текст — на весь запис, не лише на відмічених (`NOTE-33`).
                  change({ body: "" });
                  dropDraft(n.note.id);
                } else {
                  setPendingFocus(n.note.id); // тут же, у тапі: iOS відкриє клавіатуру
                  addDraft(n.note.id);
                }
              }}
            >
              {noted ? <MessageSquareOff className="size-6" /> : <MessageSquarePlus className="size-6" />}
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className={MENU_GROUP_ITEM}
              aria-label={deleteTitle}
              title={deleteTitle}
              onClick={() => {
                undoable(song, () => removeNote(n.holder, n.lane, n.note, viewers));
                pick([]);
              }}
            >
              <Trash2 className="size-6" />
            </Button>
          </div>
        );
      })}
    </div>,
    slot,
  );
}

/** Кнопка палітри — квадрат на спільній плашці, фон — відтінок підсвітки. */
export function Swatch({ color, title, onClick, children }: { color: string; title: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onMouseDown={keep}
      onClick={onClick}
      title={title}
      aria-label={title}
      style={{ backgroundColor: highlightBg(color) }}
      className={cn(MENU_GROUP_ITEM, "inline-flex items-center justify-center transition-transform cursor-pointer active:scale-95 text-foreground")}
    >
      {children}
    </button>
  );
}

/** Кружок кольору; у закреслення кольору нема — його іконка. */
const ColorDot = ({ color }: { color: string }) =>
  isStrike(color) ? (
    <Strikethrough className="size-6" />
  ) : (
    <span className="size-6 rounded-full border border-black/10" style={{ backgroundColor: cardBorder(color) }} />
  );

const menuIconButton = cn(buttonVariants({ variant: "ghost", size: "icon" }), MENU_GROUP_ITEM);

/** Колір позначки (`NOTE-42`): та сама палітра, що й при створенні. */
export function ColorMenu({ color, onPick }: { color: string; onPick: (color: string) => void }) {
  const options = [...COMMENT_PALETTE.map((c) => ({ key: c.name, color: c.hex })), { key: "strike", color: STRIKE_COLOR }];
  return (
    <DropdownMenu>
      <DropdownMenuTrigger title="Колір" aria-label="Колір" className={menuIconButton}>
        <ColorDot color={color} />
      </DropdownMenuTrigger>
      <DropdownMenuContent side="left" align="start" className="min-w-0 p-1">
        {options.map((o) => (
          <DropdownMenuItem
            key={o.key}
            title={o.key === "strike" ? "Закреслення" : o.key}
            onSelect={() => onPick(o.color)}
            className={cn("justify-center rounded-lg p-2", o.color === color && "bg-accent")}
          >
            <ColorDot color={o.color} />
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/**
 * Хто бачить позначку (`NOTE-37`–`NOTE-41`): учасники з галочками, правка
 * одразу в документ. Останню галочку не зняти; зняв себе — позначка зникла з
 * мого екрана. Соло-гурту кнопки нема. Хто вийшов з гурту, але досі в
 * адресатах, — теж у списку.
 */
export function AudienceMenu({ me, visibleFor, onChange }: { me: string; visibleFor: string[]; onChange: (v: string[]) => void }) {
  const members = useBandMembers();
  const nameOf = useNameOf();
  const names = members.map((m) => m.username).filter((u): u is string => !!u && u !== me);
  const former = visibleFor.filter((u) => u !== me && !names.includes(u));
  const ordered = [me, ...names, ...former];
  if (ordered.length < 2) return null;
  const toggle = (nick: string) => {
    const next = new Set(visibleFor);
    if (!next.delete(nick)) next.add(nick);
    onChange(ordered.filter((u) => next.has(u)));
  };
  return (
    <DropdownMenu>
      <DropdownMenuTrigger title="Хто бачить" aria-label="Хто бачить" className={menuIconButton}>
        <Users className="size-6" />
      </DropdownMenuTrigger>
      <DropdownMenuContent side="left" align="end" className="min-w-48">
        <DropdownMenuLabel>Хто бачить</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {ordered.map((nick) => {
          const checked = visibleFor.includes(nick);
          return (
            <DropdownMenuCheckboxItem
              key={nick}
              checked={checked}
              disabled={checked && visibleFor.length === 1}
              onSelect={(e) => e.preventDefault()}
              onCheckedChange={() => toggle(nick)}
            >
              {nick === me ? "Я" : nameOf(nick)}
            </DropdownMenuCheckboxItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
