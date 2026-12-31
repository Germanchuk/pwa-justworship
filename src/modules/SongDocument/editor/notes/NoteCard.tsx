/**
 * Картка примітки над доріжкою. Текст правиться прямо в картці (`NOTE-4`) —
 * у будь-якому режимі; видалити, змінити колір, область, адресатів — з меню
 * позначки (`NotesTools`), тап по позначеному тексту.
 *
 * Вигляд — рядок паперу (`NOTE-55`): рядок примітки заввишки як рядок тексту,
 * однотонний фон її кольору від лінії поля до правого краю з невеликим
 * відступом згори, знизу й зліва, без рамок і підпису.
 */
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ReactEditor, useSlateStatic } from "slate-react";
import { cardBg } from "#modules/SingleSong/components/SlateLyricsPlayground/comments/colors";
import { consumePendingFocus } from "#modules/SingleSong/components/SlateLyricsPlayground/comments/pendingFocus";
import { othersSeeing, type NoteView } from "../../model";
import { useEditorCtx } from "../context";
import { GUTTER, LINE_EM, MARGIN_X } from "../elements/gutter";

const SAVE_DEBOUNCE_MS = 300;
/** Як у рядка тексту (`LineElement`): рядок примітки — рівно рядок паперу. */
const FONT_PX = 16;
/** Внутрішній відступ картки: згори й знизу, зліва — від лінії поля. */
const INSET_Y = 4;
const INSET_X = 6;

/**
 * Поле росте під свій текст (з переносами) замість скролу; `field-sizing` iOS ще не знає.
 * Висота — ціле число рядків по `LINE_EM`: `scrollHeight` цілий і дав би 26 px замість 25,6.
 */
function useAutoHeight(ref: React.RefObject<HTMLTextAreaElement | null>, value: string) {
  const fit = () => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    const lines = Math.max(1, Math.round(el.scrollHeight / (FONT_PX * LINE_EM)));
    el.style.height = `${lines * LINE_EM}em`;
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useLayoutEffect(fit, [value]);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let width = el.clientWidth;
    const observer = new ResizeObserver(() => {
      if (el.clientWidth === width) return; // власна зміна висоти теж будить — лише ширина
      width = el.clientWidth;
      fit();
    });
    observer.observe(el);
    return () => observer.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}

export function NoteCard({ view }: { view: NoteView }) {
  const ctx = useEditorCtx();
  const editor = useSlateStatic();
  const { note } = view;
  const color = note.color || "#F5C518";
  const [draft, setDraft] = useState(note.body);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** Набране, але ще не записане; `null` — нічого. */
  const unsaved = useRef<string | null>(null);
  const focused = useRef(false);
  const field = useRef<HTMLTextAreaElement>(null);
  const onBody = (body: string) => ctx.onNoteBody(view, body);
  const onBlur = () => ctx.onNoteBlur(view);
  const latest = useRef({ onBody, onBlur });
  latest.current = { onBody, onBlur };
  useAutoHeight(field, draft);

  // Поки поле у фокусі — ним володіє людина, поза фокусом — документ: свій же
  // запис, що повернувся із запізненням, не відкотить щойно набрані букви.
  useEffect(() => {
    if (!focused.current) setDraft(note.body);
  }, [note.body]);

  const flush = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    if (unsaved.current === null) return;
    const body = unsaved.current;
    unsaved.current = null;
    latest.current.onBody(body);
  };
  const flushRef = useRef(flush);
  flushRef.current = flush;
  useEffect(() => () => flushRef.current(), []); // хвіст дебаунсу не губимо

  // Щойно «додати нотатку» — фокус сюди (клавіатуру на iOS відкрив тап, `pendingFocus`).
  useEffect(() => {
    if (ctx.canAnnotate && consumePendingFocus(note.id)) requestAnimationFrame(() => field.current?.focus());
  }, [ctx.canAnnotate, note.id]);

  const rest = othersSeeing(note, ctx.viewers);
  // Фон — від самої лінії поля (одразу за нею), текст — на відступ далі за текст пісні.
  const behindMargin = GUTTER - MARGIN_X - 1;
  return (
    <div
      contentEditable={false}
      // Праворуч — до краю екрана: знімає відступ рядка (`LineElement`, `pr-2 md:pr-3`) і сторінки
      // пісні (`p-2`); текст лишається на відступі рядка.
      // Виділення тексту пісні картку минає, як і структурну примітку (`NOTE-57`); текст у полі — виділяється.
      className="-mr-4 flex select-none items-start gap-2 pr-2 md:-mr-5 md:pr-3"
      style={{
        marginLeft: -behindMargin,
        paddingLeft: behindMargin + INSET_X,
        paddingTop: INSET_Y,
        paddingBottom: INSET_Y,
        fontFamily: "Pangolin, cursive",
        // У Pangolin одне накреслення: жирність рядка акордів (700) браузер домальовував би.
        fontWeight: 400,
        background: cardBg(color),
        color: "#3f2a06",
      }}
    >
      <textarea
        ref={field}
        rows={1}
        value={draft}
        readOnly={!ctx.canAnnotate}
        placeholder={ctx.canAnnotate ? "Ваш коментар…" : ""}
        aria-label="Текст примітки"
        className="block min-w-0 flex-1 resize-none overflow-hidden border-0 bg-transparent p-0 outline-none select-text"
        // 16px — інакше iOS зумить сторінку на фокусі.
        style={{ font: "inherit", fontSize: FONT_PX, lineHeight: LINE_EM, height: `${LINE_EM}em`, color: "inherit" }}
        onFocus={() => {
          focused.current = true;
          // Каретка пішла в картку: редактор має перестати вважати себе у
          // фокусі, інакше після кожного запису повертав би DOM-виділення в пісню.
          try {
            ReactEditor.blur(editor);
          } catch {
            // редактор щойно відмонтований
          }
        }}
        onBlur={() => {
          focused.current = false;
          flush();
          latest.current.onBlur();
        }}
        onChange={(e) => {
          setDraft(e.target.value);
          unsaved.current = e.target.value;
          if (timer.current) clearTimeout(timer.current);
          timer.current = setTimeout(flush, SAVE_DEBOUNCE_MS);
        }}
      />
      {rest > 0 && (
        // Бачить ще стільки людей поза вибраними (`NOTE-31`): видалення лише звузить.
        <span
          className="shrink-0 text-xs text-stone-500"
          style={{ lineHeight: `${FONT_PX * LINE_EM}px` }}
          title={`Цю примітку бачить ще ${rest} поза вибраними`}
        >
          +{rest}
        </span>
      )}
    </div>
  );
}
