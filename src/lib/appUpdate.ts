/**
 * Оновлення застосунку: реєстрація service worker'а, стан «є нова версія» і
 * рішення, чи вмикати її примусово (`APP-22`, `APP-40`, `APP-41`).
 *
 * НАВІЩО ОКРЕМИЙ МОДУЛЬ, а не хук із `virtual:pwa-register/react`: реєстрація
 * має статись рівно один раз на життя вкладки. Хук би перереєстровував SW і
 * вішав нові таймери на кожен монтаж компонента, у якому він викликаний.
 * Тут же все — модульні синглтони, а React підписується через
 * `useSyncExternalStore` (див. `#hooks/useAppUpdate`).
 *
 * Режим `prompt` (`vite.config.ts`): новий SW чекає, поки користувач натисне
 * «Оновити». Мовчазного перезапуску немає й досі: примусовість — це банер на
 * весь екран без «пізніше», а не автоматичний reload.
 */
import { registerSW } from "virtual:pwa-register";

import { API_URL } from "#utils/serviceUrls";

/**
 * Як часто перепитуємо сервер про нову версію, поки застосунок відкритий.
 * Браузер сам перевіряє тільки при навігації, а встановлена PWA живе
 * тижнями без жодної — без цього таймера оновлення не приїде ніколи.
 */
const CHECK_INTERVAL_MS = 30 * 60 * 1000;

/** Скільки чекаємо відповіді бекенду, щоб назвати зв'язок надійним (`APP-22`). */
const PING_TIMEOUT_MS = 3000;

/**
 * `onNeedRefresh` приходить, коли новий SW уже встановлений, тобто всі
 * файли нової версії вже лежать у кеші: сам перезапуск мережі не потребує.
 */
let needRefresh = false;
/** Скільки змонтовано екранів, з яких грають (`APP-41`). */
let holds = 0;
/** Чи відповів бекенд на останню перевірку. Без мережі — завжди `false`. */
let connectionOk = false;
let pinging = false;

const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((listener) => listener());
}

const updateSW = registerSW({
  onNeedRefresh() {
    needRefresh = true;
    emit();
    void checkConnection();
  },
  onRegisteredSW(_swUrl, registration) {
    if (registration) watchForUpdates(registration);
  },
});

/**
 * Перевіряємо наявність нової версії тоді, коли це має сенс: застосунок
 * на екрані і є мережа. Три приводи — повернення до застосунку, поява
 * інтернету і таймер для довгих сесій. Ті самі приводи перевіряють і
 * зв'язок для вже знайденої версії.
 */
function watchForUpdates(registration: ServiceWorkerRegistration) {
  const check = () => {
    if (document.visibilityState !== "visible") return;
    if (!navigator.onLine) return;
    // Офлайн або мертвий сервер — `update()` реджектиться; це нормальний
    // стан на сцені, мовчки чекаємо наступного приводу.
    registration.update().catch(() => {});
    void checkConnection();
  };

  check();
  setInterval(check, CHECK_INTERVAL_MS);
  document.addEventListener("visibilitychange", check);
  window.addEventListener("online", check);
  window.addEventListener("offline", () => setConnectionOk(false));
}

function setConnectionOk(ok: boolean) {
  if (connectionOk === ok) return;
  connectionOk = ok;
  emit();
}

/**
 * Бекенд відповів за `PING_TIMEOUT_MS`. Саме бекенд, а не хостинг PWA:
 * після перезапуску застосунок ходить по дані туди.
 *
 * `/_health` лежить поза `/api/`, тож runtime-кеш SW (`api-cache`,
 * NetworkFirst) його не перехоплює: без мережі він віддав би старий 200
 * з кешу, і перевірка б збрехала.
 */
async function pingServer(): Promise<boolean> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), PING_TIMEOUT_MS);
  try {
    const response = await fetch(`${API_URL}/_health`, {
      cache: "no-store",
      signal: controller.signal,
    });
    return response.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

/** Перевіряємо зв'язок лише тоді, коли від відповіді щось залежить. */
async function checkConnection() {
  if (!needRefresh || holds > 0 || pinging) return;
  if (document.visibilityState !== "visible") return;
  if (!navigator.onLine) {
    setConnectionOk(false);
    return;
  }
  pinging = true;
  const ok = await pingServer();
  pinging = false;
  setConnectionOk(ok);
}

export function subscribeToAppUpdate(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getNeedRefresh(): boolean {
  return needRefresh;
}

/**
 * Нова версія є, зв'язок надійний і ніхто не грає — банер на весь екран
 * без «пізніше» (`APP-22`). Інакше лишається малий банер (`APP-40`).
 */
export function getUpdateForced(): boolean {
  return needRefresh && holds === 0 && connectionOk;
}

/** Хтось зараз грає (`APP-41`): повноекранне чекає — і привʼязка Google теж (`ACC-25`). */
export function getPlayHeld(): boolean {
  return holds > 0;
}

/**
 * Екран, з якого грають, відкладає примусове оновлення, поки змонтований
 * (`APP-41`). Повертає функцію, що знімає утримання.
 */
export function holdAppUpdate(): () => void {
  holds += 1;
  emit();
  return () => {
    holds -= 1;
    // Відповідь сервера, отримана до входу в пісню, на виході вже нічого не
    // гарантує: перевіряємо заново, а до відповіді банер не показуємо.
    connectionOk = false;
    emit();
    void checkConnection();
  };
}

/** Віддає керування новому SW і перезавантажує сторінку. */
export async function applyAppUpdate(): Promise<void> {
  // Перший запуск: сторінкою не керує жоден SW, тож новий активується одразу,
  // а `updateSW` чекав би, поки він перебере керування, — чого не буде ніколи.
  // Звичайне перезавантаження вже йде через новий SW.
  if (!navigator.serviceWorker?.controller) {
    window.location.reload();
    return;
  }
  return updateSW(true);
}
