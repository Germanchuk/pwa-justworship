import qs from "qs";

import { API_URL } from "#utils/serviceUrls";
import { trackFailedRequest, trackRequest } from "@/lib/telemetry";
import { disableGlobalLoader, enableGlobalLoader } from "#layout/slices/viewConfigSlice";

let storePromise: Promise<{ default: { dispatch: (action: unknown) => void } }> | null = null;

const getStore = async () => {
  if (!storePromise) {
    storePromise = import("#/store");
  }

  const storeModule = await storePromise;
  return storeModule.default;
};

export function getStrapiURL(path = "") {
  return `${API_URL}${path}`;
}

export async function fetchAPI(
  path: string,
  urlParamsObject: any = {},
  options: RequestInit = {},
  avoidGlobalLoader = false
) {
  const token = localStorage.getItem("authToken");
  const method = options.method ?? "GET";
  if (!avoidGlobalLoader) {
    const store = await getStore();
    store.dispatch(enableGlobalLoader());
  }
  try {
    // Merge default and user options
    const mergedOptions = {
      next: { revalidate: 60 },
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      ...options,
    };

    // Build request URL
    const queryString = qs.stringify(urlParamsObject);

    const requestUrl = `${getStrapiURL(
      `/api${path}${queryString ? `?${queryString}` : ""}`
    )}`;
    // Trigger API call
    const response = await fetch(requestUrl, mergedOptions);

    if (!response.ok) {
      const error = await response.json();
      throw Object.assign(new Error(error.error.message), { status: response.status, code: error.error.details?.code });
    }

    const data = await response.json();
    trackRequest(method, path);
    return data;

  } catch (error) {
    trackFailedRequest(method, path, error?.status);
    // Текст помилки — як був; `status` — щоб відрізнити «сервер не визнав
    // вхід» (401, `ACC-12`) від решти. У мережевої помилки статусу немає.
    // `code` — причина відмови, якщо сервер її назвав.
    throw Object.assign(new Error(error), { status: error?.status, code: error?.code });
  } finally {
    // Гасить лише той запит, що індикатор вмикав: фоновий не має знімати
    // чужий індикатор.
    if (!avoidGlobalLoader) {
      const store = await getStore();
      store.dispatch(disableGlobalLoader());
    }
  }
}
