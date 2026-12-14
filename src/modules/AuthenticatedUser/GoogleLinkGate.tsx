import { useState, useSyncExternalStore } from "react";
import { useSelector } from "react-redux";
import { useLocation } from "react-router-dom";
import { LinkIcon } from "@heroicons/react/24/outline";

import { getPlayHeld, subscribeToAppUpdate } from "@/lib/appUpdate";

import { GoogleButton, GoogleCodeForm } from "./GoogleSignIn";
import { authErrorText, goToGoogle, readPending, type PendingGoogle } from "./googleAuth";

function subscribeToOnline(listener: () => void) {
  window.addEventListener("online", listener);
  window.addEventListener("offline", listener);
  return () => {
    window.removeEventListener("online", listener);
    window.removeEventListener("offline", listener);
  };
}

/**
 * «Привʼяжіть Google» (`ACC-25`): акаунт без Google бачить його на весь екран
 * і закрити не може. Пісню, зібрання й хост звуку не перериває — чекає, як
 * оновлення (`APP-41`); без звʼязку не показується. Оновлення лежить вище.
 */
export function GoogleLinkGate() {
  const hasGoogle = useSelector((state: { user?: { hasGoogle?: boolean } }) => state.user?.hasGoogle);
  const held = useSyncExternalStore(subscribeToAppUpdate, getPlayHeld);
  const online = useSyncExternalStore(subscribeToOnline, () => navigator.onLine);
  const location = useLocation();
  const [pending, setPending] = useState<PendingGoogle | null>(() => {
    const p = readPending();
    return p?.mode === "link" ? p : null;
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // `undefined` — сервер ще не відповів (чи старий сервер без Google): не заважаємо.
  if (hasGoogle !== false || held || !online) return null;

  async function link() {
    setBusy(true);
    setError(null);
    try {
      setPending(await goToGoogle("link", location.pathname + location.search));
    } catch (err) {
      setError(authErrorText(err));
    } finally {
      // Сторінка може лишитись (Google поверх застосунку на iPhone).
      setBusy(false);
    }
  }

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="google-link-title"
      className="fixed inset-0 z-[90] flex touch-none flex-col items-center justify-center gap-6 overflow-y-auto bg-[#f8f5eb] px-8 pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] text-center text-foreground"
    >
      <span className="flex size-20 items-center justify-center rounded-2xl border border-border/70 bg-accent/50 text-foreground/70">
        <LinkIcon className="size-10" />
      </span>
      <div className="flex max-w-sm flex-col gap-2">
        <h2 id="google-link-title" className="text-2xl font-bold tracking-tight">
          Привʼяжіть Google
        </h2>
        <p className="text-muted-foreground">
          Далі в Just Worship входять лише через Google — без пароля. Примітки, капо й доріжки лишаються з вами, а
          гурт бачитиме вас під іменем з Google.
        </p>
      </div>
      {error && <p className="max-w-xs text-sm text-red-700">{error}</p>}
      {pending ? (
        <GoogleCodeForm
          pending={pending}
          onSettled={() => setPending(null)}
          onRestart={(message) => {
            setPending(null);
            setBusy(false);
            setError(message ?? null);
          }}
        />
      ) : (
        <GoogleButton busy={busy} onClick={link}>
          Привʼязати Google
        </GoogleButton>
      )}
    </div>
  );
}
