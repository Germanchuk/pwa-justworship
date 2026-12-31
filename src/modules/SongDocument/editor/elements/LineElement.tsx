/**
 * Рядок тексту записничка (ADR-0013): вигляд — за видом рядка (акорди,
 * слова, структурна примітка, порожній); картки приміток над ним; смужка
 * динаміки — свого рядка пісні (на парі «акорди + слова» — одна смужка на
 * обидва). У читанні пісні з клітинковими доріжками поле перед рядком — ще й
 * «грати звідси» (ADR-0009, `editor/playback/mark.ts`), а в правці перед
 * рядком пісні — скільки в ньому тактів (`SONG-93`, лише показ). Акорди —
 * двох кольорів: у тактах, що займають час, і поза ними (`SONG-132`); з капо
 * транспоновані назви малює листок поверх самих акордів (`Leaf`, `KEY-20`).
 * Склад, який співає програвач вокалу, — кольором його ноти (`SungNow`); акорд,
 * на якому зараз редактор кахона чи табів, і його склади — теж (`ChordNow`).
 */
import { RenderElementProps } from "slate-react";
import { cn } from "@/lib/utils";
import { CELL_KINDS, chordStarts, laneOfText, layout, lengthLabel, lengthShort, lineKind, lineLength, readMeta, rowOfText, songLanes, textLines, withoutPads, type Line } from "../../model";
import { transposeChordTextForCapo } from "#modules/SingleSong/components/SlateLyricsPlayground/transposition/transposeChords";
import type { SongKeyValue } from "#modules/SingleSong/components/SlateLyricsPlayground/transposition/model";
import { chordInk } from "../chordInk";
import { useEditorCtx, useModelLine } from "../context";
import { DynamicsZone } from "../dynamics/DynamicsZone";
import { NoteCard } from "../notes/NoteCard";
import { StickyCards } from "../notes/StickyCards";
import { setPlayMark, usePlayMark } from "../playback/mark";
import { ChordGuides } from "./ChordGuides";
import { GUTTER, LINE_EM, MARGIN_LINE } from "./gutter";
import { SHEET_FONT } from "./sheetFont";
import { SungNow } from "./SungNow";
import { ChordNow } from "./ChordNow";

const RULE = "inset 0 -1px 0 0 rgba(120, 95, 50, 0.18)";
/** Клітинки під символи (`SONG-178`): `1ch` — ширина символу моноширинного шрифту, тож лінія стоїть перед кожним. */
const CHAR_GRID = "repeating-linear-gradient(to right, rgba(120, 95, 50, 0.09) 0 1px, transparent 1px 1ch)";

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
  // Довжину видно на першому рядку тексту рядка пісні — у парі це рядок акордів.
  const lengthShown = head && ctx.canEdit && lineKind(r!) === "segment";
  // Капо — лише показ (у читанні): назви транспонує листок поверх самих акордів, рядок лишається текстом пісні.
  const chords = kind === "chords";
  const transposed = chords && ctx.capo > 0 && !ctx.canEdit;
  // Риска від акорду до складу (`SONG-199`) — лише в правці й лише там, де під акордами є слова. З табуляцією
  // стовпчик на екрані — не номер символу: риска показала б не ту літеру.
  const guides = t && r && ctx.canEdit && r.texts === 2 && r.words.trim() && !/\t/.test(r.chords + r.words) ? chordStarts(r.chords) : [];
  /** Текст рядка від символу до символу — як його показано: з капо, без схованого вирівнювання (`DISP-13`). */
  const shown = (from: number, to = t!.text.length) => {
    if (transposed) return transposeChordTextForCapo(t!.text.slice(from, to), ctx.songKey as SongKeyValue, ctx.capo);
    return kind === "words" && !ctx.lanes.isShown(row, "chords") ? withoutPads(t!.text, from, to) : t!.text.slice(from, to);
  };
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
      // Праворуч — відступ від краю (до 2026-12-15 там була смужка особистої динаміки).
      className="song-row relative whitespace-pre-wrap pr-2 md:pr-3"
      style={{
        ...MARGIN_LINE,
        paddingLeft: GUTTER,
        fontSize: kind === "words" ? SHEET_FONT.wordsPx : SHEET_FONT.restPx,
        lineHeight: LINE_EM,
        minHeight: `${LINE_EM}em`,
        boxShadow: RULE,
        // Акорди — кольором без часу; такти, що займають час, фарбує декорація (`Leaf`, `timed`).
        color: chords ? chordInk(false, transposed) : "#1e3a8a",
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
      {/* Картки спливають, поки видно їхню підсвітку (`NOTE-56`): рейка — до останнього підсвіченого рядка. */}
      {cards.length > 0 && (
        <StickyCards tl={tl} lastTl={Math.max(tl, ...cards.flatMap((c) => c.pieces.map((p) => p.tl)))}>
          {cards.map((c) => (
            <NoteCard key={c.note.id} view={c} />
          ))}
        </StickyCards>
      )}
      {/* Підсвітка позначки — на всю висоту рядка (`Leaf`); що вилазить за рядок, обрізаємо: на сусідові,
          зокрема картці примітки над ним, лягла б другим шаром. Лише по вертикалі — довжина рядка стоїть зліва. */}
      {/* Шрифт — лише тексту пісні, а не картці примітки й підказкам; лігатури (`||`, `!!`) вимкнено: видно те, що набрано. */}
      {/* Структурну примітку виділення в читанні минає, як картки: її не позначають (`NOTE-57`). */}
      <div className={cn("relative", guides.length && "isolate", kind === "note" && !ctx.canEdit && "select-none")} style={{ overflowY: "clip", fontFamily: SHEET_FONT.family, fontVariantLigatures: "none", backgroundImage: ctx.canEdit ? CHAR_GRID : undefined }}>
        {guides.length > 0 && <ChordGuides text={t!.text} at={guides} over={chords} />}
        {lengthShown && <LineLength line={r!.line} timeSignature={readMeta(ctx.song.doc).timeSignature} />}
        {children}
        {row >= 0 && (kind === "words" || kind === "chords") && <ChordNow ln={row} row={kind} shown={shown} />}
        {kind === "words" && row >= 0 && <SungNow song={ctx.song} ln={row} shown={shown} />}
      </div>
    </div>
  );
}

/**
 * Скільки тактів у рядку пісні (`SONG-93`) — лише для контролю, не кнопка:
 * довжину дають такти акордів (`SONG-131`), від такту, що йде крізь кінець
 * рядка, — своя частина (`SONG-174`). Праворуч упритул до лінії поля, на
 * рівні першого рядка тексту (не карток приміток); «такти.вісімки» — `2`,
 * `2.3`, частка вісімки — дробом: `1.6½`; рядок без тактів — блідий `0`.
 */
function LineLength({ line, timeSignature }: { line: Line; timeSignature: string }) {
  const length = lineLength(line, timeSignature);
  const label = `Довжина рядка: ${lengthLabel(length, timeSignature)}`;
  return (
    <span
      contentEditable={false}
      aria-label={label}
      title={label}
      className={`absolute top-0 z-[1] flex select-none items-center justify-end whitespace-nowrap font-sans text-[11px] font-bold leading-none tracking-tight ${length ? "text-stone-600" : "text-stone-300"}`}
      style={{ right: "100%", marginRight: 4, height: `${LINE_EM}em` }}
    >
      {lengthShort(length, timeSignature)}
    </span>
  );
}
