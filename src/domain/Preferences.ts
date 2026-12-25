/**
 * What a browser keeps of how its reader wants the pages, and sends with every
 * request, so that each page is right from the beginning. The server and the
 * pages write it in the same way.
 */
import { Duration } from "effect";
import { Cookies } from "effect/http";

/** The time zone is the one of the device. All else was chosen by the reader. */
export const cookieNames = {
  language: "wsctl_language",
  currency: "wsctl_currency",
  country: "wsctl_country",
  prices: "wsctl_prices",
  timeZone: "wsctl_time_zone",
  mode: "wsctl_mode",
  /** The issues of the network that are not told of any more on every page, by their IDs. */
  closedIssues: "wsctl_closed_issues",
} as const;
export type Preference = keyof typeof cookieNames;

/** The cookie that keeps a preference for a year. Its value is encoded, so that every text is a valid one. */
export const cookieOf = (preference: Preference, value: string): Cookies.Cookie =>
  Cookies.makeCookieUnsafe(cookieNames[preference], value, {
    path: "/",
    sameSite: "lax",
    secure: true,
    maxAge: Duration.days(365),
  });
