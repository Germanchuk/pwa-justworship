/**
 * Рядок тексту записничка (ADR-0013): вигляд — за видом рядка (акорди,
 * слова, структурна примітка, порожній); картки приміток над ним; смужки
 * динаміки — свого рядка пісні (на парі «акорди + слова» — одна смужка на
 * обидва). У читанні пісні з клітинковими доріжками поле перед рядком — ще й
 * «грати звідси» (ADR-0009, `editor/playback/mark.ts`), а в правці рядка
 * пісні, що займає час, — квадратик його довжини (`SONG-93`).
 */
import { Node } from "slate";
import { RenderElementProps } from "slate-react";
import { transposeChordTextForCapo } from "#modules/SingleSong/components/SlateLyricsPlayground/transposition/transposeChords";
import type { SongKeyValue } from "#modules/SingleSong/components/SlateLyricsPlayground/transposition/model";
import { CELL_KINDS, laneOfText, layout, lineKind, readMeta, rowOfText, setLineLength, songLanes, textLines, undoable } from "../../model";
import { useEditorCtx, useModelLine } from "../context";
import { DynamicsZone } from "../dynamics/DynamicsZone";
import { NoteCard } from "../notes/NoteCard";
import { setPlayMark, usePlayMark } from "../playback/mark";
import { LineLengthButton } from "../strip/PlanLane";
import { GUTTER, MARGIN_LINE } from "./gutter";

const RULE = "inset 0 -1px 0 0 rgba(120, 95, 50, 0.18)";

export function LineElement({ attributes, children, element }: RenderElementProps) {
  const ctx = useEditorCtx();
  const tl = useModelLine(element);
  const t = tl < 0 ? null : textLines(ctx.song)[tl];
  const kind = t?.kind ?? "empty";
  const row = tl < 0 ? -1 : rowOfText(ctx.song, tl);
  const r = row < 0 ? null : layout(ctx.song)[row];
  // Перший рядок тексту рядка пісні несе «грати звідси», смужки — кожен свою частину.
  const head = !!r && r.first === tl;
  const mark = usePlayMark();
  const playable = head && !ctx.simple && !ctx.canEdit && lineKind(r!) === "segment" && songLanes(ctx.song.doc).some((l) => (CELL_KINDS as readonly string[]).includes(l.kind));
  // Довжину правлять на першому рядку тексту рядка пісні — у парі це рядок акордів.
  const lengthEdit = head && ctx.canEdit && lineKind(r!) === "segment";
  // Капо — лише показ (у читанні): транспонований рядок замість документного.
  const text = Node.string(element);
  const chords = kind === "chords";
  const transposed = chords && ctx.capo > 0 && !ctx.canEdit;
  // Картки приміток — над рядком тексту, до якого примітка; без тексту — лише підсвітка.
  const lane = tl < 0 ? null : laneOfText(ctx.song, tl);
  const cards = ctx.notes.filter(
    (n) => lane && n.line === lane.line && n.lane === lane.lane && n.status === "visible" && (n.note.body || ctx.drafts.includes(n.note.id)),
  );
  return (
    <div
      {...attributes}
      data-kind={kind}
      data-line={row}
      data-text-line={tl}
      // Праворуч — місце під смужку особистої динаміки (DynamicsZone).
      className="song-row relative whitespace-pre-wrap pr-2 md:pr-3"
      style={{
        ...MARGIN_LINE,
        paddingLeft: GUTTER,
        fontSize: 16,
        lineHeight: 1.6,
        minHeight: "1.6em",
        boxShadow: RULE,
        color: transposed ? "#6366f1" : chords ? "#3b82f6" : "#1e3a8a",
        fontWeight: chords || kind === "note" ? 700 : 500,
      }}
    >
      {playable && (
        <button
          type="button"
          contentEditable={false}
          aria-label="Грати з цього рядка"
          title="Грати з цього рядка"
          className="absolute left-0 top-0 bottom-0 z-[1] cursor-pointer"
          style={{ width: GUTTER - 2 }}
          onClick={() => setPlayMark(row)}
        >
          {mark === row && <span className="absolute left-0.5 top-1 text-[10px] leading-none text-red-500">▶</span>}
        </button>
      )}
      {row >= 0 && <DynamicsZone ln={row} />}
      {cards.map((c) => (
        <NoteCard key={c.note.id} view={c} />
      ))}
      {transposed && (
        <div contentEditable={false} className="select-none whitespace-pre">
          {transposeChordTextForCapo(text, ctx.songKey as SongKeyValue, ctx.capo) || " "}
        </div>
      )}
      <div className="relative" style={transposed ? { display: "none" } : undefined}>
        {lengthEdit && (
          // Квадрат зі стороною у висоту рядка — праворуч упритул до лінії поля, на рівні першого рядка тексту (не карток приміток).
          <span contentEditable={false} className="absolute top-0 z-[1] flex select-none" style={{ right: "100%", marginRight: 3, width: "1.6em", height: "1.6em" }}>
            <LineLengthButton
              line={r!.line}
              timeSignature={readMeta(ctx.song.doc).timeSignature}
              onChange={(eighths) => undoable(ctx.song, () => setLineLength(r!.line, eighths))}
              className="size-full min-w-0 rounded border-stone-400 text-[11px] text-stone-700"
            />
          </span>
        )}
        {children}
      </div>
    </div>
  );
}
