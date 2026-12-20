/**
 * Картки приміток рядка, що спливають (`NOTE-56`): поки на екрані видно
 * підсвічений текст примітки, її картка, вийшовши за верх, прилипає до верху
 * аркуша.
 *
 *   ┌ місце карток ─────────┐  ← у потоці: рівно висота карток, текст під ними не стрибає
 *   │┌ рейка ──────────────┐│  ← absolute від верху карток до низу останнього
 *   ││ [картки] sticky     ││    підсвіченого рядка; картки — `position: sticky`
 *   ││                     ││    у ній, тож липнуть до верху, поки рейка на екрані
 *   │└─────────────────────┘│
 *
 * Прилипання робить CSS (`sticky`) — без JS на прокрутці. JS лише міряє межі
 * рейки й висоту карток, коли змінюється розмітка (`ResizeObserver`), і
 * дізнається, чи картка вже прилипла (`IntersectionObserver`) — заради тіні.
 * Кілька рейок, що перекриваються, ставлять картки одна під одною: зсув кожної
 * — сума висот карток рядків вище, чиї рейки її перекривають.
 */
import { useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";

/**
 * Звідки липнуть картки: сам верх вигляду. `sticky` рахує від внутрішнього
 * відступу коробки, що гортається, тож відступу згори в коробки Аркуша немає —
 * він у вмісті (`SheetEditor`).
 */
export const STICK_TOP = "var(--sheet-stick-top, 0px)";
const SHADOW = "0 6px 8px -6px rgba(63, 42, 6, 0.45)";

type Rail = { top: number; bottom: number; height: number };

/** Рейки одного аркуша — щоб картки рядків нижче ставали під картками вище. */
class Rails {
  private rails = new Map<number, Rail>();
  private listeners = new Set<() => void>();
  private version = 0;
  set(tl: number, rail: Rail | null) {
    const was = this.rails.get(tl);
    if (!rail && !was) return;
    if (rail && was && was.top === rail.top && was.bottom === rail.bottom && was.height === rail.height) return;
    if (rail) this.rails.set(tl, rail);
    else this.rails.delete(tl);
    this.version++;
    this.listeners.forEach((fn) => fn());
  }
  /** Скільки px над картками рядка `tl` займають прилиплі картки рядків вище. */
  offset(tl: number): number {
    const mine = this.rails.get(tl);
    if (!mine) return 0;
    let sum = 0;
    for (const [other, r] of this.rails) if (other < tl && r.bottom > mine.top) sum += r.height;
    return sum;
  }
  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => void this.listeners.delete(fn);
  };
  snapshot = () => this.version;
}

const byRoot = new WeakMap<Element, Rails>();
function railsOf(root: Element): Rails {
  let rails = byRoot.get(root);
  if (!rails) byRoot.set(root, (rails = new Rails()));
  return rails;
}
const NO_RAILS = new Rails();

/** Межі в px від верху аркуша — однакові, хоч би що й як гортали. */
const topIn = (el: Element, root: Element) => el.getBoundingClientRect().top - root.getBoundingClientRect().top;

type Props = {
  /** Рядок тексту моделі, над яким картки. */
  tl: number;
  /** Останній рядок тексту моделі, де ще є підсвітка карток цього рядка. */
  lastTl: number;
  children: ReactNode;
};

export function StickyCards({ tl, lastTl, children }: Props) {
  const place = useRef<HTMLDivElement>(null);
  const cards = useRef<HTMLDivElement>(null);
  const [cardsPx, setCardsPx] = useState(0);
  const [railPx, setRailPx] = useState(0);
  const [stuck, setStuck] = useState(false);
  const [root, setRoot] = useState<Element | null>(null);
  const rails = root ? railsOf(root) : NO_RAILS;
  useSyncExternalStore(rails.subscribe, rails.snapshot);

  // Межі рейки: від верху карток до ВЕРХУ останнього підсвіченого рядка, що зараз на екрані —
  // картка виїжджає, щойно до неї підходить цей рядок, і на нього не налазить (Герман 2026-12-20).
  useLayoutEffect(() => {
    const el = place.current;
    const editor = el?.closest("[data-slate-editor]");
    if (!el || !editor) return;
    setRoot(editor);
    const own = railsOf(editor);
    const measure = () => {
      const height = cards.current?.offsetHeight ?? 0;
      let last: Element | null = null;
      for (let t = lastTl; t >= tl && !last; t--) last = editor.querySelector(`[data-text-line="${t}"]`);
      const top = topIn(el, editor);
      const bottom = Math.max(top + height, last ? topIn(last, editor) : top + height);
      setCardsPx(height);
      setRailPx(bottom - top);
      own.set(tl, { top, bottom, height });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(editor);
    if (cards.current) observer.observe(cards.current);
    return () => {
      observer.disconnect();
      own.set(tl, null);
    };
  }, [tl, lastTl]);

  // Прилипла — коли верх місця карток уже пішов за верх аркуша (а рейка ще на екрані — інакше її не видно й так).
  const offset = rails.offset(tl);
  useLayoutEffect(() => {
    const el = place.current;
    if (!el) return;
    const top = (parseFloat(getComputedStyle(el).getPropertyValue("--sheet-stick-top")) || 0) + offset;
    const scroller = el.closest("[data-pane-box]");
    const observer = new IntersectionObserver(([e]) => setStuck(!e.isIntersecting && e.boundingClientRect.top < (e.rootBounds?.top ?? 0) + top), {
      root: scroller,
      rootMargin: `${-top}px 0px 0px 0px`,
      threshold: 0,
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [offset]);

  return (
    <div ref={place} data-note-cards="" className="relative" style={{ height: cardsPx }}>
      <div className="pointer-events-none absolute inset-x-0 top-0" style={{ height: railPx || undefined }}>
        <div
          ref={cards}
          data-note-stuck={stuck ? "" : undefined}
          className="pointer-events-auto sticky"
          style={{ top: `calc(${STICK_TOP} + ${offset}px)`, zIndex: 3, boxShadow: stuck ? SHADOW : undefined }}
        >
          {children}
        </div>
      </div>
    </div>
  );
}
