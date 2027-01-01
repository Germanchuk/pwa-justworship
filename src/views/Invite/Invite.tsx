import { useEffect, useState } from "react";
import { useDispatch } from "react-redux";
import { useNavigate, useParams } from "react-router-dom";
import { Loader2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { bandPath, Routes } from "#constants/routes";
import { useAuth } from "#hooks/useAuth";
import { refreshMe } from "#modules/AuthenticatedUser/refreshMe";
import { bandApi } from "#modules/Band/api/band";
import { bandErrorText, getInvite, keepInvite, type InviteInfo } from "#modules/Band/inviteLink";

/**
 * Особисте запрошення в гурт (`BAND-54`). Без входу — на вхід: там видно, куди
 * кличуть, а новий акаунт одразу займе своє місце. Хто вже в застосунку —
 * погоджується кнопкою: посилання одноразове, тож випадковий тап лідера по
 * власному посиланню його не зіпсує.
 */
export default function Invite() {
  const { token = "" } = useParams();
  const signedIn = useAuth();
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const [invite, setInvite] = useState<InviteInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [inBand, setInBand] = useState(false);
  const [busy, setBusy] = useState(false);

  function toLogin() {
    keepInvite(token);
    navigate(Routes.Login, { replace: true });
  }

  useEffect(() => {
    getInvite(token).then(
      (info) => (signedIn ? setInvite(info) : toLogin()),
      (err) => setError(bandErrorText(err)),
    );
  }, [token]);

  async function open(bandId: number) {
    await refreshMe(dispatch);
    navigate(bandPath.home(bandId), { replace: true });
  }

  async function join() {
    setBusy(true);
    setError(null);
    try {
      const { data } = await bandApi.acceptInvite(token);
      await open(data.bandId);
    } catch (err) {
      if (err?.status === 401) return toLogin();
      if (err?.code === "already-member") setInBand(true);
      else setError(bandErrorText(err));
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-6 px-6 py-10 text-center">
      <h1 className="text-3xl font-extrabold font-['Unbounded']">Just Worship</h1>
      {error ? (
        <p className="max-w-xs">{error}</p>
      ) : !invite ? (
        <Loader2 className="size-8 animate-spin text-muted-foreground" />
      ) : (
        <div className="flex max-w-xs flex-col gap-2">
          <p className="text-lg font-semibold">
            {inBand ? `Ви вже в гурті «${invite.band.name}»` : `${invite.name}, вас запрошено в гурт «${invite.band.name}»`}
          </p>
          {inBand && (
            <p className="text-sm text-muted-foreground">Запрошення лишилось чинним — для того, кому воно призначене.</p>
          )}
        </div>
      )}
      <div className="flex w-full max-w-xs flex-col gap-3">
        {invite && !error && (
          <Button size="lg" className="h-12 text-base" disabled={busy && !inBand} onClick={inBand ? () => open(invite.band.id) : join}>
            {busy && !inBand && <Loader2 className="size-5 animate-spin" />}
            {inBand ? "Відкрити гурт" : "Приєднатися"}
          </Button>
        )}
        <Button variant="link" className="text-muted-foreground underline" onClick={() => navigate(Routes.Root, { replace: true })}>
          На головну
        </Button>
      </div>
    </div>
  );
}
