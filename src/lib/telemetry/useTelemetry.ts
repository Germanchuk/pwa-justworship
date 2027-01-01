import { useEffect, useRef } from "react";
import { useSelector } from "react-redux";
import { useLocation } from "react-router-dom";

import { setTelemetryUser, track } from "./index";

/** Кожен екран і хто за ним (`TEL-2`, `TEL-4`) — один раз, біля роутера. */
export function useTelemetry() {
  const { pathname } = useLocation();
  const userId = useSelector((state: { user?: { id?: number } }) => state.user?.id ?? null);

  // На старті користувача ще немає, але це не вихід: його номер уже відомий з токена.
  const last = useRef<number | null>(null);
  useEffect(() => {
    if (userId !== last.current) setTelemetryUser(userId);
    last.current = userId;
  }, [userId]);
  useEffect(() => track("$pageview"), [pathname]);
}
