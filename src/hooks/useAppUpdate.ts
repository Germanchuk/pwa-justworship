import { useCallback, useEffect, useState, useSyncExternalStore } from "react";

import { APP_VERSION, ChangelogEntry, changesSince } from "#constants/changelog";
import {
  applyAppUpdate,
  getNeedRefresh,
  getUpdateForced,
  holdAppUpdate,
  subscribeToAppUpdate,
} from "@/lib/appUpdate";

/** Версія, яку користувач уже бачив після оновлення. */
const SEEN_VERSION_KEY = "jw.seen-version";

function readSeenVersion(): string | null {
  try {
    return localStorage.getItem(SEEN_VERSION_KEY);
  } catch {
    return null;
  }
}

function writeSeenVersion(version: string) {
  try {
    localStorage.setItem(SEEN_VERSION_KEY, version);
  } catch {
    // Приватний режим Safari забороняє запис — переживемо, просто покажемо
    // «що нового» ще раз наступного разу.
  }
}

/** «Є нова версія» + дія, яка її вмикає. */
export function useAppUpdate() {
  const needRefresh = useSyncExternalStore(subscribeToAppUpdate, getNeedRefresh, () => false);
  const forced = useSyncExternalStore(subscribeToAppUpdate, getUpdateForced, () => false);
  return { needRefresh, forced, applyUpdate: applyAppUpdate };
}

/**
 * Екран, з якого грають: поки він відкритий, оновлення на весь екран не
 * з'являється, а чекає виходу з нього (`APP-41`).
 */
export function useHoldAppUpdate() {
  useEffect(() => holdAppUpdate(), []);
}

/**
 * Зміни, які приїхали з оновленням: усе, що вийшло після версії, яку
 * користувач бачив минулого разу.
 *
 * Перший запуск нічого не показує — новому користувачу історія змін не
 * потрібна, тож просто запам'ятовуємо поточну версію як бачену.
 */
export function useWhatsNew(): { entries: ChangelogEntry[]; dismiss: () => void } {
  const [entries, setEntries] = useState<ChangelogEntry[]>(() => {
    const seen = readSeenVersion();
    if (!seen) {
      writeSeenVersion(APP_VERSION);
      return [];
    }
    return changesSince(seen);
  });

  const dismiss = useCallback(() => {
    writeSeenVersion(APP_VERSION);
    setEntries([]);
  }, []);

  return { entries, dismiss };
}
