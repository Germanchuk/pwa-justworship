/**
 * Доріжки смуги під акордами й словами (`SONG-111`, ADR-0022): блоки в часі
 * рядка, під тактами решти доріжок (та сама геометрія, що в таймлайну й
 * кроків). Загальна доріжка — задуми: колір блоку — крок динаміки (без кроку —
 * лише коментар). Доріжка учасника — примітки йому: колір — примітки
 * (підсвітка чи закреслення), у полі — ще й «хто бачить». Текст — на початку
 * блоку. Блок, що тягнеться крізь рядки, — один через їхні колонки (Герман
 * 2026-12-08), а не шматок у кожному.
 *
 * Ряд рядка (`PlanRow`) — лише тло доріжки: клік по ньому — новий задум, і за
 * ним правка знаходить місце під курсором. Блоки (`PlanBlock`) лежать над рядами.
 *
 * Правка — у горизонтальному редакторі, на ПК мишею й лежачи пальцем
 * (`SONG-106`…`SONG-110`, `SONG-120`, `usePlanEdit`): клік по порожньому —
 * новий задум, краї тягнуться, клік по тексту — текст, колір і «видалити».
 * Без `edit` — лише показ (перегляд без права правити).
 */
import { PlusIcon, XMarkIcon } from "@heroicons/react/24/outline";
import type { CSSProperties } from "react";
import { cardBorder, COMMENT_PALETTE, highlightBg, isStrike, STRIKE_COLOR, STRIKE_INK } from "#modules/SingleSong/components/SlateLyricsPlayground/comments/colors";
import { useBandMembers, useNameOf } from "#modules/SingleSong/components/SlateLyricsPlayground/comments/useBandMembers";
import { DYNAMICS_STEPS, SILENCE, type DynamicsLayer, type DynamicsStepKey, type Line, type Song } from "../../model";
import { blockLook } from "../dynamics/look";
import { STRIKE_SWATCH_STYLE, StrikeGlyph } from "../StrikeGlyph";
import { GHOST_ID, layerKey, PLAN_ROW_PX, planGeometry, type LaneBlock, type PlanActions, type PlanSpan } from "./planGeometry";

export type RowProps = {
  layer: DynamicsLayer;
  ln: number;
  line: Line;
  timeSignature: string;
  zoom: number | undefined;
  /** Розмір кроку (`stepSize`). */
  stepPx: number;
  edit: PlanActions | undefined;
};

/** Тло доріжки динаміки `layer` у рядку `ln`: клік по порожньому — новий задум; за ним правка міряє місце під курсором. */
export function PlanRow({ layer, ln, line, timeSignature, zoom, stepPx, edit }: RowProps) {
  return (
    <div
      data-plan-row=""
      data-ln={ln}
      data-layer={layerKey(layer)}
      style={{ width: planGeometry(line, timeSignature, zoom, stepPx).width, height: PLAN_ROW_PX + 4, cursor: edit ? "copy" : undefined }}
      onPointerDown={(e) => e.target === e.currentTarget && edit?.create(e, ln, layer)}
    />
  );
}

export type BlockProps = {
  song: Song;
  view: LaneBlock;
  /** Задум переносять — він «піднятий» і їде над сусідами. */
  moving: boolean;
  span: PlanSpan;
  /** Ряд сітки смуги — доріжка динаміки. */
  row: number;
  /** Ширина поля доріжок зліва (`STRIP_GUTTER`): текст задуму, що почався лівіше екрана, стоїть одразу за ним. */
  gutter: number;
  edit: PlanActions | undefined;
  /** Поле коментаря цього задуму відкрите. */
  editing: boolean;
  /** Задум виділений (`SONG-122`). */
  selected: boolean;
};

/**
 * Місце блоку на сітці. В одному рядку — від `xs` завширшки до `xe`; крізь
 * рядки — колонки `a…b-1` і ще `xe` у колонку `b` (від'ємний відступ
 * розтягує); `xe` = `null` — колонку `b` до кінця (мертва зона). `contain` і
 * `min-w-0` — блок, як і текст рядків, колонок не розширює (`NO_GROW` у `Strip`).
 */
const spanStyle = ({ a, b, xs, xe }: PlanSpan, row: number): CSSProperties => ({
  ...(xe === null
    ? { gridColumn: `${a + 2} / ${b + 3}` }
    : a === b
      ? { gridColumn: a + 2, justifySelf: "start", width: Math.max(6, xe - xs) }
      : { gridColumn: `${a + 2} / ${b + 2}`, marginRight: -xe }),
  gridRow: row,
  marginLeft: xs,
  alignSelf: "start",
  marginTop: 2,
  height: PLAN_ROW_PX - 3,
  contain: "inline-size",
});

/** Обвідка виділеного задуму — зсередини, тінню: не зсуває текст, як зсунула б рамка, і задум упритул її не перекриє. */
const SELECTED_RING = "inset 0 0 0 2px #44403c";

/** Блок примітки: її підсвітка, рамка — її колір; закреслення — косі риски. */
function noteLook(color: string): CSSProperties {
  if (isStrike(color)) return { background: `repeating-linear-gradient(135deg, ${STRIKE_INK}33 0 2px, transparent 2px 7px), #f3f4f6`, borderColor: STRIKE_INK };
  return { background: `linear-gradient(${highlightBg(color)}, ${highlightBg(color)}), #fffdf6`, borderColor: cardBorder(color) };
}

/** Задум чи примітка на доріжці — один блок від початку до кінця, крізь рядки. */
export function PlanBlock({ view, moving, span, row, gutter, edit, editing, selected }: BlockProps) {
  const { plan, note } = view;
  const place = spanStyle(span, row);
  if (plan.id === GHOST_ID)
    // Де ляже новий задум (`SONG-107`): пунктирний контур; клік по ньому — поставити.
    return (
      <div
        data-plan-ghost=""
        data-layer={layerKey(plan.layer)}
        aria-label={plan.layer === null ? "Додати задум тут" : "Додати примітку тут"}
        className="relative flex min-w-0 cursor-pointer items-center justify-center rounded border-2 border-dashed border-stone-500 bg-white/50 text-stone-500 hover:bg-white/80"
        style={place}
        onPointerDown={(e) => edit?.add(e)}
      >
        <PlusIcon className="size-5" />
      </div>
    );
  return (
    <div
      data-plan-id={plan.id}
      data-layer={layerKey(plan.layer)}
      data-selected={selected ? "" : undefined}
      title={plan.body || undefined}
      className={`group relative flex min-w-0 items-start rounded border text-xs text-stone-800 ${moving ? "shadow-lg" : ""}`}
      style={{ ...place, ...(note ? noteLook(note.note.color) : blockLook(plan.color)), ...(selected && { boxShadow: SELECTED_RING }) }}
    >
      {editing && edit ? (
        // Поле — сам блок: того ж розміру (і коли блок міняється) і прозоре, текст на тому ж місці, що й на блоці (`SONG-109`).
        <div className="absolute inset-0 z-[6]">
          {/* Коментар багаторядковий: Enter — новий рядок; закрити — Esc, Ctrl/⌘ + Enter чи клік поза полем. */}
          <textarea
            autoFocus
            aria-label={note ? "Примітка" : "Коментар"}
            placeholder={note ? "Примітка…" : "Що граю тут…"}
            className="block size-full resize-none border-0 bg-transparent text-base leading-tight text-stone-800 outline-none placeholder:text-stone-500/70"
            // Текст — рівно там, де текст на блоці (нижче), щоб при відкритті не зсувався: 3px згори й 5px зліва; ширина
            // тексту — `min(блок, 238px)` мінус 10px відступів, решту ширини поля забирає правий відступ.
            style={{ padding: "3px max(5px, calc(100% - 233px)) 0 5px", fontFamily: "Pangolin, cursive" }}
            value={plan.body}
            onChange={(e) => edit.setBody(view, e.target.value)}
            onBlur={() => edit.close(view)}
            // Курсор — у кінець: відкрили, щоб дописати.
            onFocus={(e) => e.currentTarget.setSelectionRange(e.currentTarget.value.length, e.currentTarget.value.length)}
            onKeyDown={(e) => (e.key === "Escape" || (e.key === "Enter" && (e.metaKey || e.ctrlKey))) && e.currentTarget.blur()}
          />
          <div className="absolute left-0 top-full mt-1">
            {note ? (
              <NoteBar
                color={note.note.color}
                visibleFor={note.note.visibleFor}
                lane={plan.layer!}
                onPatch={(patch) => edit.setNote(view, patch)}
                onRemove={() => edit.remove(view)}
              />
            ) : (
              <Swatches color={plan.color} onPick={(color) => edit.setColor(view, color)} onRemove={() => edit.remove(view)} />
            )}
          </div>
        </div>
      ) : (
        // Клік — виділити, по виділеному — коментар і колір (`SONG-122`); протяг (пальцем — затримати й повести) — перенести задум (`SONG-121`).
        <span
          className="min-w-0 flex-1 self-stretch select-none"
          style={{ cursor: edit ? "grab" : undefined }}
          onPointerDown={(e) => edit?.move(e, view)}
          onClick={() => edit?.open(plan.id)}
        >
          {plan.body && (
            // Текст пливе за людиною вздовж задуму, поки задум на екрані, як напис структурної примітки (`SONG-111`).
            <span
              className="sticky line-clamp-3 w-max whitespace-pre-wrap break-words text-base leading-tight text-stone-800"
              style={{ left: gutter, maxWidth: "min(100%, 238px)", padding: "3px 5px 0", fontFamily: "Pangolin, cursive" }}
            >
              {plan.body}
            </span>
          )}
        </span>
      )}
      {edit && !editing && (
        <button
          type="button"
          aria-label={note ? "Прибрати примітку з цієї доріжки" : "Видалити задум"}
          title={note ? "Прибрати з цієї доріжки" : undefined}
          className="mr-0.5 mt-1 hidden shrink-0 rounded hover:bg-white/70 group-hover:block"
          onClick={() => edit.remove(view)}
        >
          <XMarkIcon className="size-3.5" />
        </button>
      )}
      {edit && selected && <Edge side="start" onPointerDown={(e) => edit.grab(e, view, "start")} />}
      {edit && selected && <Edge side="end" onPointerDown={(e) => edit.grab(e, view, "end")} />}
    </div>
  );
}

/**
 * Кроки динаміки й «без кольору» — під полем коментаря; фокус лишається в полі (`SONG-109`). Пальцем
 * браузер після дотику шле ще й мишачий `mousedown`, який `preventDefault` на `pointerdown` не скасовує:
 * він забрав би фокус у поля, поле закрилося б разом із кольорами ще до кліку — тож і його скасовуємо.
 * Під палець кружечки більші.
 */
function Swatches({ color, onPick, onRemove }: { color: DynamicsStepKey | null; onPick: (color: DynamicsStepKey | null) => void; onRemove: () => void }) {
  const ring = (on: boolean) => (on ? "ring-2 ring-offset-1 ring-stone-700" : "");
  const size = "size-7 pointer-coarse:size-10";
  return (
    <div
      role="toolbar"
      aria-label="Динаміка задуму"
      className="flex w-max items-center gap-1.5 rounded-lg border border-stone-200 bg-white p-1.5 shadow pointer-coarse:gap-2"
      onPointerDown={(e) => e.preventDefault()}
      onMouseDown={(e) => e.preventDefault()}
    >
      {DYNAMICS_STEPS.map((step) => (
        <button
          key={step.key}
          type="button"
          title={step.label}
          aria-label={step.label}
          aria-pressed={color === step.key}
          onClick={() => onPick(step.key)}
          className={`flex ${size} shrink-0 items-center justify-center rounded-full ${ring(color === step.key)}`}
          style={step.key === SILENCE ? STRIKE_SWATCH_STYLE : { background: step.color }}
        >
          {step.key === SILENCE && <StrikeGlyph />}
        </button>
      ))}
      <button
        type="button"
        aria-pressed={color === null}
        onClick={() => onPick(null)}
        className={`h-7 shrink-0 rounded-full border border-stone-300 px-2 text-xs pointer-coarse:h-10 pointer-coarse:px-3 ${ring(color === null)}`}
      >
        без кольору
      </button>
      {/* Пальцем хрестика на блоці не видно (він — під наведенням миші), тож видалити — і тут. */}
      <button
        type="button"
        aria-label="Видалити задум"
        title="Видалити задум"
        onClick={onRemove}
        className={`flex ${size} shrink-0 items-center justify-center rounded text-stone-500 hover:bg-stone-100 hover:text-red-600`}
      >
        <XMarkIcon className="size-5" />
      </button>
    </div>
  );
}

/**
 * Колір і адресати примітки — під полем, як кроки під полем задуму; фокус
 * лишається в полі. Адресати — перемикачами: галочка ставить блок і на
 * доріжку людини, зняли — зникає з її доріжки; останнього не зняти (для цього
 * хрестик). Учасники гурту й ті, кому вже адресовано, хоч і поза гуртом.
 */
function NoteBar({ color, visibleFor, lane, onPatch, onRemove }: { color: string; visibleFor: string[]; lane: string; onPatch: (patch: { color?: string; visibleFor?: string[] }) => void; onRemove: () => void }) {
  const nameOf = useNameOf();
  const members = useBandMembers().flatMap((m) => (m.username ? [m.username] : []));
  const people = [...new Set([...members, ...visibleFor])];
  const ring = (on: boolean) => (on ? "ring-2 ring-offset-1 ring-stone-700" : "");
  const size = "size-7 pointer-coarse:size-10";
  const toggle = (nick: string) => {
    const on = visibleFor.includes(nick);
    if (on && visibleFor.length === 1) return;
    onPatch({ visibleFor: on ? visibleFor.filter((n) => n !== nick) : [...visibleFor, nick] });
  };
  return (
    <div
      role="toolbar"
      aria-label="Примітка"
      className="flex w-max max-w-[min(32rem,90vw)] flex-col gap-1.5 rounded-lg border border-stone-200 bg-white p-1.5 shadow"
      onPointerDown={(e) => e.preventDefault()}
      onMouseDown={(e) => e.preventDefault()}
    >
      <div className="flex items-center gap-1.5 pointer-coarse:gap-2">
        {COMMENT_PALETTE.map((c) => (
          <button
            key={c.name}
            type="button"
            aria-label={c.name}
            aria-pressed={color === c.hex}
            onClick={() => onPatch({ color: c.hex })}
            className={`${size} shrink-0 rounded-full ${ring(color === c.hex)}`}
            style={{ background: c.hex }}
          />
        ))}
        <button
          type="button"
          title="Закреслити"
          aria-label="Закреслити"
          aria-pressed={isStrike(color)}
          onClick={() => onPatch({ color: STRIKE_COLOR })}
          className={`flex ${size} shrink-0 items-center justify-center rounded-full ${ring(isStrike(color))}`}
          style={STRIKE_SWATCH_STYLE}
        >
          <StrikeGlyph />
        </button>
        <button
          type="button"
          aria-label={`Прибрати примітку з доріжки ${nameOf(lane)}`}
          title={`Прибрати з доріжки ${nameOf(lane)}`}
          onClick={onRemove}
          className={`flex ${size} shrink-0 items-center justify-center rounded text-stone-500 hover:bg-stone-100 hover:text-red-600`}
        >
          <XMarkIcon className="size-5" />
        </button>
      </div>
      <div className="flex flex-wrap items-center gap-1 text-xs" aria-label="Хто бачить">
        <span className="text-stone-500">Хто бачить:</span>
        {people.map((nick) => {
          const on = visibleFor.includes(nick);
          return (
            <button
              key={nick}
              type="button"
              aria-pressed={on}
              onClick={() => toggle(nick)}
              className={`rounded-full border px-2 py-0.5 pointer-coarse:py-1.5 ${on ? "border-stone-700 bg-stone-700 text-white" : "border-stone-300 text-stone-600 hover:bg-stone-50"}`}
            >
              {nameOf(nick)}
            </button>
          );
        })}
      </div>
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

