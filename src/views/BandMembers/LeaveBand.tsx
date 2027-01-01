import { useState } from "react";
import { useDispatch } from "react-redux";
import { useNavigate } from "react-router-dom";

import { Button } from "@/components/ui/button";
import { Routes } from "#constants/routes";
import { addNotificationWithTimeout } from "#layout/slices/notificationsSlice";
import { personName } from "#modules/AuthenticatedUser/displayName";
import { refreshMe } from "#modules/AuthenticatedUser/refreshMe";
import { bandApi, type BandMember } from "#modules/Band/api/band";
import { bandErrorText } from "#modules/Band/inviteLink";

/** Вийти з гурту (`BAND-57`); лідер спершу називає наступного. */
export default function LeaveBand({
  bandId,
  bandName,
  isLeader,
  others,
}: {
  bandId: number | string;
  bandName: string;
  isLeader: boolean;
  /** Решта складу — ті, хто вже з акаунтом. */
  others: BandMember[];
}) {
  const [open, setOpen] = useState(false);
  const [heir, setHeir] = useState("");
  const [busy, setBusy] = useState(false);
  const dispatch = useDispatch();
  const navigate = useNavigate();

  async function leave() {
    setBusy(true);
    try {
      await bandApi.leave(bandId, isLeader ? Number(heir) : undefined);
      // Гурту має не стати в сторі ДО переходу — як у видаленні гурту.
      await refreshMe(dispatch);
      navigate(Routes.Root);
      dispatch(addNotificationWithTimeout({ message: `Ви вийшли з гурту «${bandName}»`, type: "success" }));
    } catch (err) {
      setBusy(false);
      dispatch(addNotificationWithTimeout({ message: bandErrorText(err), type: "error" }));
    }
  }

  if (!open) {
    return (
      <Button variant="outline" size="sm" className="mt-6" onClick={() => setOpen(true)}>
        Вийти з гурту
      </Button>
    );
  }

  return (
    <section className="mt-6 rounded-md border border-stone-300 p-4 text-sm">
      <p className="text-stone-600">
        Гурт «{bandName}» зникне з вашого списку, його пісні більше не відкриються. Повернутись можна лише на нове
        запрошення.
      </p>
      {isLeader && (
        <label className="mt-3 flex flex-col gap-1 text-stone-600">
          Хто буде лідером?
          <select
            value={heir}
            onChange={(e) => setHeir(e.target.value)}
            className="h-9 rounded-md border border-input bg-background px-2 text-base md:text-sm"
          >
            <option value="" disabled>
              Оберіть…
            </option>
            {others.map((m) => (
              <option key={m.id} value={m.id}>
                {personName(m)}
              </option>
            ))}
          </select>
        </label>
      )}
      <div className="mt-3 flex gap-2">
        <Button variant="destructive" size="sm" disabled={busy || (isLeader && !heir)} onClick={leave}>
          Так, вийти
        </Button>
        <Button variant="outline" size="sm" disabled={busy} onClick={() => setOpen(false)}>
          Скасувати
        </Button>
      </div>
    </section>
  );
}
