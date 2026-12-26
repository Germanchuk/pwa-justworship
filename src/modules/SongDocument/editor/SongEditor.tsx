/**
 * Редактор пісні: модель пісні (ADR-0007) у кімнаті `lines:<id>` і видиме
 * дерево Slate поверх неї — рядки тексту, які людина вибрала бачити (ADR-0013).
 *
 * Режим — зі шляху (`SingleSong/mode.tsx`): читання — без contentEditable,
 * капо, вибір доріжок і примітки (виділення → палітра, картки); правка —
 * вміст і шапка, видно все, що править людина: обидві доріжки тексту
 * (`MODE-30`) і замість приміток — сірі якорі (`NOTE-15`). Динаміка (поки
 * відкрита її панель) — в обох режимах.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createEditor, Editor, NodeEntry, Range, Text, Transforms } from "slate";
import { Editable, Slate, withReact } from "slate-react";
import { useCanAnnotate, useCanEditContent, useCapoApplies, useFiltersApply } from "#modules/SingleSong/mode";
import { useCurrentUsername } from "#modules/SingleSong/components/SlateLyricsPlayground/elements/hooks";
import {
  barsOfTexts,
  cutsOf,
  hiddenCuts,
  isTimeRange,
  padsOf,
  readCapo,
  readHiddenLanes,
  readMeta,
  resolveNotes,
  resolvePlans,
  rowOfText,
  Song,
  songBars,
  textKind,
  textLines,
  undoable,
  updateNote,
} from "../model";
import { textOfLane } from "../model/notes/marks";
import { chordEdits, keyForCapo } from "#modules/SingleSong/components/SlateLyricsPlayground/transposition/transposeChords";
import type { SongKeyValue } from "#modules/SingleSong/components/SlateLyricsPlayground/transposition/model";
import { mergeSpans } from "./chordInk";
import { createLaneView, type LaneDisplay } from "../bridge/laneView";
import { Ctx, type EditorCtx } from "./context";
import { DynamicsPalette } from "./dynamics/DynamicsPalette";
import { useDynamicsPanel } from "./dynamics/panel";
import { useStroke, type Brush } from "./dynamics/useStroke";
import { Leaf, NOTE_KEY } from "./elements/Leaf";
import { renderElement } from "./elements/renderElement";
import { LostNotes } from "./notes/LostNotes";
import { NotesTools } from "./notes/NotesTools";
import { Transport } from "./playback/Transport";
import { AutoscrollPane } from "../autoscroll/Autoscroll";
import { usePane, usePaneScroller, usePaneViewers } from "../views/pane";
import { useDocVersion } from "./useLinesDoc";
// Вигляд записничка — спільний зі статичним показом (зібрання), що ще на
// старому редакторі. Газетних колонок, як там, тут немає: одна колонка на всю
// ширину, щоб влазили додані доріжки (рішення Германа 2026-10-28, поки що).
// На ПК замість редактора — смуга (з 2026-10-31).
import "#modules/SingleSong/components/SlateLyricsPlayground/SlateLyricsPlayground.css";

/** Екран пісні — вигляди однієї пісні (зміна `song-views`): `views/SongScreen`. */
export { SongScreen as SongEditor } from "../views/SongScreen";

/**
 * Вертикальний редактор — «Аркуш» — лише текст: слова, акорди, структурні
 * примітки (ADR-0013); додані доріжки — у смузі. `simple` — телефон стоячи: ще
 * й без програвання (`SONG-97`).
 */
export function SheetEditor({ song, simple }: { song: Song; simple: boolean }) {
  const me = useCurrentUsername() ?? null;
  const pane = usePane();
  const paneScroller = usePaneScroller();
  const scroller = useRef<HTMLDivElement>(null);
  // Над табами Аркуш лише показує (`SONG-173`): як у читанні, а в розмірі «рядок» — і без нових приміток.
  const canEdit = useCanEditContent() && !pane?.companion;
  // Примітки — лише в читанні: у правці вони сірі якорі без карток (`NOTE-15`).
  const canAnnotate = useCanAnnotate() && !canEdit && pane?.size !== "row";
  const capoApplies = useCapoApplies();
  const filtersApply = useFiltersApply();
  useDocVersion(song.doc); // шапка, примітки, особисте — перечитуються на кожну зміну

  // Сховати слова чи акорди можна лише в читанні: правка бачить усе, що править (`MODE-30`).
  const hidden = me && filtersApply ? readHiddenLanes(song.doc, me) : [];
  const display: LaneDisplay = { words: !hidden.includes("words"), chords: !hidden.includes("chords"), cuts: canEdit };
  const lanes = useMemo(
    () => createLaneView(song, display, { base: () => withReact(createEditor()) }),
    // Видиме дерево створюється раз на документ; вибір доріжок міняє `setDisplay`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [song],
  );
  useEffect(() => () => lanes.destroy(), [lanes]);
  if (import.meta.env.DEV) (window as unknown as { __lanes?: unknown }).__lanes = lanes;
  // Вибір доріжок → видиме дерево. Примітки й позначки цього рендера порахувались ще
  // зі старим вибором — тож одразу, до показу, рендеримо ще раз зі свіжим.
  const [, rerender] = useState(0);
  useLayoutEffect(() => {
    lanes.setDisplay(display);
    rerender((n) => n + 1);
  }, [lanes, display.words, display.chords, display.cuts]); // eslint-disable-line react-hooks/exhaustive-deps
  const view = lanes.view;

  const [brush, setBrush] = useState<Brush>("calm");
  const stroke = useStroke(song, brush, lanes.paint, me);
  const painting = useDynamicsPanel();
  // Примітки без тексту, яким щойно «додали нотатку» — їхня картка порожня, але показана.
  const [drafts, setDrafts] = useState<string[]>([]);
  const [cursorLine, setCursorLine] = useState<number | null>(null);

  const meta = readMeta(song.doc);
  const capo = me ? readCapo(song.doc, me) : { fret: 0, off: false };
  const activeCapo = capoApplies && !capo.off ? capo.fret : 0;
  // Чиїми очима — вибраних у «⋯ → Показ → Від іншого користувача» (за замовчуванням своїми).
  // У правці — усі, чиї б не були, сірими якорями (`NOTE-15`): правка може їх зачепити.
  const viewers = usePaneViewers();
  const marks = resolveNotes(song, canEdit ? null : viewers, lanes.isShown);
  /** Примітки з картками, палітрою й меню — лише в читанні. */
  const notes = canEdit ? [] : marks;

  // Поза правкою каретки немає — щоб після повернення не лишалось «привида».
  useEffect(() => {
    if (!canEdit) Transforms.deselect(view);
  }, [view, canEdit]);

  // Позначене приміткою й «/» структурної примітки — декорації видимого дерева.
  // Примітка — шматком у кожному рядку тексту між межами, акорди теж (`NOTE-51`, ADR-0023).
  const ranges = marks.flatMap((n) => {
    if (n.status !== "visible" || !n.at || isTimeRange(n.note)) return [];
    const mark = canEdit ? { anchored: true } : { [NOTE_KEY + n.note.id]: n.note.color };
    const pieces = n.pieces.length ? n.pieces : [{ tl: textOfLane(song, n.at.line, n.lane), from: n.at.from, to: n.at.to }];
    return pieces.flatMap(({ tl, from, to }) => {
      const anchor = tl >= 0 && lanes.toView({ line: tl, offset: from });
      const focus = tl >= 0 && lanes.toView({ line: tl, offset: to });
      return anchor && focus ? [{ anchor, focus, mark }] : [];
    });
  });
  const rangesKey = JSON.stringify(ranges);
  // Капо в читанні (`KEY-20`): тональність, у якій грає капо-юзер; `null` — акорди як записані.
  const songKey = meta.key as SongKeyValue;
  const capoKey = activeCapo > 0 && !canEdit ? keyForCapo(songKey, activeCapo) : null;
  // Час і помилки акордів — за номером рядка тексту: такт буває й у сусідньому рядку (`SONG-174`),
  // тож сам текст листка кольору не каже, а правка одного рядка перефарбовує інший (`barsKey`).
  const barsKey = JSON.stringify(songBars(song, meta.timeSignature).map((b) => (b.timed.length || b.issues.length ? [b.timed, b.issues] : 0)));
  const barsOfText = (path: number[], text: string) => {
    const tl = lanes.modelLine(path[0]);
    // Видиме на крок попереду моделі (символ щойно набрано) — рядок сам по собі; за мить перемалюється.
    if (textLines(song)[tl]?.text !== text) return barsOfTexts([text], meta.timeSignature)[0];
    return songBars(song, meta.timeSignature)[rowOfText(song, tl)];
  };
  // `_` рівняє слова з акордами — без акордів його не видно (`DISP-13`).
  const noPads = !display.chords;
  // Поділ на склади, що нічого не зсуває, у читанні сховано разом із пробілом акордів (`SONG-189`); пробіл залежить від сусіднього рядка, тож — у ключі.
  const cuts = canEdit ? null : hiddenCuts(song);
  const cutsKey = JSON.stringify(cuts?.map((c) => (c.length ? c : 0)));
  const decorate = useCallback(
    ([node, path]: NodeEntry) => {
      if (!Text.isText(node)) return [];
      const slash = node.text.startsWith("/") ? [{ anchor: { path, offset: 0 }, focus: { path, offset: 1 }, slash: true }] : [];
      const kind = textKind(node.text);
      const chords = kind === "chords";
      const transposed = chords && !!capoKey;
      const spans = (list: readonly (readonly [number, number])[], mark: object) =>
        list.map(([from, to]) => ({ anchor: { path, offset: from }, focus: { path, offset: to }, ...mark }));
      // Рядок акордів: такти, що займають час, — акцентним (`SONG-132`), помилки — хвилею, лише в правці
      // (`SONG-36`); текст листка — увесь рядок тексту. Проміжки злиті: сусідні такти ділять риску.
      const bars = chords ? barsOfText(path, node.text) : null;
      const timed = bars ? spans(mergeSpans(bars.timed), { timed: true, transposed }) : [];
      const issues = bars && canEdit ? spans(mergeSpans(bars.issues), { barIssue: true }) : [];
      const pads = noPads && kind === "words" ? spans(padsOf(node.text), { pad: true }) : [];
      const tl = lanes.modelLine(path[0]);
      const signs = !cuts
        ? spans(kind === "words" ? cutsOf(node.text).map((i) => [i, i + 1] as const) : [], { cut: true })
        : textLines(song)[tl]?.text === node.text
          ? spans(cuts[tl], { pad: true })
          : [];
      // З капо акорд лишається текстом пісні (нульового розміру) — його виділяють і позначають; нова назва — перед ним.
      const capo = transposed
        ? chordEdits(node.text, songKey, capoKey).flatMap(({ start, end, text }) => [
            { anchor: { path, offset: start }, focus: { path, offset: end }, capoHide: true },
            { anchor: { path, offset: start }, focus: { path, offset: start + 1 }, capo: text, capoFrom: start, capoTo: end },
          ])
        : [];
      return [
        ...slash,
        ...timed,
        ...issues,
        ...pads,
        ...signs,
        ...capo,
        ...ranges.flatMap((r) => {
          const piece = Range.intersection(r, Editor.range(view, path));
          return piece && !Range.isCollapsed(piece) ? [{ ...piece, ...r.mark }] : [];
        }),
      ];
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rangesKey, view, songKey, capoKey, barsKey, noPads, cutsKey, canEdit],
  );

  const ctx: EditorCtx = {
    song,
    lanes,
    me,
    notes,
    drafts,
    capo: activeCapo,
    songKey: meta.key,
    canEdit,
    canAnnotate,
    simple,
    stroke: painting ? stroke : null,
    dynamics: resolvePlans(song),
    cursorLine,
    viewers,
    // Текст нотатки — пачками, як друк (`NoteCard` пише з затримкою).
    onNoteBody: (n, body) => undoable(song, () => updateNote(n.holder, n.lane, n.note.id, { body }), { merge: true }),
    onNoteBlur: (n) => setDrafts((d) => d.filter((id) => id !== n.note.id)),
  };

  return (
    <Ctx.Provider value={ctx}>
      {/* Аркуш гортає коробку свого вигляду, а не вікно (ADR-0025); шапка — екрана (`SONG-151`). */}
      <div
        ref={(el) => {
          scroller.current = el;
          paneScroller(el);
        }}
        data-pane-box=""
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2"
      >
      {/* Відступ згори — у вмісті, не в коробці: від відступу коробки рахує `sticky` карток (`NOTE-56`). */}
      <div data-song-editor className="relative pt-3">
        <LostNotes song={song} notes={notes} />
        <Slate
          editor={view}
          initialValue={view.children}
          onChange={() => {
            const tl = view.selection ? lanes.modelLine(view.selection.anchor.path[0]) : -1;
            setCursorLine(tl >= 0 ? rowOfText(song, tl) : null);
          }}
        >
          <Editable
            className="slate-editable slate-editable--one-column outline-none pb-24"
            readOnly={!canEdit}
            renderElement={renderElement}
            renderLeaf={Leaf}
            decorate={decorate}
            onContextMenu={(e) => e.preventDefault()}
          />
        </Slate>
        {canAnnotate && me && (
          <NotesTools
            song={song}
            lanes={lanes}
            me={me}
            viewers={viewers}
            notes={notes}
            addDraft={(id) => setDrafts((d) => [...d, id])}
            dropDraft={(id) => setDrafts((d) => d.filter((x) => x !== id))}
          />
        )}
        {painting && <DynamicsPalette brush={brush} setBrush={setBrush} />}
        {!simple && !pane?.companion && (pane?.count ?? 1) === 1 && <Transport song={song} me={me} canEdit={canEdit} cursorLine={cursorLine} />}
        {/* Автоскрол гурту: у читанні вигляд їде за ним (ADR-0012, `SCROLL-49`). */}
        <AutoscrollPane song={song} where="rows" scroller={scroller} />
      </div>
      </div>
    </Ctx.Provider>
  );
}
