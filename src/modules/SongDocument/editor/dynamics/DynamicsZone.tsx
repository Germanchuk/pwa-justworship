/**
 * Смужки динаміки відрізка: ліворуч — загальна доріжка, праворуч — моя. На
 * телефоні притиснуті до краю екрана (виходять на поле `Container`, `p-2`),
 * на широкому — до краю колонки. Поки відкрита панель динаміки — веди по
 * смужці пальцем, щоб фарбувати.
 *
 * Смужка — це **час рядка, повернутий вертикально** (`SONG-119`): висота
 * рядка — його довжина, задум фарбує свою частину висоти. Задум, що
 * починається посеред рядка (поставлений на ПК), фарбує лише її. Клік по
 * задуму, поки не фарбуєш, показує підказку: крок динаміки й коментар.
 *
 * Динаміка — рядка пісні, а показується біля кожного його рядка тексту
 * (акорди й слова під ними): смужка ділиться між ними (кожна частина — свій
 * шматок висоти, разом — одна смужка).
 */
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { DYNAMICS_STEPS, DynamicsLayer, DynamicsStepKey, layout, lineKind, lineTicks, readMeta, stripeExtent, stripeOf, type PlanView } from "../../model";
import { STRIP_WIDTH, stripBackground } from "./look";
import { useEditorCtx } from "../context";

export function DynamicsZone({ ln }: { ln: number }) {
  const ctx = useEditorCtx();
  const at = layout(ctx.song)[ln];
  // Порожній рядок і примітка смужок не мають: мазок проходить повз них.
  if (!at || lineKind(at) !== "segment") return null;
  return (
    <>
      <Stripe ln={ln} layer={null} />
      {ctx.me && <Stripe ln={ln} layer={ctx.me} />}
    </>
  );
}

const EMPTY = "rgba(120, 95, 50, 0.07)";

type Slice = { offset: number; total: number };

/**
 * Частина смужки рядка в цій доріжці: зсув від верху всієї смужки рядка й
 * висота всієї (усі частини того самого боку рядка разом), у пікселях.
 *
 * Вимір іде в стан лише тоді, коли змінився, і готовим значенням. Колись тут
 * був `setSlice((prev) => … ? prev : { offset, total })`: коли в черзі стану
 * лишалось низькопріоритетне оновлення від `ResizeObserver`, React щоразу
 * перебудовував чергу від старої бази, перша функція давала НОВИЙ обʼєкт, і
 * ефект без залежностей крутив рендери до «Maximum update depth exceeded» —
 * так падав перехід із читання в правку, коли над рядком із динамікою стояла
 * картка примітки (2026-12-10).
 */
function useSlice(ref: RefObject<HTMLDivElement | null>, ln: number, side: string) {
  const [slice, setSlice] = useState<Slice | null>(null);
  const sent = useRef<Slice | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    // Частини смужки — у сусідніх рядках тексту того самого рядка пісні.
    const root = el.closest<HTMLElement>("[data-song-editor]");
    const partsOf = () => (root ? Array.from(root.querySelectorAll<HTMLElement>(`[data-dyn-line="${ln}"][data-dyn-side="${side}"]`)) : [el]);
    const measure = () => {
      const parts = partsOf();
      let offset = 0;
      let total = 0;
      parts.forEach((p) => {
        if (p === el) offset = total;
        total += p.getBoundingClientRect().height;
      });
      const last = sent.current;
      if (last && last.offset === offset && last.total === total) return;
      sent.current = { offset, total };
      setSlice(sent.current);
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    partsOf().forEach((p) => observer.observe(p));
    return () => observer.disconnect();
  });
  return slice;
}

type Piece = { from: number; to: number; color: DynamicsStepKey | null; view: PlanView | null };

function Stripe({ ln, layer }: { ln: number; layer: DynamicsLayer }) {
  const ctx = useEditorCtx();
  const ref = useRef<HTMLDivElement>(null);
  const side = layer === null ? "left" : "right";
  const slice = useSlice(ref, ln, side);
  const [open, setOpen] = useState<{ view: PlanView; y: number } | null>(null);
  // Підказку закриває будь-який дотик поза нею.
  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(null);
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [open]);

  const at = layout(ctx.song)[ln];
  const len = lineTicks(at.line, readMeta(ctx.song.doc).timeSignature);
  // Рядок без тактів — уся висота на його кінець (`SONG-134`): задум фарбує його цілим.
  const extent = stripeExtent(len);
  const preview = ctx.stroke?.preview(at.line, layer);
  const views = layer === null ? ctx.dynamics.shared : ctx.dynamics.mine;
  const pieces: Piece[] =
    preview === undefined
      ? stripeOf(views, ln, len).map((p) => ({ from: p.from, to: p.to, color: p.view.plan.color, view: p.view }))
      : preview
        ? [{ from: 0, to: extent, color: preview, view: null }]
        : [];
  if (!pieces.length && !ctx.stroke) return null;

  // Поки частину не виміряли — уся смужка в межах цієї доріжки.
  const box = ref.current?.getBoundingClientRect().height ?? 0;
  const { offset, total } = slice ?? { offset: 0, total: box };
  const y = (tick: number) => (tick / extent) * total - offset;
  return (
    <div
      ref={ref}
      contentEditable={false}
      data-dyn-line={ln}
      data-dyn-side={side}
      {...(ctx.stroke?.zoneProps(ln, layer) ?? {})}
      onMouseDown={(e) => e.preventDefault()}
      className={`absolute select-none top-0 bottom-0 ${side === "left" ? "-left-2 md:left-0" : "-right-2 md:right-0"}`}
      style={{
        width: STRIP_WIDTH,
        zIndex: open ? 30 : 1,
        background: ctx.stroke ? EMPTY : undefined,
        opacity: preview === undefined ? 1 : 0.75,
        touchAction: ctx.stroke ? "none" : undefined,
        cursor: ctx.stroke ? "crosshair" : undefined,
      }}
    >
      <div className="absolute inset-0 overflow-hidden">
        {pieces.map((p) => (
          <div
            key={`${p.from}:${p.view?.plan.id ?? "brush"}`}
            data-plan={p.view?.plan.id}
            className="absolute inset-x-0"
            style={{ top: y(p.from), height: y(p.to) - y(p.from), background: stripBackground(p.color), cursor: !ctx.stroke && p.view ? "pointer" : undefined }}
            onPointerDown={(e) => {
              if (ctx.stroke || !p.view) return;
              e.stopPropagation(); // інакше документ одразу закриє щойно відкриту підказку
              const top = ref.current?.getBoundingClientRect().top ?? 0;
              setOpen(open?.view.plan.id === p.view.plan.id ? null : { view: p.view, y: e.clientY - top });
            }}
          />
        ))}
      </div>
      {open && <PlanTip view={open.view} side={side} y={open.y} layer={layer} onClose={() => setOpen(null)} />}
    </div>
  );
}

/** Підказка задуму біля смужки: крок динаміки, коментар, хто написав (`SONG-119`). */
function PlanTip({ view, side, y, layer, onClose }: { view: PlanView; side: string; y: number; layer: DynamicsLayer; onClose: () => void }) {
  // Хто написав (`plan.author`) не показуємо — лише зберігаємо (`SONG-110`).
  const { color, body } = view.plan;
  const step = color ? DYNAMICS_STEPS.find((s) => s.key === color) : null;
  return (
    <div
      role="tooltip"
      className="absolute z-30 w-max max-w-[min(18rem,70vw)] rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs leading-snug text-stone-700 shadow-lg"
      style={{ top: Math.max(0, y - 12), ...(side === "left" ? { left: STRIP_WIDTH + 4 } : { right: STRIP_WIDTH + 4 }) }}
      onPointerDown={(e) => {
        e.stopPropagation();
        onClose();
      }}
    >
      <div className="flex items-center gap-1.5 font-semibold">
        <span className="inline-block size-2.5 shrink-0 rounded-full" style={{ background: stripBackground(color) }} />
        {step?.label ?? "Без динаміки"}
        <span className="font-normal text-stone-400">· {layer === null ? "загальна" : "моя"}</span>
      </div>
      {body && <div className="mt-0.5 whitespace-pre-wrap">{body}</div>}
    </div>
  );
}
