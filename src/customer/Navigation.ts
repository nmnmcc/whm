/** How the pages belong together, and who sees the links to them. */
import { Array, Option } from "effect";

import { type CustomerSession, mayAccess } from "#domain/Access";
import type { SiteView } from "#domain/Site";
import { type ContactPermission, mayRead } from "#domain/Vocabulary";
import type { CustomerTexts } from "#localization/catalogs/en/customer/index";

import { CustomerRoute } from "./routes.ts";

type Tag = CustomerRoute["_tag"];
export type Area = keyof CustomerTexts["frame"]["areas"];

/** A page that is always there, so that a link can lead to it from anywhere. */
interface Entry {
  readonly tag: keyof CustomerTexts["titles"];
  readonly href: () => string;
  readonly needs: ContactPermission | "any" | "owner";
}

const tabs: Readonly<Record<Area, ReadonlyArray<Entry>>> = {
  services: [
    { tag: "Services", href: CustomerRoute.Services.href, needs: "services" },
    { tag: "Orders", href: CustomerRoute.Orders.href, needs: "orders" },
  ],
  domains: [{ tag: "Domains", href: CustomerRoute.Domains.href, needs: "domains" }],
  billing: [
    { tag: "Invoices", href: CustomerRoute.Invoices.href, needs: "billing" },
    { tag: "Credit", href: CustomerRoute.Credit.href, needs: "billing" },
    { tag: "PayMethods", href: CustomerRoute.PayMethods.href, needs: "billing" },
    { tag: "Quotes", href: CustomerRoute.Quotes.href, needs: "billing" },
    { tag: "Affiliate", href: CustomerRoute.Affiliate.href, needs: "billing" },
  ],
  support: [{ tag: "Tickets", href: CustomerRoute.Tickets.href, needs: "support" }],
  account: [
    { tag: "Account", href: CustomerRoute.Account.href, needs: "profile" },
    { tag: "Security", href: CustomerRoute.Security.href, needs: "any" },
    { tag: "Contacts", href: CustomerRoute.Contacts.href, needs: "owner" },
    { tag: "Mails", href: CustomerRoute.Mails.href, needs: "owner" },
  ],
};

/** The pages for which nobody needs to sign in, unless the operator wants it. */
const open: ReadonlyArray<Entry> = [
  { tag: "Store", href: CustomerRoute.Store.href, needs: "any" },
  { tag: "DomainSearch", href: CustomerRoute.DomainSearch.href, needs: "any" },
  { tag: "Help", href: CustomerRoute.Help.href, needs: "any" },
  { tag: "News", href: CustomerRoute.News.href, needs: "any" },
  { tag: "Status", href: CustomerRoute.Status.href, needs: "any" },
];

export const openFor = (session: CustomerSession | null, site: SiteView): ReadonlyArray<Entry> =>
  Array.filter(open, ({ tag }) => tag !== "Status" || mayRead(site.networkReaders, session !== null));

/** The area of each page that is in one. */
const areaOf: Partial<Record<Tag, Area>> = {
  Services: "services",
  Service: "services",
  ServiceUpgrade: "services",
  Orders: "services",
  Order: "services",
  Domains: "domains",
  Domain: "domains",
  Invoices: "billing",
  Invoice: "billing",
  Credit: "billing",
  PayMethods: "billing",
  Quotes: "billing",
  Quote: "billing",
  Affiliate: "billing",
  Tickets: "support",
  NewTicket: "support",
  Ticket: "support",
  Account: "account",
  Security: "account",
  Contacts: "account",
  Mails: "account",
  Mail: "account",
};

const areas: ReadonlyArray<Area> = ["services", "domains", "billing", "support", "account"];

export interface Place {
  readonly area: Area;
  readonly href: string;
  readonly isCurrent: boolean;
  readonly entries: ReadonlyArray<Entry>;
}

/** The areas that someone who is signed in gets to, each with its pages. */
export const placesFor = (session: CustomerSession, site: SiteView, { _tag }: CustomerRoute): ReadonlyArray<Place> =>
  Array.flatMap(areas, (area) => {
    const entries = Array.filter(
      tabs[area],
      ({ needs, tag }) => mayAccess(session, needs) && (tag !== "Affiliate" || site.affiliates),
    );
    return Option.match(Array.head(entries), {
      onNone: () => [],
      onSome: ({ href }) => [{ area, href: href(), isCurrent: areaOf[_tag] === area, entries }],
    });
  });
