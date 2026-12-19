import { useMemo } from "react";
import { Link, Navigate, Outlet, matchPath, useLocation, useMatch } from "react-router-dom";
import { useSelector } from "react-redux";
import { ChevronLeftIcon } from "@heroicons/react/24/outline";

import { Routes, bandPath } from "#constants/routes";
import { songScreen } from "#layout/BottomBar/path";
import { BandRoomBridge } from "./room/BandRoomBridge";

export type Band = {
  id: number | string;
  name: string;
};

/**
 * Гурт поточного екрана: `:bandId` з URL, звірений зі списком гуртів юзера —
 * чужий (або ще не завантажений) гурт дає `null`.
 *
 * НАВІЩО НЕ КОНТЕКСТ: нижній бар (`BottomBar`) фізично живе ВИЩЕ
 * band-роутів і жодного контексту з `BandLayout` не бачить, а поточний гурт
 * в аркуші гуртів позначає. Виведення з URL працює однаково в обох місцях.
 */
export const useBandOrNull = (): Band | null => {
  const bandId = useUrlBandId();
  const bands = useSelector((state: any) => state.user?.bands);

  return useMemo(
    () =>
      bands?.find((item: Band) => String(item.id) === String(bandId)) ?? null,
    [bands, bandId]
  );
};

/**
 * Те саме, але для екранів під `BandLayout`, де гурт гарантовано є, — щоб не
 * тягнути `null`-перевірки крізь усю сторінку.
 */
export const useBand = (): Band => {
  const band = useBandOrNull();
  if (!band) {
    throw new Error("useBand доступний лише всередині band-роутів");
  }
  return band;
};

export const useBandId = () => useBand().id;

/**
 * Лише id з URL, без звірки зі списком гуртів — для навігаційних елементів
 * (сайдбар), яким треба знати «ми в гурті чи ні» ще до приїзду юзера.
 */
export const useUrlBandId = (): string | null => {
  const nested = useMatch(`${Routes.Band}/*`);
  const exact = useMatch(Routes.Band);
  const bandId = nested?.params?.bandId ?? exact?.params?.bandId;

  // `/bands/join` і `/bands/new` теж підпадають під `:bandId` — це не гурти.
  if (!bandId || bandId === "join" || bandId === "new") {
    return null;
  }
  return bandId;
};

/**
 * Гейт band-роутів: нижче рендериться лише те, що справді належить нашому
 * гурту. Сам гурт діти беруть через `useBand`.
 */
export default function BandLayout() {
  const bands = useSelector((state: any) => state.user?.bands);
  const band = useBandOrNull();

  // Юзер ще не приїхав з /users/me — рендерити нічого, інакше зайвий редірект.
  if (!bands) {
    return null;
  }

  // Гурт не наш (або вже не наш) — на головну, до списку своїх гуртів.
  if (!band) {
    return <Navigate to={Routes.Root} replace />;
  }

  return (
    <>
      <BandRoomBridge bandId={band.id} />
      <BandHeading band={band} />
      <Outlet />
    </>
  );
}

/**
 * Де ти зараз (`BAND-38`): на сторінці гурту — його назва заголовком, на
 * інших його екранах — «‹ Назва гурту» згори, тап — на сторінку гурту. Пісня
 * має свою шапку, а зібрання — своє «До списку», тож там рядка немає.
 */
function BandHeading({ band }: { band: Band }) {
  const { pathname } = useLocation();
  const atBandPage = useMatch(Routes.Band);

  if (songScreen(pathname) || matchPath(Routes.Gathering, pathname)) return null;

  if (atBandPage) {
    return <h1 className="mb-3 px-1 text-2xl font-bold tracking-tight">{band.name}</h1>;
  }
  return (
    <div className="mb-2">
      <Link
        to={bandPath.home(band.id)}
        className="inline-flex max-w-full items-center gap-1 px-1 text-sm text-muted-foreground"
      >
        <ChevronLeftIcon className="size-4 shrink-0" />
        <span className="truncate">{band.name}</span>
      </Link>
    </div>
  );
}
