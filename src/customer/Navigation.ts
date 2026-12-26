/** How the pages belong together, and who sees the links to them. */
import { Array, Option, pipe, Record, Result, String } from "effect";

import type { IconName } from "#components/Icon";
import { above as nearestAbove, type WaysOn, wordsIn } from "#components/Missing";
import type { Step } from "#components/Place";
import type { Wording } from "#components/Words";
import { type CustomerSession, mayAccess } from "#domain/Access";
import { missingFor } from "#domain/ContactRights";
import type { MenuPage } from "#domain/Front";
import type { CustomerVisit, SiteView } from "#domain/Site";
import { type ContactPermission, mayRead } from "#domain/Vocabulary";
import type { CustomerTexts } from "#localization/catalogs/en/customer/index";
import type { SharedMessages } from "#localization/Messages";

import { CustomerRoute } from "./routes.ts";

type Tag = CustomerRoute["_tag"];
type Area = keyof CustomerTexts["frame"]["areas"];

/** A page that is always there, so that a link can lead to it from anywhere. */
interface Entry {
  readonly tag: keyof CustomerTexts["titles"];
  readonly icon: IconName;
  readonly href: () => string;
  readonly needs: ContactPermission | "self";
}

const pages: Readonly<Record<Area, ReadonlyArray<Entry>>> = {
  products: [
    { tag: "Products", icon: "plan", href: CustomerRoute.Products.href, needs: "services" },
    { tag: "Sites", icon: "globe", href: CustomerRoute.Sites.href, needs: "services" },
    { tag: "Services", icon: "server", href: CustomerRoute.Services.href, needs: "services" },
    { tag: "Domains", icon: "domain", href: CustomerRoute.Domains.href, needs: "domains" },
    { tag: "Orders", icon: "order", href: CustomerRoute.Orders.href, needs: "orders" },
    { tag: "Projects", icon: "note", href: CustomerRoute.Projects.href, needs: "projects" },
  ],
  billing: [
    { tag: "Invoices", icon: "invoice", href: CustomerRoute.Invoices.href, needs: "billing" },
    { tag: "Credit", icon: "currency", href: CustomerRoute.Credit.href, needs: "billing" },
    { tag: "PayMethods", icon: "payment", href: CustomerRoute.PayMethods.href, needs: "billing" },
    { tag: "Quotes", icon: "file", href: CustomerRoute.Quotes.href, needs: "quotes" },
    { tag: "Affiliate", icon: "handshake", href: CustomerRoute.Affiliate.href, needs: "affiliate" },
  ],
  support: [{ tag: "Tickets", icon: "ticket", href: CustomerRoute.Tickets.href, needs: "support" }],
  account: [
    { tag: "Account", icon: "customer", href: CustomerRoute.Account.href, needs: "profile" },
    { tag: "Members", icon: "team", href: CustomerRoute.Members.href, needs: "contacts" },
    { tag: "Security", icon: "lock", href: CustomerRoute.Security.href, needs: "self" },
    { tag: "Contacts", icon: "customer", href: CustomerRoute.Contacts.href, needs: "contacts" },
    { tag: "Mails", icon: "mail", href: CustomerRoute.Mails.href, needs: "mails" },
  ],
};

/** What a page for everyone is called. Whoever is signed in has products and domains, and finds others in the store. */
export const nameOf = ({ titles }: CustomerTexts, session: CustomerSession | null, page: MenuPage): string =>
  session === null && page === "Store"
    ? titles.ProductGroup
    : session === null && page === "DomainSearch"
      ? titles.Domains
      : titles[page];

/** The pages that everyone may see, unless the operator wants it otherwise. The menu of the operator leads to them. */
export const open: Readonly<Record<MenuPage, { readonly icon: IconName; readonly href: () => string }>> = {
  Store: { icon: "cart", href: CustomerRoute.Store.href },
  DomainSearch: { icon: "domain", href: CustomerRoute.DomainSearch.href },
  Help: { icon: "info", href: CustomerRoute.Help.href },
  News: { icon: "announce", href: CustomerRoute.News.href },
  Status: { icon: "webhook", href: CustomerRoute.Status.href },
};

/** Whether a page is there for whoever visits. */
export const isOpenTo = (page: MenuPage, session: CustomerSession | null, site: SiteView): boolean =>
  page === "Status" ? mayRead(site.networkReaders, session !== null) : page === "DomainSearch" ? site.domains : true;

/** The area of each page and the page of the menu to which it belongs, or null for those that are in no area. */
const home: Readonly<Record<Tag, { readonly area: Area; readonly of: Tag } | null>> = {
  Products: { area: "products", of: "Products" },
  Sites: { area: "products", of: "Sites" },
  Services: { area: "products", of: "Services" },
  Site: { area: "products", of: "Sites" },
  SitePart: { area: "products", of: "Sites" },
  NewSiteDomain: { area: "products", of: "Sites" },
  Service: { area: "products", of: "Services" },
  ServicePart: { area: "products", of: "Services" },
  Domains: { area: "products", of: "Domains" },
  Domain: { area: "products", of: "Domains" },
  DomainPart: { area: "products", of: "Domains" },
  DomainServers: { area: "products", of: "Domains" },
  DomainHosts: { area: "products", of: "Domains" },
  Renewals: { area: "products", of: "Products" },
  Orders: { area: "products", of: "Orders" },
  Order: { area: "products", of: "Orders" },
  Projects: { area: "products", of: "Projects" },
  Project: { area: "products", of: "Projects" },
  Invoices: { area: "billing", of: "Invoices" },
  Invoice: { area: "billing", of: "Invoices" },
  JointPayment: { area: "billing", of: "Invoices" },
  BankTransfer: { area: "billing", of: "Invoices" },
  Corrections: { area: "billing", of: "Invoices" },
  Correction: { area: "billing", of: "Invoices" },
  Credit: { area: "billing", of: "Credit" },
  Statement: { area: "billing", of: "Invoices" },
  PayMethods: { area: "billing", of: "PayMethods" },
  Quotes: { area: "billing", of: "Quotes" },
  Quote: { area: "billing", of: "Quotes" },
  Affiliate: { area: "billing", of: "Affiliate" },
  Tickets: { area: "support", of: "Tickets" },
  NewTicket: { area: "support", of: "Tickets" },
  Ticket: { area: "support", of: "Tickets" },
  Help: { area: "support", of: "Help" },
  HelpCategory: { area: "support", of: "Help" },
  Article: { area: "support", of: "Help" },
  News: { area: "support", of: "News" },
  Announcement: { area: "support", of: "News" },
  Status: { area: "support", of: "Status" },
  ConfirmFollowing: { area: "support", of: "Status" },
  ConfirmWait: null,
  NetworkIssue: { area: "support", of: "Status" },
  Account: { area: "account", of: "Account" },
  Members: { area: "account", of: "Members" },
  Member: { area: "account", of: "Members" },
  Contacts: { area: "account", of: "Contacts" },
  Security: { area: "account", of: "Security" },
  Mails: { area: "account", of: "Mails" },
  Files: { area: "account", of: "Mails" },
  Accounts: { area: "account", of: "Accounts" },
  Home: null,
  Store: null,
  ProductGroup: null,
  Product: null,
  DomainSearch: null,
  Whois: null,
  Checkout: null,
  Referral: null,
  SharedPayment: null,
  SharedTransfer: null,
  MethodLink: null,
  SignIn: null,
  SignInWith: null,
  Enter: null,
  Register: null,
  VerifyEmail: null,
  SignInCode: null,
  Recover: null,
  KeepSecondStep: null,
  RestoreEmail: null,
  ChoosePassword: null,
  ForwardConsent: null,
  GuestPanel: null,
  ServicePassword: null,
  Invitation: null,
  Consent: null,
  Unsubscribe: null,
  NotFound: null,
};

const areas = ["products", "billing", "support", "account"] as const satisfies ReadonlyArray<Area>;

/** What everyone may read has its place beside the tickets. */
const readers = ["Help", "News", "Status"] as const satisfies ReadonlyArray<MenuPage>;
export const isAmongSupport = (page: MenuPage): boolean => Array.contains<MenuPage>(readers, page);

/** Some pages the operator can do without, and that of the projects is only for who has some. */
const isThere = (
  { hasProjects }: CustomerSession,
  { affiliates, keepsPayMethods }: SiteView,
  tag: Entry["tag"],
): boolean =>
  tag === "Affiliate" ? affiliates : tag === "Projects" ? hasProjects : tag === "PayMethods" ? keepsPayMethods : true;

/** What somebody may not see has its place in the menu all the same if they can ask for it. */
const reach = (session: CustomerSession, site: SiteView, area: Area): ReadonlyArray<Entry> =>
  Array.filter(
    pages[area],
    ({ needs, tag }) =>
      (mayAccess(session, needs) || Array.contains<string>(missingFor(session), needs)) && isThere(session, site, tag),
  );

/** A page of the menu that somebody in an account may not see, and what they lack for it. */
export interface Lacking {
  readonly tag: Entry["tag"] | "Checkout";
  readonly needed: ContactPermission;
}

/**
 * What keeps a member from a page, if anything does. Whoever has the link to a ticket reads that without being let in, and
 * whoever may not order asks the owner to at the checkout, unless they get to one website only.
 */
export const lacking = (session: CustomerSession | null, route: CustomerRoute): Lacking | null => {
  const isByKey = route._tag === "Ticket" && route.search.key !== undefined;
  if (session === null || isByKey) return null;
  if (route._tag === "Checkout" && !mayAccess(session, "orders") && !mayAccess(session, "whole"))
    return { tag: "Checkout", needed: "orders" };
  return pipe(
    Array.flatten(Record.values(pages)),
    Array.findFirst(({ tag }) => tag === home[route._tag]?.of),
    Option.flatMap(({ needs, tag }) =>
      needs === "self" || mayAccess(session, needs) ? Option.none() : Option.some({ tag, needed: needs }),
    ),
    Option.getOrNull,
  );
};

export interface Place {
  readonly area: Area;
  readonly href: string;
  /** Whether the page that is shown belongs to it. */
  readonly isCurrent: boolean;
  readonly pages: ReadonlyArray<Pick<Entry, "href" | "tag"> & { readonly isCurrent: boolean }>;
}

/** The areas that someone who is signed in gets to, each with its pages. */
export const placesFor = (session: CustomerSession, site: SiteView, { _tag }: CustomerRoute): ReadonlyArray<Place> => {
  const here = home[_tag];
  return Array.flatMap(areas, (area) => {
    const all: ReadonlyArray<Pick<Entry, "href" | "tag">> = [
      ...reach(session, site, area),
      ...(area === "support"
        ? Array.map(
            Array.filter(readers, (page) => isOpenTo(page, session, site)),
            (page) => ({ tag: page, href: open[page].href }),
          )
        : []),
    ];
    // The area leads to the first page that they may see.
    const isSeen = ({ tag }: Pick<Entry, "tag">) =>
      Array.every(pages[area], (entry) => entry.tag !== tag || mayAccess(session, entry.needs));
    return Option.match(
      Option.orElse(Array.findFirst(all, isSeen), () => Array.head(all)),
      {
        onNone: () => [],
        onSome: ({ href }) => [
          {
            area,
            href: href(),
            isCurrent: here?.area === area,
            pages: Array.map(all, (one) => ({ ...one, isCurrent: here?.of === one.tag })),
          },
        ],
      },
    );
  });
};

/** The page of the one thing that a page is a part of. */
const whole = ({ format }: Wording, { titles }: CustomerTexts, route: CustomerRoute): ReadonlyArray<Step> =>
  route._tag === "SitePart" || route._tag === "NewSiteDomain"
    ? [
        {
          label: format.host(route.params.domain),
          href: CustomerRoute.Site.href({ params: { domain: route.params.domain } }),
        },
      ]
    : route._tag === "DomainPart" || route._tag === "DomainServers" || route._tag === "DomainHosts"
      ? [
          {
            label: format.host(route.params.name),
            href: CustomerRoute.Domain.href({ params: { name: route.params.name } }),
          },
        ]
      : route._tag === "ServicePart"
        ? [{ label: titles.Service, href: CustomerRoute.Service.href({ params: { id: route.params.id } }) }]
        : [];

/** The pages above one that has no place in the menu itself. */
export const above = (
  words: Wording,
  texts: CustomerTexts,
  places: ReadonlyArray<Place>,
  route: CustomerRoute,
): ReadonlyArray<Step> => {
  const { frame, titles } = texts;
  const here = Option.getOrNull(Array.findFirst(places, ({ isCurrent }) => isCurrent));
  const page = here === null ? null : Option.getOrNull(Array.findFirst(here.pages, ({ isCurrent }) => isCurrent));
  if (here === null) {
    // Visitors have no areas. What they may read stands below its page in their menu.
    return Array.filterMap(readers, (tag) =>
      tag === home[route._tag]?.of && tag !== route._tag
        ? Result.succeed({ label: titles[tag], href: open[tag].href() })
        : Result.failVoid,
    );
  }
  // The files stand beside the mails, and not below them.
  return page === null || page.tag === route._tag || route._tag === "Files"
    ? []
    : Array.dedupeWith(
        [
          { label: frame.areas[here.area], href: here.href },
          { label: titles[page.tag], href: page.href() },
          ...whole(words, texts, route),
        ],
        (one, other) => one.label === other.label,
      );
};

/** Whether a page says itself where it stands, as it knows more of that than the menu. */
export const isPlaced = ({ _tag }: CustomerRoute): boolean => _tag === "Article" || _tag === "HelpCategory";

/**
 * The pages before the door: they have a form and the name of the company, and no way around them. Most of them are where
 * a mail leads, whether or not somebody is signed in already.
 */
const doors: ReadonlyArray<Tag> = [
  "SignIn",
  "SignInWith",
  "Register",
  "SignInCode",
  "Recover",
  "KeepSecondStep",
  "RestoreEmail",
  "ChoosePassword",
  "ForwardConsent",
  "GuestPanel",
  "ServicePassword",
  "VerifyEmail",
  "Invitation",
  "Enter",
  "Unsubscribe",
  "Consent",
];
export const isDoor = (route: CustomerRoute, session: CustomerSession | null): boolean =>
  // Without its key, all that a visitor can do about a ticket is to have a link sent.
  route._tag === "Ticket" ? session === null && route.search.key === undefined : Array.contains(doors, route._tag);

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
  const near = nearestAbove(
    [...Array.flatten(Record.values(pages)), ...Record.collect(open, (tag, page) => ({ tag, ...page, needs: null }))],
    path,
  );
  const upwards = Option.match(near, {
    onNone: () => [],
    onSome: ({ href, icon, needs, tag }) =>
      needs === null || (session !== null && mayAccess(session, needs) && isThere(session, site, tag))
        ? [{ label: titles[tag], icon, href: href() }]
        : person === null
          ? [
              {
                label: common.signIn,
                icon: "external" as const,
                href: CustomerRoute.SignIn.href({ search: { next: href() } }),
              },
            ]
          : [],
  });
  const isElsewhere = person !== null && (session === null || person.accounts > 1);
  const mayWrite = session === null || mayAccess(session, "support");
  return {
    path,
    links: [
      ...upwards,
      ...(isElsewhere
        ? [
            {
              label: frame.switchAccount,
              icon: "switch" as const,
              href: CustomerRoute.Accounts.href({ search: { next: CustomerRoute.print(route) } }),
            },
          ]
        : []),
      { label: titles.Home, icon: "home" as const, href: CustomerRoute.Home.href() },
      ...(mayWrite ? [{ label: titles.NewTicket, icon: "ticket" as const, href: CustomerRoute.NewTicket.href() }] : []),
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
