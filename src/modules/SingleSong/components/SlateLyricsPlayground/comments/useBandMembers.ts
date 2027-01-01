import { useCallback, useEffect, useState } from "react";
import { useSelector } from "react-redux";

import { bandApi, type BandMember } from "../../../api";
import { useBandOrNull } from "#modules/Band/BandLayout";
import { nameOfKey, type Person } from "#modules/AuthenticatedUser/displayName";
import { rememberKeys } from "@/lib/accountKeys";

/**
 * Склад поточного гурту. Тягнеться лише коли потрібен (вибір адресатів
 * приміток, доріжки задумів, імена авторів — `useNameOf`) і кешується на
 * рівні модуля по id гурту: перемикання режимів туди-сюди не має смикати
 * мережу, а склад гурту між сесіями майже не змінюється.
 */
const cache = new Map<string, BandMember[]>();

/** Склад щойно змінили (запросили, прибрали) — наступна пісня перечитає його. */
export const forgetBandMembers = (bandId: number | string) => void cache.delete(String(bandId));

export const useBandMembers = (): BandMember[] => {
  const band = useBandOrNull();
  const key = band == null ? null : String(band.id);
  const [members, setMembers] = useState<BandMember[]>(() =>
    key ? cache.get(key) ?? [] : [],
  );

  useEffect(() => {
    if (!key) return;

    const cached = cache.get(key);
    if (cached) {
      setMembers(cached);
      return;
    }

    let cancelled = false;
    bandApi
      .getMembers(key)
      .then(({ data }) => {
        const list = Array.isArray(data) ? data : [];
        rememberKeys(list);
        cache.set(key, list);
        if (!cancelled) setMembers(list);
      })
      .catch(() => {
        // Немає списку — дропдаун просто не показується, примітки лишаються
        // своїми. Падати через це не варто.
        if (!cancelled) setMembers([]);
      });

    return () => {
      cancelled = true;
    };
  }, [key]);

  return members;
};

/**
 * Ключ акаунта → ім'я для екрана (`ACC-23`): серед складу гурту й мене.
 * Без складу (офлайн) старі ключі лишаються нікнеймами, нові — «Учасник».
 */
export const useNameOf = (): ((key: string) => string) => {
  const me = useSelector((state: { user?: Person }) => state.user);
  const members = useBandMembers();
  return useCallback((key: string) => nameOfKey(key, [me, ...members]), [me, members]);
};
