/** What every page shows of the installation. */
import { Array, Effect } from "effect";

import type { StaffSession } from "#domain/Access";
import { limitsOf } from "#domain/Files";
import type { Settings } from "#domain/Settings";
import type { SiteView, Surroundings } from "#domain/Site";

import * as Currencies from "./Currencies.ts";
import { Office } from "./Operation.ts";
import { Site } from "./Site.ts";

export const siteView = (settings: Settings) =>
  Effect.map(Effect.all([Currencies.list, Site]), ([currencies, { source, url: address }]): SiteView => ({
    url: address.href,
    companyName: settings.companyName,
    companyCountry: settings.companyCountry,
    language: settings.language,
    timeZone: settings.timeZone,
    currencies: Array.map(currencies, ({ code, decimals }) => ({ code, decimals })),
    termsUrl: settings.termsUrl?.href ?? null,
    files: limitsOf(settings),
    networkReaders: settings.networkReaders,
    shareOn: settings.shareOn,
    sourceUrl: source.href,
    footerLinks: Array.map(settings.footerLinks, ({ label, url }) => ({ label, url: url.href })),
    registration: settings.registration,
    affiliates: settings.affiliates,
    cancellation: settings.cancellation,
    verification: settings.verifyEmail,
    jointPayments: settings.jointPayments,
  }));

/** The same for a page that is already open, and what has come of whoever looks at it. */
export const forStaff = (session: StaffSession) =>
  Effect.gen(function* () {
    const { settings } = yield* Office;
    const { taxWrittenLines } = settings;
    return { taxWrittenLines, session, site: yield* siteView(settings) } satisfies typeof Surroundings.Type;
  });
