/** What every page shows of the installation, and to whom. */
import { Schema } from "effect";

import { CustomerSession, StaffSession, UserSession } from "./Access.ts";
import { AskedField } from "./CustomFields.ts";
import { Format } from "./Electronic.ts";
import { FileLimits } from "./Files.ts";
import { FrameView } from "./Front.ts";
import { OtherSignIn } from "./Identities.ts";
import { NetworkIssueId } from "./Ids.ts";
import { Language } from "./Language.ts";
import { Corners, Shown } from "./Look.ts";
import { NamedModules } from "./Modules.ts";
import { Currency } from "./Money.ts";
import { OthersView } from "./Others.ts";
import { WordsInUse } from "./OwnWords.ts";
import { ShareNetwork } from "./Sharing.ts";
import { SiteClosedNotice, SiteClosingNotice } from "./SiteClosings.ts";
import { PricesListed } from "./Store.ts";
import { CountryCode, CurrencyCode, Line } from "./Text.ts";
import { inEach } from "./Translated.ts";
import { ProfileField, Readers, RegistrationMode } from "./Vocabulary.ts";

/** Whether the pages are light or dark, or as the device of the reader is. */
export const Mode = Schema.Literals(["system", "light", "dark"]);
export type Mode = typeof Mode.Type;

/** How someone reads: the language, the conventions of a place, and the time that their clocks show. */
export const Reading = Schema.Struct({
  language: Language,
  region: Schema.NullOr(CountryCode),
  /** The day with which their week begins, from 0 for Sunday to 6 for Saturday. The server says it, as not every browser knows. */
  firstWeekday: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 6 })),
  timeZone: Schema.String,
  /** Whether that is the reader's own time, chosen in their account or told by their browser, and not the operator's. */
  isOwnTime: Schema.Boolean,
  /** In which a visitor wants to see prices. Customers see them in the currency of their account. */
  currency: Schema.NullOr(CurrencyCode),
  /** Where a visitor says that they are, for the taxes on what they see. Those of customers follow their account. */
  country: Schema.NullOr(CountryCode),
  /** How they want prices to be listed. Otherwise it is as the operator sets them. */
  prices: Schema.NullOr(PricesListed),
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
  /** Whether the store sells domains. */
  domains: Schema.Boolean,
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
  /** How visitors can make an account: by themselves, only with an order, or not at all. */
  registration: RegistrationMode,
  /** Whether nobody orders before they have confirmed their e-mail address, for which they need an account first. */
  verifyEmail: Schema.Boolean,
  /** What has to be filled in for an account, and how someone is asked whether they want news and offers. */
  requiredFields: Schema.Array(ProfileField),
  /** The custom fields that are asked when someone signs up. */
  signUpFields: Schema.Array(AskedField),
  consent: Schema.Struct({ isAsked: Schema.Boolean, text: inEach(Line) }),
  /** Whether customers can take part in the affiliate programme, and cancel services. */
  affiliates: Schema.Boolean,
  cancellation: Schema.Boolean,
  /** Whether customers can renew services before they are invoiced. */
  renewAhead: Schema.Boolean,
  /** How long a password has to be that someone chooses. */
  passwordLength: Schema.Int,
  /** Whether people show on the phone with a PIN who they are. */
  phonePin: Schema.Boolean,
  /** The other services with which customers sign in. */
  signInWith: Schema.Array(OtherSignIn),
  /** Whether staff who have forgotten their password can have a link sent by themselves. */
  staffReset: Schema.Boolean,
  /** Whether some way to pay keeps payment methods of customers. */
  keepsPayMethods: Schema.Boolean,
  /** Whether it is looked up once a day where domains lead. */
  looksAtDomains: Schema.Boolean,
  /** Whether customers can pay several invoices at once. */
  jointPayments: Schema.Boolean,
  /** Whether staff keep projects. */
  projects: Schema.Boolean,
  /**
   * The names of modules that were ever set up, which payments and answers
   * name. Those of panels, registrars and access points reach the staff alone.
   */
  modules: NamedModules,
  /** What accounts receive of their documents unless they choose, and what they can choose. */
  einvoices: Schema.Struct({ usual: Format, offered: Schema.Array(Format) }),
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
  words: WordsInUse,
  /** Who it is, unless it is a stranger or an administrator who acts for a customer. */
  person: Schema.NullOr(UserSession),
  /** The account that they have chosen, if they have. */
  session: Schema.NullOr(CustomerSession),
  others: OthersView,
  /** The issues of the network that they do not want to be told of any more in this browser. */
  closedIssues: Schema.Array(NetworkIssueId),
  /** What someone reads who finds the pages closed. */
  closed: Schema.NullOr(SiteClosedNotice),
  /** What the pages say before they are closed, as long as they are open. */
  closingSoon: Schema.NullOr(SiteClosingNotice),
});
export type CustomerVisit = typeof CustomerVisit.Type;

const office = {
  /** Whether a line that they write by hand is taxed at first. */
  taxWrittenLines: Schema.Boolean,
  /** Whether what they send about invoices has these as files at first. */
  mailsCarryDocuments: Schema.Boolean,
};

/** Someone looks at a page for staff. */
export const StaffVisit = Schema.Struct({ ...visit, ...office, session: Schema.NullOr(StaffSession) });
export type StaffVisit = typeof StaffVisit.Type;

/** What staff can change while they look at a page that shows it: the installation, and what they may do themselves. */
export const Surroundings = Schema.Struct({ ...office, site: SiteView, session: StaffSession });
