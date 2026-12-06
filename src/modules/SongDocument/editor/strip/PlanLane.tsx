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
import { XMarkIcon } from "@heroicons/react/24/outline";
import type { CSSProperties } from "react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { DYNAMICS_STEPS, eighthsPerBar, lengthLabel, lineLength, SILENCE, updatePlan, type DynamicsLayer, type DynamicsStepKey, type Line, type PlanView, type Song } from "../../model";
import { blockLook } from "../dynamics/look";
import { STRIKE_SWATCH_STYLE, StrikeGlyph } from "../StrikeGlyph";
import { layerKey, PLAN_ROW_PX, planGeometry, type PlanEdit } from "./planGeometry";

type RowProps = {
  song: Song;
  layer: DynamicsLayer;
  ln: number;
  line: Line;
  timeSignature: string;
  zoom: number | undefined;
  plans: readonly PlanView[];
  /** Перший і останній рядки з часом, де задум видно (порожні й примітки — без колонки). */
  shownSpan: (view: PlanView) => { first: number; last: number };
  edit: PlanEdit | undefined;
};

/** Задуми доріжки динаміки `layer` у рядку `ln`. */
export function PlanRow({ song, layer, ln, line, timeSignature, zoom, plans, shownSpan, edit }: RowProps) {
  const g = planGeometry(line, timeSignature, zoom);
  const pieces = plans.flatMap((view) => {
    const p = edit?.preview?.id === view.plan.id ? { ...view, ...edit.preview } : view;
    if (ln < p.start.ln || ln > p.end.ln) return [];
    const from = p.start.ln === ln ? p.start.tick : 0;
    const to = p.end.ln === ln ? p.end.tick : g.length;
    if (to <= from) return [];
    const { first, last } = shownSpan(p);
    return [{ view: p, from, to, first: ln === first, last: ln === last }];
  });
  // Один ряд (`SONG-105`): задуми не налазять; налізли (двоє одночасно) — новіший зверху, як на смужці.
  pieces.sort((a, b) => a.view.plan.t - b.view.plan.t);
  return (
    <div
      data-plan-row=""
      data-ln={ln}
      data-layer={layerKey(layer)}
      className="relative"
      style={{ width: g.width, height: PLAN_ROW_PX + 4, cursor: edit ? "copy" : undefined }}
      onPointerDown={(e) => e.target === e.currentTarget && edit?.create(e, ln, layer)}
    >
      {pieces.map(({ view, from, to, first, last }) => {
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
        const editing = first && edit?.editing === plan.id;
        const moving = edit?.preview?.id === plan.id && edit.preview.moving;
        return (
          <div
            key={plan.id}
            data-plan-id={plan.id}
            title={plan.body || undefined}
            className={`group absolute flex items-start border text-xs text-stone-800 ${moving ? "shadow-lg" : ""}`}
            style={{ ...style, borderRadius: `${first ? 4 : 0}px ${last ? 4 : 0}px ${last ? 4 : 0}px ${first ? 4 : 0}px` }}
          >
            {editing ? (
              <div className="absolute left-0 top-0 z-[6] flex flex-col gap-1" style={{ minWidth: "max(100%, 13rem)" }}>
                {/* Коментар багаторядковий: Enter — новий рядок; закрити — Esc, Ctrl/⌘ + Enter чи клік поза полем. */}
                <textarea
                  autoFocus
                  aria-label="Коментар"
                  placeholder="Що граю тут…"
                  rows={4}
                  className="w-full resize-none rounded border border-stone-300 bg-white px-1 py-0.5 text-xs leading-tight shadow outline-none"
                  style={{ minHeight: PLAN_ROW_PX - 3 }}
                  value={plan.body}
                  onChange={(e) => song.doc.transact(() => updatePlan(song.doc, plan.id, { body: e.target.value }))}
                  onBlur={() => edit.close(view)}
                  // Курсор — у кінець: відкрили, щоб дописати.
                  onFocus={(e) => e.currentTarget.setSelectionRange(e.currentTarget.value.length, e.currentTarget.value.length)}
                  onKeyDown={(e) => (e.key === "Escape" || (e.key === "Enter" && (e.metaKey || e.ctrlKey))) && e.currentTarget.blur()}
                />
                <Swatches color={plan.color} onPick={(color) => edit.setColor(view, color)} onRemove={() => edit.remove(view)} />
              </div>
            ) : (
              // Клік — коментар і колір; протяг (пальцем — затримати й повести) — перенести задум (`SONG-121`).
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
            {edit && first && <Edge side="start" onPointerDown={(e) => edit.grab(e, view, "start")} />}
            {edit && last && <Edge side="end" onPointerDown={(e) => edit.grab(e, view, "end")} />}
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

/** Край задуму, за який тягнуть межу (`SONG-108`): під палець — ширший, і дотик на ньому не гортає смугу. */
function Edge({ side, onPointerDown }: { side: "start" | "end"; onPointerDown: (e: React.PointerEvent<HTMLElement>) => void }) {
  return (
    <span
      data-plan-edge={side}
      aria-hidden
      className={`absolute top-0 bottom-0 w-2 cursor-ew-resize touch-none pointer-coarse:w-5 ${side === "start" ? "-left-1 pointer-coarse:-left-2.5" : "-right-1 pointer-coarse:-right-2.5"}`}
      onPointerDown={onPointerDown}
    />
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
