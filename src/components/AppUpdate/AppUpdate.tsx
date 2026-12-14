import { useState } from "react";
import { ArrowPathIcon, SparklesIcon, XMarkIcon } from "@heroicons/react/24/outline";

import { Button } from "@/components/ui/button";
import { APP_VERSION } from "#constants/changelog";
import { useAppUpdate, useWhatsNew } from "#hooks/useAppUpdate";
import { hardResetApp } from "@/lib/hardReset";

/**
 * Скільки чекаємо перезапуску після «Оновити». Якщо сторінка досі тут,
 * новий SW так і не перебрав керування — показуємо аварійний вихід.
 */
const UPDATE_TIMEOUT_MS = 10_000;

/** «Оновити»: стан кнопки і що робити, якщо перезапуск не стався. */
function useUpdateAction() {
  const { applyUpdate } = useAppUpdate();
  const [updating, setUpdating] = useState(false);
  const [failed, setFailed] = useState(false);

  async function update() {
    setUpdating(true);
    setFailed(false);
    try {
      // Перемикає SW і сама перезавантажує сторінку — стан «updating»
      // живе рівно до перезавантаження.
      await applyUpdate();
      setTimeout(() => {
        setUpdating(false);
        setFailed(true);
      }, UPDATE_TIMEOUT_MS);
    } catch (e) {
      console.error("App update failed", e);
      setUpdating(false);
      setFailed(true);
    }
  }

  return { updating, failed, update };
}

/**
 * Малий банер «Є нова версія» на головному екрані й у «Налаштуваннях».
 * Лишається там, де оновлення не примусове: без надійного зв'язку
 * (`APP-40`). Коли зв'язок є, його накриває `ForcedUpdateScreen`.
 */
export function UpdateBanner() {
  const { needRefresh } = useAppUpdate();
  const { updating, update } = useUpdateAction();

  if (!needRefresh) return null;

  return (
    <div className="mb-3 flex items-center gap-3 rounded-xl border border-foreground/20 bg-accent/50 p-3 shadow-xs">
      <span className="flex size-10 shrink-0 items-center justify-center rounded-md border border-border/70 bg-background/60 text-foreground/70">
        <SparklesIcon className="size-5" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold leading-tight">Є нова версія</p>
        <p className="text-sm text-muted-foreground">
          Оновлення вже завантажене — застосунок перезапуститься.
        </p>
      </div>
      <Button size="sm" onClick={update} disabled={updating}>
        <ArrowPathIcon className={updating ? "size-4 animate-spin" : "size-4"} />
        {updating ? "Оновлюю…" : "Оновити"}
      </Button>
    </div>
  );
}

/**
 * Примусове оновлення (`APP-22`): банер на весь екран поверх будь-якого
 * екрана, крім тих, з яких грають (`APP-41`). Закрити не можна — лише
 * оновитись. `touch-none` — щоб на iOS не прокручувалась сторінка під ним.
 */
export function ForcedUpdateScreen() {
  const { forced } = useAppUpdate();
  const { updating, failed, update } = useUpdateAction();
  const [resetting, setResetting] = useState(false);

  if (!forced) return null;

  async function reset() {
    setResetting(true);
    try {
      await hardResetApp();
    } catch (e) {
      console.error("Hard reset failed", e);
      setResetting(false);
    }
  }

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="forced-update-title"
      aria-describedby="forced-update-text"
      className="fixed inset-0 z-[100] flex touch-none flex-col items-center justify-center gap-6 bg-[#f8f5eb] px-8 pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] text-center text-foreground"
    >
      <span className="flex size-20 items-center justify-center rounded-2xl border border-border/70 bg-accent/50 text-foreground/70">
        <SparklesIcon className="size-10" />
      </span>
      <div className="flex max-w-sm flex-col gap-2">
        <h2 id="forced-update-title" className="text-2xl font-bold tracking-tight">
          Є нова версія
        </h2>
        <p id="forced-update-text" className="text-muted-foreground">
          {failed
            ? "Не вдалося перезапустити застосунок. Скинь кеш — він завантажить нову версію з сервера. З акаунта не вийде."
            : "Оновлення вже завантажене. Застосунок перезапуститься за кілька секунд."}
        </p>
      </div>
      {failed ? (
        <Button size="lg" className="h-12 w-full max-w-xs text-base" onClick={reset} disabled={resetting}>
          <ArrowPathIcon className={resetting ? "size-5 animate-spin" : "size-5"} />
          {resetting ? "Скидаю…" : "Скинути кеш і перезавантажити"}
        </Button>
      ) : (
        <Button size="lg" className="h-12 w-full max-w-xs text-base" onClick={update} disabled={updating} autoFocus>
          <ArrowPathIcon className={updating ? "size-5 animate-spin" : "size-5"} />
          {updating ? "Оновлюю…" : "Оновити"}
        </Button>
      )}
    </div>
  );
}

/**
 * «Що нового» після оновлення: список змін усіх версій, що вийшли з
 * моменту, коли користувач востаннє відкривав застосунок.
 */
export function WhatsNewCard() {
  const { entries, dismiss } = useWhatsNew();

  if (entries.length === 0) return null;

  return (
    <div className="mb-3 rounded-xl border border-border bg-background/60 p-3 shadow-xs">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold leading-tight">
            Оновлено до версії {APP_VERSION}
          </p>
          <ul className="mt-2 flex list-disc flex-col gap-1 ps-5 text-sm text-muted-foreground">
            {entries.flatMap((entry) =>
              entry.changes.map((change) => (
                <li key={`${entry.version}-${change}`}>{change}</li>
              )),
            )}
          </ul>
        </div>
        <button
          type="button"
          onClick={dismiss}
          aria-label="Сховати"
          className="rounded-md p-1 text-foreground/50 transition-colors hover:bg-accent hover:text-foreground"
        >
          <XMarkIcon className="size-5" />
        </button>
      </div>
    </div>
  );
}
