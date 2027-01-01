import { useCallback, useEffect, useState } from "react";
import { useDispatch } from "react-redux";
import { Link } from "react-router-dom";
import { EllipsisHorizontalIcon, ShareIcon, SpeakerWaveIcon } from "@heroicons/react/24/outline";

import { refreshMe } from "#modules/AuthenticatedUser/refreshMe";
import { useBand } from "#modules/Band/BandLayout";
import {
  bandApi,
  BAND_ROLE_LABEL,
  canRemove,
  managesPeople,
  type BandInvite,
  type BandMember,
} from "#modules/Band/api/band";
import { bandErrorText, inviteUrl } from "#modules/Band/inviteLink";
import { addNotificationWithTimeout } from "#layout/slices/notificationsSlice";
import DeleteBand from "./DeleteBand";
import InviteForm from "./InviteForm";
import LeaveBand from "./LeaveBand";
import { useCurrentUsername } from "#modules/SingleSong/components/SlateLyricsPlayground/elements/hooks";
import { forgetBandMembers } from "#modules/SingleSong/components/SlateLyricsPlayground/comments/useBandMembers";
import { personName } from "#modules/AuthenticatedUser/displayName";
import { bandPath } from "#constants/routes";
import { SUPPORT_TELEGRAM_URL } from "#components";
import { Button, buttonVariants } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

/**
 * Склад гурту з ролями. Запрошують і прибирають людей лідер та адміни
 * (`BAND-31`), адмінів призначає лідер (`BAND-63`), хоста звуку — будь-хто. Запрошені, яких ще немає в застосунку, —
 * теж у складі (`BAND-49`).
 */
export default function BandMembers() {
  const band = useBand();
  const dispatch = useDispatch();
  const username = useCurrentUsername();

  const [members, setMembers] = useState<BandMember[]>([]);
  // Посилання й пошти запрошених — їх сервер дає лише лідеру й адмінам.
  const [invites, setInvites] = useState<BandInvite[]>([]);
  const [loading, setLoading] = useState(true);
  const [removing, setRemoving] = useState<BandMember | null>(null);
  // Оптимістичний локальний стан; band.audioHostUserId у redux оновиться
  // фоновим рефетчем /users/me.
  const [audioHostId, setAudioHostId] = useState<number | null>(
    (band as { audioHostUserId?: number | null }).audioHostUserId ?? null,
  );
  const [saving, setSaving] = useState(false);

  const myRole = members.find((m) => m.username === username)?.role;
  const isLeader = myRole === "leader";
  const manages = managesPeople(myRole);
  const noLeader = !loading && members.length > 0 && !members.some((m) => m.role === "leader");

  const notify = (message: string, type: "error" | "success") =>
    dispatch(addNotificationWithTimeout({ message, type }));

  const load = useCallback(async () => {
    const { data } = await bandApi.getMembers(band.id);
    // Запрошені — зверху, найновіший перший: посилання на нього одразу під формою.
    const people = Array.isArray(data) ? data : [];
    const list = [
      ...people.filter((m) => m.invited).sort((a, b) => Number(a.id) - Number(b.id)),
      ...people.filter((m) => !m.invited),
    ];
    const mine = list.find((m) => m.username === username)?.role;
    const pending = managesPeople(mine) && list.some((m) => m.invited) ? (await bandApi.getInvites(band.id)).data : [];
    return { list, pending };
  }, [band.id, username]);

  useEffect(() => {
    let cancelled = false;
    load()
      .then(({ list, pending }) => {
        if (cancelled) return;
        setMembers(list);
        setInvites(pending);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [load]);

  /** Склад змінився: перечитати тут, а пісні хай перечитають своє. */
  const changed = async () => {
    forgetBandMembers(band.id);
    try {
      const { list, pending } = await load();
      setMembers(list);
      setInvites(pending);
    } catch (err) {
      notify(bandErrorText(err), "error");
    }
  };

  const share = async (invite: BandInvite) => {
    const url = inviteUrl(invite.token);
    try {
      // На телефоні — меню «Поділитися», на компʼютері зручніше скопіювати.
      if (navigator.share && window.matchMedia("(pointer: coarse)").matches) {
        await navigator.share({ text: `${invite.name}, запрошую в гурт «${band.name}» у Just Worship`, url });
      } else {
        await navigator.clipboard.writeText(url);
        notify("Посилання скопійовано", "success");
      }
    } catch (err) {
      // Закрили «Поділитися» — не помилка.
      if (err?.name !== "AbortError") notify(`Не вдалося скопіювати. Посилання: ${url}`, "error");
    }
  };

  const remove = async (member: BandMember) => {
    setSaving(true);
    try {
      if (member.invited) await bandApi.cancelInvite(band.id, -Number(member.id));
      else await bandApi.removeMember(band.id, member.id);
      setRemoving(null);
      await changed();
    } catch (err) {
      notify(bandErrorText(err), "error");
    } finally {
      setSaving(false);
    }
  };

  const setAdmin = async (member: BandMember, admin: boolean) => {
    setSaving(true);
    try {
      await bandApi.setAdmin(band.id, member.id, admin);
      await changed();
    } catch (err) {
      notify(bandErrorText(err), "error");
    } finally {
      setSaving(false);
    }
  };

  const assignHost = async (userId: number | null) => {
    const previous = audioHostId;
    setAudioHostId(userId);
    setSaving(true);
    try {
      await bandApi.setAudioHost(band.id, userId);
      // Тримаємо redux-гурт свіжим, щоб інші екрани бачили нове призначення.
      refreshMe(dispatch).catch(() => {});
    } catch {
      setAudioHostId(previous);
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      {manages && <InviteForm bandId={band.id} onChanged={changed} />}
      {noLeader && (
        <p className="mb-4 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          У гурту ще немає лідера, тож запрошувати людей нікому.{" "}
          <a href={SUPPORT_TELEGRAM_URL} target="_blank" rel="noreferrer" className="underline">
            Напишіть мені в телеграм
          </a>
          , кого призначити.
        </p>
      )}

      {loading ? (
        <div className="text-sm text-stone-400">Завантаження…</div>
      ) : (
        <ul className="flex flex-col gap-2 m-0 p-0 list-none">
          {members.map((member) => {
            const isHost = audioHostId != null && Number(member.id) === Number(audioHostId);
            const isMe = member.username === username;
            const invite = member.invited && invites.find((i) => i.id === -Number(member.id));
            return (
              <li
                key={member.id}
                className={`flex flex-wrap items-center gap-2 rounded-md border px-3 py-2.5 ${
                  isHost ? "border-blue-900 bg-blue-50/60" : member.invited ? "border-dashed border-stone-300" : "border-stone-200"
                }`}
              >
                <span className="flex-1 min-w-0 flex flex-col">
                  <span className="text-sm font-semibold text-stone-800 truncate">
                    {personName(member)}
                    {isMe && (
                      <span className="text-stone-400 font-normal"> (я)</span>
                    )}
                  </span>
                  <span className="text-xs text-stone-500 truncate">
                    {member.invited
                      ? ["запрошено", invite && invite.email].filter(Boolean).join(" · ")
                      : BAND_ROLE_LABEL[member.role] ?? BAND_ROLE_LABEL.member}
                  </span>
                </span>
                {isHost && (
                  <span className="flex items-center gap-1 text-xs font-semibold text-blue-900 shrink-0">
                    <SpeakerWaveIcon className="size-4" />
                    хост звуку
                  </span>
                )}
                {invite && (
                  <Button variant="outline" size="sm" onClick={() => share(invite)}>
                    <ShareIcon />
                    посилання
                  </Button>
                )}
                {!member.invited && (
                  <Button
                    variant={isHost ? "ghost" : "outline"}
                    size="sm"
                    disabled={saving}
                    onClick={() => assignHost(isHost ? null : Number(member.id))}
                  >
                    {isHost ? "зняти" : "зробити хостом"}
                  </Button>
                )}
                {!isMe && canRemove(myRole, member.role) && (
                  <DropdownMenu>
                    <DropdownMenuTrigger
                      disabled={saving}
                      aria-label={`Дії: ${personName(member)}`}
                      className={cn(buttonVariants({ variant: "ghost", size: "icon" }), "size-8 text-stone-500")}
                    >
                      <EllipsisHorizontalIcon className="size-6" />
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      {isLeader && !member.invited && (
                        <DropdownMenuItem onSelect={() => setAdmin(member, member.role !== "admin")}>
                          {member.role === "admin" ? "Зняти з адмінів" : "Зробити адміном"}
                        </DropdownMenuItem>
                      )}
                      <DropdownMenuItem variant="destructive" onSelect={() => setRemoving(member)}>
                        {member.invited ? "Скасувати запрошення" : "Прибрати з гурту"}
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                )}
                {removing?.id === member.id && (
                  <div className="flex w-full flex-wrap items-center gap-2 border-t border-stone-200 pt-2 text-sm text-stone-600">
                    <span className="w-full">
                      {member.invited
                        ? "Скасувати запрошення? Посилання перестане діяти, а примітки цій людині залишаться без адресата."
                        : "Прибрати з гурту? Людина втратить доступ до його пісень і списків. Примітки в піснях залишаться."}
                    </span>
                    <Button variant="destructive" size="sm" disabled={saving} onClick={() => remove(member)}>
                      {member.invited ? "Так, скасувати" : "Так, прибрати"}
                    </Button>
                    <Button variant="outline" size="sm" disabled={saving} onClick={() => setRemoving(null)}>
                      Ні
                    </Button>
                  </div>
                )}
                {/* Режим хоста вмикають на пристрої призначеного акаунта. */}
                {isHost && isMe && (
                  <Link
                    to={bandPath.audioHost(band.id)}
                    className="w-full text-center text-sm font-semibold text-blue-900 hover:underline"
                  >
                    Відкрити режим хоста на цьому пристрої →
                  </Link>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <p className="mt-3 text-sm text-stone-500">
        Хост звуку — акаунт пристрою, підключеного до звукового обладнання:
        коли будь-хто з гурту тисне «грати», фон звучить саме з нього.
      </p>

      {members.filter((m) => !m.invited).length > 1 && (
        <LeaveBand
          bandId={band.id}
          bandName={band.name}
          isLeader={isLeader}
          others={members.filter((m) => !m.invited && m.username !== username)}
        />
      )}

      {/* Видалення гурту бачить лише лідер. Сервер перевіряє це незалежно. */}
      {isLeader && <DeleteBand bandId={band.id} bandName={band.name} />}
    </>
  );
}
