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
import { useConnectionStatus, useNotesViewers } from "#modules/SingleSong/redux/selectors";
import { useCurrentUsername } from "#modules/SingleSong/components/SlateLyricsPlayground/elements/hooks";
import {
  isTimeRange,
  readCapo,
  readHiddenLanes,
  readMeta,
  resolveNotes,
  resolvePlans,
  rowOfText,
  Song,
  textKind,
  undoable,
  updateNote,
} from "../model";
import { textOfLane } from "../model/notes/marks";
import { chordEdits, keyForCapo } from "#modules/SingleSong/components/SlateLyricsPlayground/transposition/transposeChords";
import type { SongKeyValue } from "#modules/SingleSong/components/SlateLyricsPlayground/transposition/model";
import { chordRuns } from "./chordInk";
import { createLaneView, type LaneDisplay } from "../bridge/laneView";
import { Ctx, type EditorCtx } from "./context";
import { DynamicsPalette } from "./dynamics/DynamicsPalette";
import { useDynamicsPanel } from "./dynamics/panel";
import { useStroke, type Brush } from "./dynamics/useStroke";
import { Leaf, NOTE_KEY } from "./elements/Leaf";
import { renderElement } from "./elements/renderElement";
import { SongTopBar } from "./header/SongTopBar";
import { LostNotes } from "./notes/LostNotes";
import { NotesTools } from "./notes/NotesTools";
import { Transport } from "./playback/Transport";
import { AutoscrollFollow } from "../autoscroll/Autoscroll";
import { useDocVersion, useLinesDoc } from "./useLinesDoc";
import { useSongSession } from "./useSongSession";
import { StripSong } from "./strip/StripSong";
import { StaffSong } from "./staff/StaffSong";
import { rememberSongEditor, useSongFormat } from "./useSongFormat";
// Вигляд записничка — спільний зі статичним показом (зібрання), що ще на
// старому редакторі. Газетних колонок, як там, тут немає: одна колонка на всю
// ширину, щоб влазили додані доріжки (рішення Германа 2026-10-28, поки що).
// На ПК замість редактора — смуга (з 2026-10-31).
import "#modules/SingleSong/components/SlateLyricsPlayground/SlateLyricsPlayground.css";

export function SongEditor({ songId }: { songId: string | number }) {
  const { song, synced } = useLinesDoc(songId);
  // Вибраний руками редактор пристрій пам'ятає для цієї пісні (`SONG-124`): одразу, ще до першого
  // показу (інакше мигнув би редактор за екраном); вийшли — для інших пісень знову за екраном.
  useState(() => rememberSongEditor(songId, true));
  useEffect(() => rememberSongEditor(songId), [songId]);
  const format = useSongFormat();
  const status = useConnectionStatus();
  if (status === "error") {
    return (
      <div className="text-red-600 text-sm p-4 border border-red-200 rounded bg-red-50">
        Немає доступу до цієї пісні. Зверніться до власника бенду.
      </div>
    );
  }
  if (!synced) return <div className="text-gray-400 text-sm p-4">Підключення до сервера…</div>;
  // Телефон лежачи — пісня однією смугою, окремим виглядом (`SONG-98`); ПК — та
  // сама смуга, розрізана по рядках (`SONG-97`). Обидва поки лише показують.
  // ПК і лежачи — той самий горизонтальний редактор (`SONG-120`).
  // Редактор доріжки на нотному стані — лише з «⋯»: таби (`SONG-135`), кахон (`SONG-155`).
  if (format === "lane") return <StaffSong song={song} />;
  if (format === "landscape" || format === "desktop") return <StripSong song={song} format={format} />;
  return <LoadedEditor song={song} simple={format === "phone"} />;
}

/**
 * Вертикальний редактор — «Аркуш» — лише текст: слова, акорди, структурні
 * примітки (ADR-0013); додані доріжки — у смузі. `simple` — телефон стоячи: ще
 * й без програвання (`SONG-97`).
 */
function LoadedEditor({ song, simple }: { song: Song; simple: boolean }) {
  const me = useCurrentUsername() ?? null;
  const canEdit = useCanEditContent();
  // Примітки — лише в читанні: у правці вони сірі якорі без карток (`NOTE-15`).
  const canAnnotate = useCanAnnotate() && !canEdit;
  const capoApplies = useCapoApplies();
  const filtersApply = useFiltersApply();
  useDocVersion(song.doc); // шапка, примітки, особисте — перечитуються на кожну зміну

  // Сховати слова чи акорди можна лише в читанні: правка бачить усе, що править (`MODE-30`).
  const hidden = me && filtersApply ? readHiddenLanes(song.doc, me) : [];
  const display: LaneDisplay = { words: !hidden.includes("words"), chords: !hidden.includes("chords") };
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
  }, [lanes, display.words, display.chords]); // eslint-disable-line react-hooks/exhaustive-deps
  const view = lanes.view;

  useSongSession(song);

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
  const viewers = useNotesViewers();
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
  const decorate = useCallback(
    ([node, path]: NodeEntry) => {
      if (!Text.isText(node)) return [];
      const slash = node.text.startsWith("/") ? [{ anchor: { path, offset: 0 }, focus: { path, offset: 1 }, slash: true }] : [];
      const chords = textKind(node.text) === "chords";
      const transposed = chords && !!capoKey;
      // Рядок акордів: такти, що займають час, — яскраві (`SONG-132`); текст листка — увесь рядок тексту.
      // Шматки поспіль, а не такти: сусідні такти ділять риску, і перекриття різало б листок на дрібні.
      const timed = chords
        ? chordRuns(node.text)
            .filter((r) => r.timed)
            .map(({ from, to }) => ({ anchor: { path, offset: from }, focus: { path, offset: to }, timed: true, transposed }))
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
        ...capo,
        ...ranges.flatMap((r) => {
          const piece = Range.intersection(r, Editor.range(view, path));
          return piece && !Range.isCollapsed(piece) ? [{ ...piece, ...r.mark }] : [];
        }),
      ];
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rangesKey, view, songKey, capoKey],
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

  // Картки приміток липнуть під шапкою (`NOTE-56`): її висота — у змінну CSS аркуша.
  const root = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = root.current;
    const bar = el?.querySelector<HTMLElement>("[data-song-top-bar]");
    if (!el || !bar) return;
    const set = () => el.style.setProperty("--sheet-stick-top", `${bar.offsetHeight}px`);
    set();
    const observer = new ResizeObserver(set);
    observer.observe(bar);
    return () => observer.disconnect();
  }, []);

  return (
    <Ctx.Provider value={ctx}>
      <div ref={root} data-song-editor className="relative">
        {/* Шапка — як у кожного редактора, крім смуги (`SONG-151`); на всю ширину, поверх відступів сторінки. */}
        <SongTopBar song={song} me={me} canEdit={canEdit} capoApplies={capoApplies} simple={simple} className="-mx-2 -mt-2 mb-3" />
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
        {!simple && <Transport song={song} me={me} canEdit={canEdit} cursorLine={cursorLine} />}
        {/* Автоскрол гурту: у читанні екран їде за ним (ADR-0012). */}
        <AutoscrollFollow song={song} where="rows" />
      </div>
    </Ctx.Provider>
  );
}
