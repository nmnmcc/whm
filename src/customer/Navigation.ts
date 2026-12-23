/** How the pages belong together, and who sees the links to them. */
import { Array, Option } from "effect";

import { type CustomerNeed, type CustomerSession, mayAccess } from "#domain/Access";
import type { MenuPage } from "#domain/Front";
import type { SiteView } from "#domain/Site";
import { mayRead } from "#domain/Vocabulary";
import type { CustomerTexts } from "#localization/catalogs/en/customer/index";

import { CustomerRoute } from "./routes.ts";

type Tag = CustomerRoute["_tag"];
export type Area = keyof CustomerTexts["frame"]["areas"];

/** A page that is always there, so that a link can lead to it from anywhere. */
interface Entry {
  readonly tag: keyof CustomerTexts["titles"];
  readonly icon: string;
  readonly href: () => string;
  readonly needs: CustomerNeed;
}

const tabs: Readonly<Record<Area, ReadonlyArray<Entry>>> = {
  services: [
    { tag: "Services", icon: "dns", href: CustomerRoute.Services.href, needs: "services" },
    { tag: "Orders", icon: "receipt", href: CustomerRoute.Orders.href, needs: "orders" },
    { tag: "Projects", icon: "assignment", href: CustomerRoute.Projects.href, needs: "projects" },
  ],
  domains: [{ tag: "Domains", icon: "language", href: CustomerRoute.Domains.href, needs: "domains" }],
  billing: [
    { tag: "Invoices", icon: "receipt_long", href: CustomerRoute.Invoices.href, needs: "billing" },
    { tag: "Corrections", icon: "receipt", href: CustomerRoute.Corrections.href, needs: "billing" },
    { tag: "Credit", icon: "savings", href: CustomerRoute.Credit.href, needs: "billing" },
    { tag: "Statement", icon: "account_balance", href: CustomerRoute.Statement.href, needs: "billing" },
    { tag: "PayMethods", icon: "credit_card", href: CustomerRoute.PayMethods.href, needs: "billing" },
    { tag: "Quotes", icon: "request_quote", href: CustomerRoute.Quotes.href, needs: "quotes" },
    { tag: "Affiliate", icon: "handshake", href: CustomerRoute.Affiliate.href, needs: "affiliate" },
  ],
  support: [{ tag: "Tickets", icon: "support_agent", href: CustomerRoute.Tickets.href, needs: "support" }],
  account: [
    { tag: "Account", icon: "person", href: CustomerRoute.Account.href, needs: "profile" },
    { tag: "Security", icon: "lock", href: CustomerRoute.Security.href, needs: "self" },
    { tag: "Contacts", icon: "group", href: CustomerRoute.Contacts.href, needs: "contacts" },
    { tag: "Mails", icon: "mail", href: CustomerRoute.Mails.href, needs: "mails" },
    { tag: "Files", icon: "folder", href: CustomerRoute.Files.href, needs: "profile" },
    { tag: "Accounts", icon: "switch_account", href: CustomerRoute.Accounts.href, needs: "self" },
  ],
};

/** The pages that everyone may see, unless the operator wants it otherwise. The menu of the operator leads to them. */
export const open: Readonly<Record<MenuPage, { readonly icon: string; readonly href: () => string }>> = {
  Store: { icon: "storefront", href: CustomerRoute.Store.href },
  DomainSearch: { icon: "travel_explore", href: CustomerRoute.DomainSearch.href },
  Help: { icon: "help", href: CustomerRoute.Help.href },
  News: { icon: "campaign", href: CustomerRoute.News.href },
  Status: { icon: "network_check", href: CustomerRoute.Status.href },
};

/** Whether a page is there for whoever visits. */
export const isOpenTo = (page: MenuPage, session: CustomerSession | null, site: SiteView): boolean =>
  page === "Status" ? mayRead(site.networkReaders, session !== null) : page === "DomainSearch" ? site.domains : true;

/** The area of each page that is in one. */
const areaOf: Partial<Record<Tag, Area>> = {
  Services: "services",
  Service: "services",
  ServiceUpgrade: "services",
  ServiceRenewals: "services",
  Orders: "services",
  Order: "services",
  Projects: "services",
  Project: "services",
  Domains: "domains",
  Domain: "domains",
  DomainPart: "domains",
  Renewals: "domains",
  Invoices: "billing",
  Invoice: "billing",
  Corrections: "billing",
  GatherInvoices: "billing",
  JointPayment: "billing",
  Credit: "billing",
  Statement: "billing",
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
  Accounts: "account",
  NewAccount: "account",
  Mails: "account",
  Mail: "account",
  Files: "account",
};

const areas: ReadonlyArray<Area> = ["services", "domains", "billing", "support"];

export interface Place {
  readonly area: Area;
  readonly icon: string;
  readonly href: string;
  readonly isCurrent: boolean;
  readonly entries: ReadonlyArray<Entry>;
}

/** Pages that the operator can do without. */
const isThere = (site: SiteView, tag: Entry["tag"]): boolean =>
  tag === "Affiliate" ? site.affiliates : tag === "Projects" ? site.projectsShown : true;

const reach = (session: CustomerSession, site: SiteView, area: Area): ReadonlyArray<Entry> =>
  Array.filter(tabs[area], ({ needs, tag }) => mayAccess(session, needs) && isThere(site, tag));

/** The areas that someone who is signed in gets to, each with its pages. */
export const placesFor = (session: CustomerSession, site: SiteView, { _tag }: CustomerRoute): ReadonlyArray<Place> =>
  Array.flatMap(areas, (area) => {
    const entries = reach(session, site, area);
    return Option.match(Array.head(entries), {
      onNone: () => [],
      onSome: ({ href, icon }) => [{ area, icon, href: href(), isCurrent: areaOf[_tag] === area, entries }],
    });
  });

/** The pages about the account itself. */
export const ownFor = (session: CustomerSession, site: SiteView): ReadonlyArray<Entry> =>
  reach(session, site, "account");
