import React, { useEffect, useState } from "react";
import { track } from "@/lib/telemetry";
import { KeyIcon, AtSymbolIcon } from "@heroicons/react/24/outline";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useDispatch } from "react-redux";
import { Loader2 } from "lucide-react";

import { loginUser } from "#layout/api";
import { setUser } from "#modules/AuthenticatedUser/userSlice";
import { clearSession } from "#modules/AuthenticatedUser/clearSession";
import { GoogleButton, GoogleCodeForm } from "#modules/AuthenticatedUser/GoogleSignIn";
import {
  authErrorText,
  goToGoogle,
  linkGoogle,
  readPending,
  registerWithGoogle,
  type GoogleTicket,
  type PendingGoogle,
} from "#modules/AuthenticatedUser/googleAuth";
import { getInvite, keptInvite, landingPath, type InviteInfo } from "#modules/Band/inviteLink";
import { Button } from "@/components/ui/button";

/** Що приносить сюди `/auth/google`: незнайомий Google чи відмова. */
export type LoginState = { ticket?: GoogleTicket; error?: string } | null;

/**
 * Вхід (`ACC-7`): кнопка Google, під нею дрібно — старий вхід нікнеймом для
 * акаунтів, ще не привʼязаних до Google. Незнайомий Google — два шляхи
 * (`ACC-24`).
 */
export default function Login() {
  const location = useLocation();
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const state = location.state as LoginState;

  const [ticket, setTicket] = useState<GoogleTicket | null>(state?.ticket ?? null);
  const [pending, setPending] = useState<PendingGoogle | null>(() => {
    const p = readPending();
    return p?.mode === "login" ? p : null;
  });
  const [error, setError] = useState<string | null>(state?.error ?? null);
  const [withPassword, setWithPassword] = useState(false);
  const [busy, setBusy] = useState(false);

  // Відкритий вхід завершує поточну сесію (`ACC-10`).
  useEffect(() => {
    localStorage.removeItem("authToken");
  }, []);

  const enter = (to = landingPath()) => navigate(to, { replace: true });

  async function google() {
    setBusy(true);
    setError(null);
    try {
      setPending(await goToGoogle("login"));
    } catch (err) {
      setError(authErrorText(err));
    } finally {
      // На iPhone з іконки Google відкривається поверх застосунку, і ця
      // сторінка лишається: її кнопки мають знову працювати.
      setBusy(false);
    }
  }

  async function firstTime() {
    if (!ticket) return;
    setBusy(true);
    setError(null);
    try {
      enter((await registerWithGoogle(dispatch, ticket.ticket)).to);
    } catch (err) {
      setTicket(null);
      setError(authErrorText(err));
      setBusy(false);
    }
  }

  if (ticket && !withPassword) {
    return (
      <Screen>
        <div className="flex max-w-xs flex-col gap-2 text-center">
          <p className="text-lg font-semibold">{ticket.name ? `${ticket.name}, вітаємо!` : "Вітаємо!"}</p>
          <p className="text-sm text-muted-foreground">Цього Google-акаунта в Just Worship ще немає.</p>
        </div>
        {error && <p className="max-w-xs text-center text-sm text-red-700">{error}</p>}
        <div className="flex w-full max-w-xs flex-col gap-3">
          <Button size="lg" className="h-12 text-base" onClick={firstTime} disabled={busy}>
            {busy && <Loader2 className="size-5 animate-spin" />}
            Я тут уперше
          </Button>
          <Button size="lg" variant="outline" className="h-12 text-base" onClick={() => setWithPassword(true)} disabled={busy}>
            У мене вже є акаунт
          </Button>
          <Button variant="link" className="text-muted-foreground underline" onClick={() => setTicket(null)} disabled={busy}>
            Інший Google-акаунт
          </Button>
        </div>
      </Screen>
    );
  }

  return (
    <Screen>
      {!ticket && <InvitedTo />}
      {error && <p className="max-w-xs text-center text-sm text-red-700">{error}</p>}
      {ticket ? (
        <p className="max-w-xs text-center text-sm text-muted-foreground">
          Увійдіть старим нікнеймом і паролем — і Google привʼяжеться до цього акаунта.
        </p>
      ) : pending ? (
        <GoogleCodeForm
          pending={pending}
          onSettled={(outcome) => {
            if (outcome !== "linked" && "ticket" in outcome) {
              setPending(null);
              setTicket(outcome);
            } else enter(outcome === "linked" ? undefined : outcome.to);
          }}
          onRestart={(message) => {
            setPending(null);
            setBusy(false);
            setError(message ?? null);
          }}
        />
      ) : (
        <GoogleButton busy={busy} onClick={google} />
      )}

      {withPassword || ticket ? (
        <PasswordForm
          onSignedIn={async () => {
            if (ticket) {
              try {
                await linkGoogle(dispatch, ticket.ticket);
              } catch (err) {
                // Уже в застосунку: екран привʼязки запропонує ще раз (`ACC-25`).
                console.error("Google link after password login failed", err);
              }
            }
            enter();
          }}
        />
      ) : (
        !pending && (
          <Button variant="link" className="text-sm text-muted-foreground underline" onClick={() => setWithPassword(true)}>
            Увійти нікнеймом і паролем
          </Button>
        )
      )}
      {ticket && (
        <Button variant="link" className="text-muted-foreground underline" onClick={() => setWithPassword(false)}>
          Назад
        </Button>
      )}

      <Link to="/privacy" className="mt-6 text-xs text-muted-foreground underline">
        Конфіденційність
      </Link>
    </Screen>
  );
}

/** Сюди привело запрошення (`BAND-54`): куди кличуть і що входити треба через Google. */
function InvitedTo() {
  const [invite, setInvite] = useState<InviteInfo | null>(null);
  useEffect(() => {
    const token = keptInvite();
    if (token) getInvite(token).then(setInvite, () => {});
  }, []);
  if (!invite) return null;
  return (
    <div className="flex max-w-xs flex-col gap-2 text-center">
      <p className="text-lg font-semibold">
        {invite.name}, вас запрошено в гурт «{invite.band.name}»
      </p>
      <p className="text-sm text-muted-foreground">Увійдіть через Google — і ви в складі.</p>
    </div>
  );
}

function Screen({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-y-6 px-6 py-10">
      <h1 className="text-3xl font-extrabold font-['Unbounded']">Just Worship</h1>
      {children}
    </div>
  );
}

/** Старий вхід — лише для акаунтів без Google (`ACC-26`). */
function PasswordForm({ onSignedIn }: { onSignedIn: () => Promise<void> }) {
  const dispatch = useDispatch();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!username || !password) {
      setError("Введіть нікнейм і пароль.");
      return;
    }
    setBusy(true);
    setError(null);
    clearSession(dispatch)
      .then(() => loginUser({ username, password }))
      .then(async (data) => {
        localStorage.setItem("authToken", data.jwt);
        dispatch(setUser(data.user));
        track("signed_in", { method: "password" });
        await onSignedIn();
      })
      .catch((err) => {
        setError(authErrorText(err));
        setBusy(false);
      });
  }

  const field = "flex h-9 w-full items-center gap-2 rounded-md border border-input bg-background px-3 py-1 text-sm shadow-xs";
  return (
    <form className="flex w-full max-w-xs flex-col items-center gap-y-3" onSubmit={submit}>
      <label className={field}>
        <AtSymbolIcon className="size-5 text-current" />
        <input
          className="grow"
          type="text"
          autoCapitalize="none"
          placeholder="нікнейм"
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          disabled={busy}
        />
      </label>
      <label className={field}>
        <KeyIcon className="size-5 text-current" />
        <input
          placeholder="пароль"
          type="password"
          className="grow"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          disabled={busy}
        />
      </label>
      {error && <p className="text-center text-sm text-red-700">{error}</p>}
      <Button type="submit" variant="outline" disabled={busy}>
        {busy && <Loader2 className="size-4 animate-spin" />}
        Увійти
      </Button>
    </form>
  );
}
