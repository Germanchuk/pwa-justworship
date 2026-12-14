import { useEffect, useRef, useState } from "react";
import { useDispatch } from "react-redux";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Loader2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Routes } from "#constants/routes";
import { authErrorText, clearPending, readPending, settleGoogle } from "#modules/AuthenticatedUser/googleAuth";
import type { LoginState } from "#views/Login/Login";

/**
 * Куди Google повертає людину (`/auth/google?id&proof` чи `?error`). Це вікно
 * почало вхід — забирає його саме. Окреме вікно Safari (iPhone з іконки) свого
 * входу не має — показує код, який людина введе в застосунку (`ACC-28`).
 */
export default function GoogleReturn() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const id = params.get("id");
  const proof = params.get("proof") ?? "";
  const googleError = params.get("error");

  const [pending] = useState(() => readPending());
  const mine = !!pending && !!id && pending.id === id && !!proof;
  const [error, setError] = useState<string | null>(googleError ? authErrorText(googleError) : null);
  const started = useRef(false);

  const back = pending?.mode === "link" ? pending.back : Routes.Login;

  useEffect(() => {
    if (googleError && pending) clearPending();
    if (!mine || googleError || started.current) return;
    // Вхід одноразовий: StrictMode не має забрати його двічі.
    started.current = true;
    settleGoogle(dispatch, pending, proof)
      .then((outcome) => {
        if (outcome === "signed-in") navigate(Routes.Root, { replace: true });
        else if (outcome === "linked") navigate(pending.back, { replace: true });
        else navigate(Routes.Login, { replace: true, state: { ticket: outcome } satisfies LoginState });
      })
      .catch((err) => setError(authErrorText(err)));
  }, []);

  if (error || (!mine && !proof)) {
    return (
      <Centered>
        <p className="max-w-xs text-center">{error ?? "Вхід застарів. Почніть ще раз."}</p>
        <Button onClick={() => navigate(back, { replace: true })}>Назад</Button>
      </Centered>
    );
  }

  if (!mine) {
    return (
      <Centered>
        <p className="text-sm text-muted-foreground">Код для Just Worship</p>
        <p className="text-5xl font-bold tracking-[0.2em] tabular-nums select-all">
          {proof.slice(0, 3)} {proof.slice(3)}
        </p>
        <p className="max-w-xs text-center text-sm text-muted-foreground">
          Закрийте це вікно, поверніться в застосунок і введіть код. Він діє 10 хвилин.
        </p>
      </Centered>
    );
  }

  return (
    <Centered>
      <Loader2 className="size-8 animate-spin text-muted-foreground" />
      <p className="text-sm text-muted-foreground">Входжу…</p>
    </Centered>
  );
}

function Centered({ children }: { children: React.ReactNode }) {
  return <div className="flex min-h-dvh flex-col items-center justify-center gap-6 px-6 text-center">{children}</div>;
}
