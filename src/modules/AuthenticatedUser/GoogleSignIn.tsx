import { useState, type FormEvent, type ReactNode } from "react";
import { useDispatch } from "react-redux";
import { Loader2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

import { authErrorText, AuthError, clearPending, settleGoogle, type GoogleTicket, type PendingGoogle, type SignedIn } from "./googleAuth";

/** Літера «G» Google — як вимагають правила кнопки входу Google. */
function GoogleMark() {
  return (
    <svg viewBox="0 0 48 48" className="size-5 shrink-0" aria-hidden="true">
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </svg>
  );
}

export function GoogleButton({ busy, onClick, children = "Увійти через Google", className }: { busy?: boolean; onClick: () => void; children?: ReactNode; className?: string }) {
  return (
    <Button
      type="button"
      variant="outline"
      size="lg"
      className={cn("h-12 w-full max-w-xs gap-3 bg-white text-base text-[#1f1f1f]", className)}
      onClick={onClick}
      disabled={busy}
    >
      {busy ? <Loader2 className="size-5 animate-spin" /> : <GoogleMark />}
      {children}
    </Button>
  );
}

/**
 * Поки вхід чекає на Google (`ACC-28`): на iPhone з іконки Google відкрився в
 * окремому вікні, і після вибору акаунта воно показує код. Деінде Google
 * повертає просто сюди, і поле не знадобиться.
 */
export function GoogleCodeForm({
  pending,
  onSettled,
  onRestart,
}: {
  pending: PendingGoogle;
  onSettled: (outcome: SignedIn | "linked" | GoogleTicket) => void;
  /** Вхід скінчився нічим: знову кнопка Google, з поясненням чи без. */
  onRestart: (error?: string) => void;
}) {
  const dispatch = useDispatch();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (code.replace(/\D/g, "").length !== 6) {
      setError("Код — шість цифр.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      onSettled(await settleGoogle(dispatch, pending, code));
    } catch (err) {
      const again = err instanceof AuthError && ["bad-proof", "not-ready", "offline"].includes(err.code);
      if (again) setError(authErrorText(err));
      else onRestart(authErrorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="flex w-full max-w-xs flex-col items-center gap-3 text-center">
      <p className="text-sm text-muted-foreground">
        Оберіть акаунт у вікні Google. Якщо після цього там зʼявився шестизначний код — закрийте те вікно й введіть код тут.
      </p>
      <input
        aria-label="Код з вікна Google"
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={7}
        placeholder="000 000"
        value={code}
        onChange={(e) => setCode(e.target.value)}
        disabled={busy}
        className="h-12 w-full rounded-md border border-input bg-background text-center text-2xl tracking-[0.3em] tabular-nums shadow-xs"
      />
      {error && <p className="text-sm text-red-700">{error}</p>}
      <Button type="submit" size="lg" className="h-12 w-full text-base" disabled={busy}>
        {busy && <Loader2 className="size-5 animate-spin" />}
        Підтвердити
      </Button>
      <Button
        type="button"
        variant="link"
        className="text-muted-foreground underline"
        onClick={() => {
          clearPending();
          onRestart();
        }}
      >
        Почати заново
      </Button>
    </form>
  );
}
