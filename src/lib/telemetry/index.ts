/**
 * Телеметрія (`specs/entities/app/telemetry`): що роблять у застосунку і що в
 * ньому ламається. Єдине місце, яке знає про PostHog, — решта коду кличе
 * `track` і `reportError`, тож сервіс можна замінити тут (ADR-0053).
 *
 * Без ключа не робить нічого: ні бібліотеки, ні слухачів.
 */
import { jwtDecode } from "jwt-decode";
import type { PostHog } from "posthog-js";
import { Scrubber } from "slate";

import { APP_VERSION } from "#constants/changelog";
import { API_URL, IS_PROD } from "#utils/serviceUrls";

import { actionOf, apiPath, type RequestAction } from "./requests";
import { beforeSend, personId, placeOf, scrubMessage } from "./scrub";

export type TelemetryEvent =
  | RequestAction
  | "$pageview"
  | "app_opened"
  | "signed_in"
  | "click"
  | "song_opened"
  | "song_refused"
  | "song_edited"
  | "editor_opened"
  | "note_added"
  | "capo_changed"
  | "lanes_filtered"
  | "lanes_played"
  | "drone_started"
  | "autoscroll_started"
  | "request_failed";

type Props = Record<string, string | number | boolean | undefined>;

const ENVIRONMENT = IS_PROD ? "prod" : /\/\/pre-be\./.test(API_URL ?? "") ? "preprod" : "local";

/** Публічний: ним можна лише надсилати, і він однаково лежить у бандлі. */
const PROJECT_KEY = "phc_qMMwZPkd9aWgkxjAzDDeGffRCDxxsaUJ4hX2NitAaQJH";
/** Локальні запуски мовчать, хіба що ключ дали навмисно. */
const KEY = ENVIRONMENT === "local" ? import.meta.env.VITE_POSTHOG_KEY?.trim() : PROJECT_KEY;

/** Збій, що повторюється щокадру, не має зʼїсти місячний ліміт. */
const MAX_ERRORS = 20;

let posthog: PostHog | null = null;
/** Що сталося, поки бібліотека вантажиться: перші події найцікавіші. */
let waiting: ((client: PostHog) => void)[] = [];

const withClient = (job: (client: PostHog) => void) => {
  if (!KEY) return;
  if (posthog) job(posthog);
  else waiting.push(job);
};

/** Є в кожній події, і в службових теж: за цим прод відділяють від тестів (`TEL-8`). */
const STAMP = { app_version: APP_VERSION, environment: ENVIRONMENT };

export function track(event: TelemetryEvent, props: Props = {}) {
  if (!KEY) return;
  const properties = { ...placeOf(location.pathname), ...props };
  const timestamp = new Date();
  withClient((client) => client.capture(event, properties, { timestamp }));
}

/** Номер акаунта й нікнейм — усе, що застосунок каже про людину (`TEL-4`); `null` — вийшла. */
export function setTelemetryUser(id: number | null, username?: string) {
  withClient((client) => (id === null ? client.reset() : client.identify(personId(id, ENVIRONMENT), username ? { username } : undefined)));
}

const reported = new WeakSet<Error>();
let errors = 0;

/** Звʼязок зник чи сервер відмовив — не збій застосунку: це `request_failed`. */
const expected = (error: Error & { status?: number }) =>
  error.status !== undefined || /Failed to fetch|Load failed|NetworkError|network connection was lost|AbortError|ResizeObserver loop/i.test(`${error.name} ${error.message}`);

export function reportError(raw: unknown, source: string) {
  if (!KEY) return;
  const error = raw instanceof Error ? raw : new Error(typeof raw === "string" ? raw : "Невідома помилка");
  // React пише зловлену помилку в консоль, а непійману ще й кидає далі.
  if (reported.has(error) || expected(error) || errors >= MAX_ERRORS) return;
  reported.add(error);
  errors += 1;
  const properties = { ...placeOf(location.pathname), source };
  withClient((client) => client.captureException(error, properties));
}

/** Дія, яку видно з успішного запиту. */
export function trackRequest(method: string, path: string) {
  const action = actionOf(method, path);
  if (action) track(action);
}

/** Сервер упав чи не відповів, хоча мережа є; 4xx — звичайна відмова. */
export function trackFailedRequest(method: string, path: string, status?: number) {
  if (status === undefined ? navigator.onLine : status >= 500) track("request_failed", { method, path: apiPath(path), status });
}

function userIdFromToken(): string | undefined {
  try {
    const { id } = jwtDecode<{ id?: number }>(localStorage.getItem("authToken") ?? "");
    return id ? personId(id, ENVIRONMENT) : undefined;
  } catch {
    return undefined;
  }
}

function watchErrors() {
  window.addEventListener("error", (e) => reportError(e.error ?? e.message, "window"));
  window.addEventListener("unhandledrejection", (e) => reportError(e.reason, "promise"));
  // Сюди ж приходить усе, що код уже ловить і пише в консоль, і помилки, зловлені React.
  const print = console.error;
  console.error = (...args: unknown[]) => {
    print(...args);
    const error = args.find((arg) => arg instanceof Error);
    const note = typeof args[0] === "string" ? args[0] : undefined;
    if (error || note) reportError(error ?? note, error && note ? `console: ${scrubMessage(note)}` : "console");
  };
}

/** Раз на запуск, до першого показу: збій на старті теж має долетіти. */
export function startTelemetry() {
  if (!KEY) return;
  // Помилки Slate друкують вузол цілком, разом зі словами пісні.
  Scrubber.setScrubber((key, value) => (key === "text" ? "…" : value));
  watchErrors();
  track("app_opened", { standalone: matchMedia("(display-mode: standalone)").matches });

  Promise.all([import("posthog-js"), import("./clicks")]).then(
    ([{ default: client }, { watchClicks }]) => {
      const distinctID = userIdFromToken();
      client.init(KEY, {
        api_host: "https://eu.i.posthog.com",
        ui_host: "https://eu.posthog.com",
        // На пристрої не лишається нічого: ні cookies, ні localStorage (`TEL-6`).
        persistence: "memory",
        bootstrap: distinctID ? { distinctID, isIdentifiedID: true } : undefined,
        person_profiles: "identified_only",
        before_send: (event) => beforeSend(event, STAMP),
        // Автоматичний запис бере тексти з екрана — натискання й екрани пишемо самі.
        autocapture: false,
        rageclick: false,
        capture_pageview: false,
        capture_pageleave: false,
        capture_exceptions: false,
        capture_performance: false,
        capture_heatmaps: false,
        capture_dead_clicks: false,
        disable_session_recording: true,
        disable_surveys: true,
        disable_product_tours: true,
        disable_conversations: true,
        disable_external_dependency_loading: true,
        advanced_disable_flags: true,
        save_referrer: false,
        save_campaign_params: false,
      });
      posthog = client;
      waiting.forEach((job) => job(client));
      waiting = [];

      watchClicks((control) => track("click", control));
    },
    // Без мережі й кешу бібліотека не приїде — застосунок від цього не залежить.
    () => void (waiting = []),
  );
}
