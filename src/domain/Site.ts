/** What every page shows of the installation, and to whom. */
import { Schema } from "effect";

import { CustomerSession, StaffSession } from "./Access.ts";
import { FileLimits } from "./Files.ts";
import { FrameView } from "./Front.ts";
import { Language } from "./Language.ts";
import { Corners, Shown } from "./Look.ts";
import { Currency } from "./Money.ts";
import { OthersView } from "./Others.ts";
import { OwnWords } from "./OwnWords.ts";
import { ShareNetwork } from "./Sharing.ts";
import { CountryCode, CurrencyCode } from "./Text.ts";
import { FoundText } from "./Translated.ts";
import { Readers } from "./Vocabulary.ts";

/** Whether the pages are light or dark, or as the device of the reader is. */
export const Mode = Schema.Literals(["system", "light", "dark"]);
export type Mode = typeof Mode.Type;

/** How someone reads: the language, the conventions of a place, and the time that their clocks show. */
export const Reading = Schema.Struct({
  language: Language,
  region: Schema.NullOr(CountryCode),
  timeZone: Schema.String,
  /** In which a visitor wants to see prices. Customers see them in the currency of their account. */
  currency: Schema.NullOr(CurrencyCode),
  mode: Mode,
});
export type Reading = typeof Reading.Type;

export const SiteView = Schema.Struct({
  /** The address of the installation. It ends with a slash, for it may have a path, such as `https://example.com/billing/`. */
  url: Schema.String,
  companyName: Schema.String,
  companyCountry: Schema.NullOr(CountryCode),
  corners: Corners,
  /** Without one, the name of the company stands in its place. One for dark pages is only there besides the other. */
  logo: Schema.NullOr(Schema.Struct({ light: Shown, dark: Schema.NullOr(Shown) })),
  /** For what the operator has not written in the language of the reader. */
  language: Language,
  timeZone: Schema.TimeZoneNamedFromString,
  /** The currencies on offer, the operator's own first. */
  currencies: Schema.Array(Currency),
  termsUrl: Schema.NullOr(Schema.String),
  /** Whether only staff see the pages for customers at the moment. */
  isClosed: Schema.Boolean,
  /** Which files are accepted, by what they are for. */
  files: Schema.Struct({ messages: FileLimits, downloads: FileLimits, pictures: FileLimits }),
  /** Who sees the state of the network. */
  networkReaders: Readers,
  /** The networks on which readers can tell others about the news. */
  shareOn: Schema.Array(ShareNetwork),
  /** Where everyone can get the source of the program that they use here, as its license promises them. */
  sourceUrl: Schema.String,
  /** Whether visitors can make an account, take part in the affiliate programme, and cancel services. */
  registration: Schema.Boolean,
  affiliates: Schema.Boolean,
  cancellation: Schema.Boolean,
  /** Whether customers have to show that their address is theirs before they can order. */
  verification: Schema.Boolean,
  /** Whether customers can pay several invoices at once. */
  jointPayments: Schema.Boolean,
  /** Whether staff keep projects, and whether customers see theirs. */
  projects: Schema.Boolean,
  projectsShown: Schema.Boolean,
});
export type SiteView = typeof SiteView.Type;

/** The whole address of something that the installation has at a path, wherever the installation itself is. */
export const addressIn = ({ url }: Pick<SiteView, "url">, path: string): string => new URL(`.${path}`, url).href;

const visit = {
  site: SiteView,
  reading: Reading,
  /** When the page was opened. It is the same at the server and in the browser, which show the same for that. */
  openedAt: Schema.DateTimeUtc,
};

/** Someone looks at a page for customers, whether they are signed in or not. */
export const CustomerVisit = Schema.Struct({
  ...visit,
  frame: FrameView,
  words: OwnWords,
  session: Schema.NullOr(CustomerSession),
  others: OthersView,
  /** What someone reads who finds the pages closed. */
  closed: Schema.NullOr(Schema.Struct({ text: Schema.NullOr(FoundText) })),
});
export type CustomerVisit = typeof CustomerVisit.Type;

const office = {
  /** Whether a line that they write by hand is taxed at first. */
  taxWrittenLines: Schema.Boolean,
};

/** Someone looks at a page for staff. */
export const StaffVisit = Schema.Struct({ ...visit, ...office, session: Schema.NullOr(StaffSession) });
export type StaffVisit = typeof StaffVisit.Type;

/** What staff can change while they look at a page that shows it: the installation, and what they may do themselves. */
export const Surroundings = Schema.Struct({ ...office, site: SiteView, session: StaffSession });
