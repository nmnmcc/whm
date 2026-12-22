/** What the browser tells the server with every page that it asks for, so that the page is right from the beginning. */
import { Effect } from "effect";
import { Cookies } from "effect/http";

import { cookieOf, type Preference } from "#domain/Preferences";

export const tell = (preference: Preference, value: string) =>
  Effect.sync(() => {
    document.cookie = Cookies.serializeCookie(cookieOf(preference, value));
  });
