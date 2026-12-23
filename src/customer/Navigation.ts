/** How the pages belong together, and who sees the links to them. */
import { Array, Option, pipe, Record, String } from "effect";

import { above, type WaysOn, wordsIn } from "#components/Missing";
import { type CustomerNeed, type CustomerSession, mayAccess } from "#domain/Access";
import type { MenuPage } from "#domain/Front";
import type { CustomerVisit, SiteView } from "#domain/Site";
import { mayRead } from "#domain/Vocabulary";
import type { CustomerTexts } from "#localization/catalogs/en/customer/index";
import type { SharedMessages } from "#localization/Messages";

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
const isThere = ({ affiliates, keepsPayMethods, projectsShown }: SiteView, tag: Entry["tag"]): boolean =>
  tag === "Affiliate" ? affiliates : tag === "Projects" ? projectsShown : tag === "PayMethods" ? keepsPayMethods : true;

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

/**
 * Where to go on from a page that is missing: to the list in which it would be, or to sign in for that, to another
 * account to which it may belong, and to whoever can help.
 */
export const waysOn = (
  texts: CustomerTexts,
  { common }: SharedMessages,
  { person, session, site }: Pick<CustomerVisit, "person" | "session" | "site">,
  route: CustomerRoute,
): WaysOn => {
  const { frame, titles } = texts;
  const path = CustomerRoute.printPath(route);
  const near = above(
    [...Array.flatten(Record.values(tabs)), ...Record.collect(open, (tag, page) => ({ tag, ...page, needs: null }))],
    path,
  );
  const upwards = Option.match(near, {
    onNone: () => [],
    onSome: ({ href, icon, needs, tag }) =>
      needs === null || (session !== null && mayAccess(session, needs) && isThere(site, tag))
        ? [{ label: titles[tag], icon, href: href() }]
        : person === null
          ? [{ label: common.signIn, icon: "login", href: CustomerRoute.SignIn.href({ search: { next: href() } }) }]
          : [],
  });
  const isElsewhere = person !== null && (session === null || person.accounts > 1);
  const mayWrite = session === null || mayAccess(session, "support");
  return {
    links: [
      ...upwards,
      ...(isElsewhere
        ? [
            {
              label: frame.switchAccount,
              icon: "switch_account",
              href: CustomerRoute.Accounts.href({ search: { next: CustomerRoute.print(route) } }),
            },
          ]
        : []),
      { label: titles.Home, icon: "home", href: CustomerRoute.Home.href() },
      ...(mayWrite ? [{ label: titles.NewTicket, icon: "support_agent", href: CustomerRoute.NewTicket.href() }] : []),
    ],
    search: {
      address: CustomerRoute.Help.href(),
      label: texts.content.help.search,
      sought: pipe(
        near,
        Option.match({
          onNone: () => wordsIn(String.slice(CustomerRoute.Home.href().length)(path)),
          // Records have no words in their addresses, but the list in which one would be has a name.
          onSome: ({ href, needs, tag }) =>
            (needs === null ? wordsIn(String.slice(href().length)(path)) : "") || titles[tag],
        }),
      ),
    },
  };
};
