/**
 * Доріжка динаміки в смузі (`SONG-111`): задуми — блоки в часі рядка, під
 * тактами решти доріжок (та сама геометрія, що в таймлайну й кроків). Колір
 * блоку — крок динаміки (без кроку — лише коментар), текст — на початку
 * задуму. Задум, що тягнеться крізь рядки, малюється шматком у кожному, і
 * через межу рядків іде суцільно.
 *
 * Правка — у горизонтальному редакторі, на ПК мишею й лежачи пальцем
 * (`SONG-106`…`SONG-110`, `SONG-120`, `usePlanEdit`): клік по порожньому —
 * новий задум, краї тягнуться, клік по тексту — текст, колір і «видалити».
 * Без `edit` — лише показ (перегляд без права правити).
 */
import { PlusIcon, XMarkIcon } from "@heroicons/react/24/outline";
import type { CSSProperties } from "react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { DYNAMICS_STEPS, eighthsPerBar, lengthLabel, lineLength, SILENCE, updatePlan, type DynamicsLayer, type DynamicsStepKey, type Line, type Song } from "../../model";
import { blockLook } from "../dynamics/look";
import { STRIKE_SWATCH_STYLE, StrikeGlyph } from "../StrikeGlyph";
import { GHOST_ID, layerKey, PLAN_ROW_PX, planGeometry, type PlanActions, type PlanPiece } from "./planGeometry";

export type RowProps = {
  song: Song;
  layer: DynamicsLayer;
  ln: number;
  line: Line;
  timeSignature: string;
  zoom: number | undefined;
  pieces: readonly PlanPiece[];
  edit: PlanActions | undefined;
  /** Задум цього ряду, чиє поле коментаря відкрите. */
  editing: string | null;
  /** Виділений задум, якщо він у цьому ряду (`SONG-122`). */
  selected: string | null;
};

/** Задуми доріжки динаміки `layer` у рядку `ln` (смуга перемальовує ряд, лише коли змінилось видне в ньому — `piecesKey`). */
export function PlanRow({ song, layer, ln, line, timeSignature, zoom, pieces, edit, editing: editingId, selected: selectedId }: RowProps) {
  const g = planGeometry(line, timeSignature, zoom);
  return (
    <div
      data-plan-row=""
      data-ln={ln}
      data-layer={layerKey(layer)}
      // Позиціонований лише з блоками: рядків — сотні, а кожен позиціонований елемент Safari обходить щокадру прокрутки.
      className={pieces.length ? "relative" : undefined}
      style={{ width: g.width, height: PLAN_ROW_PX + 4, cursor: edit ? "copy" : undefined }}
      onPointerDown={(e) => e.target === e.currentTarget && edit?.create(e, ln, layer)}
    >
      {pieces.map(({ view, from, to, first, last, moving }) => {
        const { plan } = view;
        // На межі такту чи рядка — від самої риски: задуми впритул і продовження в наступному рядку — суцільні.
        const left = g.xOf(from);
        const look = blockLook(plan.color);
        const style: CSSProperties = {
          left,
          width: Math.max(6, g.xOf(to) - left),
          top: 2,
          height: PLAN_ROW_PX - 3,
          ...look,
        };
        if (plan.id === GHOST_ID)
          // Де ляже новий задум (`SONG-107`): пунктирний контур; клік по ньому — поставити.
          return (
            <div
              key={GHOST_ID}
              data-plan-ghost=""
              aria-label="Додати задум тут"
              className="absolute flex cursor-pointer items-center justify-center border-2 border-dashed border-stone-500 bg-white/50 text-stone-500 hover:bg-white/80"
              style={{ left, width: style.width, top: 2, height: PLAN_ROW_PX - 3, borderRadius: `${first ? 4 : 0}px ${last ? 4 : 0}px ${last ? 4 : 0}px ${first ? 4 : 0}px` }}
              onPointerDown={(e) => edit?.add(e)}
            >
              {first && <PlusIcon className="size-5" />}
            </div>
          );
        const editing = first && edit !== undefined && editingId === plan.id;
        const selected = edit !== undefined && selectedId === plan.id;
        return (
          <div
            key={plan.id}
            data-plan-id={plan.id}
            data-selected={selected ? "" : undefined}
            title={plan.body || undefined}
            className={`group absolute flex items-start border text-xs text-stone-800 ${moving ? "shadow-lg" : ""}`}
            style={{
              ...style,
              borderRadius: `${first ? 4 : 0}px ${last ? 4 : 0}px ${last ? 4 : 0}px ${first ? 4 : 0}px`,
              // Виділений — обведений зсередини: задум упритул обвідку не перекриє, а z-index блоку підняв би його над шаром тексту.
              ...(selected && { outline: "2px solid #44403c", outlineOffset: -2 }),
            }}
          >
            {editing ? (
              // Поле — сам блок: того ж розміру (і коли блок міняється) і прозоре, текст на тому ж місці, що й на блоці (`SONG-109`).
              <div className="absolute inset-0 z-[6]">
                {/* Коментар багаторядковий: Enter — новий рядок; закрити — Esc, Ctrl/⌘ + Enter чи клік поза полем. */}
                <textarea
                  autoFocus
                  aria-label="Коментар"
                  placeholder="Що граю тут…"
                  className="block size-full resize-none border-0 bg-transparent text-base leading-tight text-stone-800 outline-none placeholder:text-stone-500/70"
                  // Текст — рівно там, де шар тексту смуги (`Strip`), щоб при відкритті не зсувався: шар стоїть від верху ряду
                  // з відступом 6px, а поле — в блоці (top 2 + рамка 1) — тож 3px згори й 5px зліва; ширина тексту — як у шару
                  // (`min(блок, 240px)` мінус 12px відступів), решту ширини поля забирає правий відступ.
                  style={{ padding: "3px max(5px, calc(100% - 233px)) 0 5px", fontFamily: "Pangolin, cursive" }}
                  value={plan.body}
                  onChange={(e) => song.doc.transact(() => updatePlan(song.doc, plan.id, { body: e.target.value }))}
                  onBlur={() => edit.close(view)}
                  // Курсор — у кінець: відкрили, щоб дописати.
                  onFocus={(e) => e.currentTarget.setSelectionRange(e.currentTarget.value.length, e.currentTarget.value.length)}
                  onKeyDown={(e) => (e.key === "Escape" || (e.key === "Enter" && (e.metaKey || e.ctrlKey))) && e.currentTarget.blur()}
                />
                <div className="absolute left-0 top-full mt-1">
                  <Swatches color={plan.color} onPick={(color) => edit.setColor(view, color)} onRemove={() => edit.remove(view)} />
                </div>
              </div>
            ) : (
              // Клік — виділити, по виділеному — коментар і колір (`SONG-122`); протяг (пальцем — затримати й повести) — перенести задум (`SONG-121`).
              <span
                className="min-w-0 flex-1 self-stretch px-1.5 py-1 select-none"
                style={{ cursor: edit ? "grab" : undefined }}
                onPointerDown={(e) => edit?.move(e, view)}
                onClick={() => edit?.open(plan.id)}
              >
                {/* Текст коментаря — окремим шаром смуги на весь задум, що пливе за людиною (`Strip`). */}
              </span>
            )}
            {edit && first && !editing && (
              <button
                type="button"
                aria-label="Видалити задум"
                className="mr-0.5 mt-1 hidden shrink-0 rounded hover:bg-white/70 group-hover:block"
                onClick={() => edit.remove(view)}
              >
                <XMarkIcon className="size-3.5" />
              </button>
            )}
            {edit && selected && first && <Edge side="start" onPointerDown={(e) => edit.grab(e, view, "start")} />}
            {edit && selected && last && <Edge side="end" onPointerDown={(e) => edit.grab(e, view, "end")} />}
          </div>
        );
      })}
    </div>
  );
}

/** Кроки динаміки й «без кольору» — під полем коментаря; фокус лишається в полі. */
function Swatches({ color, onPick, onRemove }: { color: DynamicsStepKey | null; onPick: (color: DynamicsStepKey | null) => void; onRemove: () => void }) {
  const ring = (on: boolean) => (on ? "ring-2 ring-offset-1 ring-stone-700" : "");
  return (
    <div role="toolbar" aria-label="Динаміка задуму" className="flex w-max items-center gap-1 rounded-md border border-stone-200 bg-white p-1 shadow" onPointerDown={(e) => e.preventDefault()}>
      {DYNAMICS_STEPS.map((step) => (
        <button
          key={step.key}
          type="button"
          title={step.label}
          aria-label={step.label}
          aria-pressed={color === step.key}
          onClick={() => onPick(step.key)}
          className={`flex size-5 items-center justify-center rounded-full ${ring(color === step.key)}`}
          style={step.key === SILENCE ? STRIKE_SWATCH_STYLE : { background: step.color }}
        >
          {step.key === SILENCE && <StrikeGlyph />}
        </button>
      ))}
      <button type="button" aria-pressed={color === null} onClick={() => onPick(null)} className={`h-5 rounded-full border border-stone-300 px-1.5 text-[10px] ${ring(color === null)}`}>
        без кольору
      </button>
      {/* Пальцем хрестика на блоці не видно (він — під наведенням миші), тож видалити — і тут. */}
      <button type="button" aria-label="Видалити задум" title="Видалити задум" onClick={onRemove} className="ml-0.5 flex size-5 items-center justify-center rounded text-stone-500 hover:bg-stone-100 hover:text-red-600">
        <XMarkIcon className="size-4" />
      </button>
    </div>
  );
}

/**
 * Ручка на краю виділеного задуму, за яку тягнуть межу (`SONG-108`, `SONG-122`): товста риска посеред краю,
 * а хапати можна ширше за неї — під палець ще ширше, і дотик на ній не гортає смугу.
 */
function Edge({ side, onPointerDown }: { side: "start" | "end"; onPointerDown: (e: React.PointerEvent<HTMLElement>) => void }) {
  return (
    <span
      data-plan-edge={side}
      aria-hidden
      className={`absolute top-0 bottom-0 z-[7] flex w-4 cursor-ew-resize touch-none items-center justify-center pointer-coarse:w-7 ${side === "start" ? "-left-2 pointer-coarse:-left-3.5" : "-right-2 pointer-coarse:-right-3.5"}`}
      onPointerDown={onPointerDown}
    >
      <span className="h-9 w-2 rounded-full border-2 border-stone-700 bg-white shadow" />
    </span>
  );
}

/**
 * Кнопка довжини рядка на ПК — у правці, на таймлайні в кінці рядка
 * (`SONG-116`), як у редакторі перед прямокутниками (`SONG-93`): у пісні
 * без клітинкових доріжок інакше довжину не задати, а задуми стоять на ній.
 */
export function LineLengthButton({ line, timeSignature, onChange }: { line: Line; timeSignature: string; onChange: (eighths: number) => void }) {
  const length = lineLength(line, timeSignature);
  const label = lengthLabel(length, timeSignature);
  const per = eighthsPerBar(timeSignature);
  const [full, rest] = [Math.floor(length / per), length % per];
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={`Довжина рядка: ${label}`}
        title={`Довжина рядка: ${label}`}
        className="flex h-4 min-w-[16px] max-w-[22px] items-center justify-center whitespace-nowrap rounded border border-stone-300 bg-white/90 px-0.5 font-sans text-[9px] font-semibold leading-none tracking-tight text-stone-600 hover:text-stone-900"
      >
        {rest ? `${full}.${rest}` : `${full}`}
      </DropdownMenuTrigger>
      <DropdownMenuContent side="right" align="start" className="min-w-44 font-sans">
        <DropdownMenuLabel>Довжина рядка: {label}</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {/* Меню лишається відкритим: кілька вісімок — кілька кліків поспіль. */}
        <DropdownMenuItem disabled={length <= 1} onSelect={(e) => (e.preventDefault(), onChange(length - 1))}>
          − 1/8
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={(e) => (e.preventDefault(), onChange(length + 1))}>+ 1/8</DropdownMenuItem>
        <DropdownMenuItem onSelect={(e) => (e.preventDefault(), onChange(length + per))}>+ такт</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
