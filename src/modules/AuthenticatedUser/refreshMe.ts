import { fetchAPI } from "#utils/fetch-api";
import { rememberKeys } from "@/lib/accountKeys";

import { setUser } from "./userSlice";

/**
 * Перечитує мене разом із гуртами. Кличуть і після змін складу — ДО переходу:
 * `BandLayout` пускає лише в гурти з цього списку.
 */
export async function refreshMe(dispatch: (action: unknown) => void): Promise<void> {
  const me = await fetchAPI("/users/me", { populate: ["bands"] });
  rememberKeys([me]);
  dispatch(setUser(me));
}
