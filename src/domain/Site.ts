/** What every page shows of the installation, and to whom. */
import { Schema } from "effect";

import { CustomerSession, StaffSession } from "./Access.ts";
import { Language } from "./Language.ts";
import { Currency } from "./Money.ts";
import { CountryCode } from "./Text.ts";
import { TranslatedLine } from "./Translated.ts";

/** How someone reads: the language, the conventions of a place, and the time that their clocks show. */
export const Reading = Schema.Struct({
  language: Language,
  region: Schema.NullOr(CountryCode),
  timeZone: Schema.String,
});
export type Reading = typeof Reading.Type;

export const SiteView = Schema.Struct({
  companyName: Schema.String,
  companyCountry: Schema.NullOr(CountryCode),
  /** For what the operator has not written in the language of the reader. */
  language: Language,
  timeZone: Schema.TimeZoneNamedFromString,
  /** The currencies on offer, the operator's own first. */
  currencies: Schema.Array(Currency),
  termsUrl: Schema.NullOr(Schema.String),
  footerLinks: Schema.Array(Schema.Struct({ label: TranslatedLine, url: Schema.String })),
  /** Whether visitors can make an account, take part in the affiliate programme, and cancel services. */
  registration: Schema.Boolean,
  affiliates: Schema.Boolean,
  cancellation: Schema.Boolean,
});
export type SiteView = typeof SiteView.Type;

const visit = {
  site: SiteView,
  reading: Reading,
  /** When the page was opened. It is the same at the server and in the browser, which show the same for that. */
  openedAt: Schema.DateTimeUtc,
};

/** Someone looks at a page for customers, whether they are signed in or not. */
export const CustomerVisit = Schema.Struct({ ...visit, session: Schema.NullOr(CustomerSession) });
export type CustomerVisit = typeof CustomerVisit.Type;

/** Someone looks at a page for staff. */
export const StaffVisit = Schema.Struct({ ...visit, session: Schema.NullOr(StaffSession) });
export type StaffVisit = typeof StaffVisit.Type;
