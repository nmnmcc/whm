/** Someone who looks at a component in a test, and reads German. */
import { DateTime, Function, Layer } from "effect";
import { type Component, Router } from "effect/ui";
import { HtmlSubscription } from "effect/ui/html";

import type { Words } from "#components/Words";
import type { Currency } from "#domain/Money";
import type { SiteView } from "#domain/Site";
import { CurrencyCode } from "#domain/Text";
import { shared } from "#localization/catalogs/de/shared";
import { StaffRoute } from "#staff/routes";

export const euro: Currency = { code: CurrencyCode.make("EUR"), decimals: 2 };

const site: SiteView = {
  url: "https://billing.example/",
  companyName: "Aoi Hosting",
  companyCountry: null,
  corners: "round",
  domains: true,
  logo: null,
  language: "en",
  timeZone: DateTime.zoneMakeNamedUnsafe("Europe/Berlin"),
  currencies: [euro],
  termsUrl: null,
  isClosed: false,
  files: {
    messages: { types: [], megabytes: 1, most: 1 },
    downloads: { types: [], megabytes: 1, most: 1 },
    pictures: { types: [], megabytes: 1, most: 1 },
  },
  networkReaders: "everyone",
  shareOn: [],
  sourceUrl: "https://example.com/source",
  registration: "open",
  verifyEmail: false,
  requiredFields: [],
  signUpFields: [],
  consent: { isAsked: true, text: {} },
  affiliates: true,
  cancellation: true,
  afterOrder: "invoice",
  renewAhead: false,
  keepsPayMethods: true,
  looksAtDomains: true,
  jointPayments: true,
  projects: false,
  passwordLength: 12,
  phonePin: false,
  signInWith: [],
  staffReset: false,
  modules: {},
  einvoices: { usual: "pdf", offered: ["pdf"] },
};

export const reader: Component.Props<typeof Words> = {
  site,
  reading: {
    language: "de",
    region: null,
    firstWeekday: 1,
    timeZone: "Europe/Berlin",
    isOwnTime: true,
    currency: null,
    country: null,
    prices: null,
    mode: "system",
  },
  openedAt: DateTime.makeUnsafe("2026-03-01T12:00:00Z"),
  messages: shared,
};

/** Where they are at first. */
export const router = Router.memory({ routes: StaffRoute, url: StaffRoute.Queue.href() });

/** Frames that come at once, as nothing is drawn that one could wait for. A question is asked only after two of them. */
export const frames = Layer.succeed(HtmlSubscription.AnimationFrames, {
  now: () => 0,
  listen: (listener) => {
    queueMicrotask(() => listener(0));
    return Function.constVoid;
  },
});
