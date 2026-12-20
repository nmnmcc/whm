/** How the pages for staff belong together, and who sees the links to them. */
import { Array, String } from "effect";

import { grants, type StaffSession } from "#domain/Access";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { needs, StaffRoute } from "./routes.ts";

type Area = keyof StaffTexts["frame"]["areas"];

interface Entry {
  readonly tag: keyof StaffTexts["titles"];
  readonly href: () => string;
}

interface Section {
  readonly area: Area;
  readonly icon: string;
  readonly entries: ReadonlyArray<Entry>;
}

const entry = (tag: Entry["tag"], route: { readonly href: () => string }): Entry => ({
  tag,
  href: route.href,
});

const all: ReadonlyArray<Section> = [
  {
    area: "customers",
    icon: "group",
    entries: [
      entry("Customers", StaffRoute.Customers),
      entry("CustomerGroups", StaffRoute.CustomerGroups),
      entry("Mailings", StaffRoute.Mailings),
    ],
  },
  {
    area: "sales",
    icon: "shopping_bag",
    entries: [
      entry("Orders", StaffRoute.Orders),
      entry("Services", StaffRoute.Services),
      entry("Domains", StaffRoute.Domains),
      entry("CancelRequests", StaffRoute.CancelRequests),
      entry("Upgrades", StaffRoute.Upgrades),
    ],
  },
  {
    area: "billing",
    icon: "receipt_long",
    entries: [
      entry("Invoices", StaffRoute.Invoices),
      entry("Transactions", StaffRoute.Transactions),
      entry("Quotes", StaffRoute.Quotes),
      entry("Affiliates", StaffRoute.Affiliates),
    ],
  },
  {
    area: "support",
    icon: "support_agent",
    entries: [
      entry("Tickets", StaffRoute.Tickets),
      entry("CannedReplies", StaffRoute.CannedReplies),
      entry("Departments", StaffRoute.Departments),
    ],
  },
  {
    area: "content",
    icon: "article",
    entries: [
      entry("Announcements", StaffRoute.Announcements),
      entry("Articles", StaffRoute.Articles),
      entry("Categories", StaffRoute.Categories),
      entry("NetworkIssues", StaffRoute.NetworkIssues),
    ],
  },
  {
    area: "catalog",
    icon: "inventory_2",
    entries: [
      entry("Products", StaffRoute.Products),
      entry("ProductGroups", StaffRoute.ProductGroups),
      entry("Addons", StaffRoute.Addons),
      entry("OptionGroups", StaffRoute.OptionGroups),
      entry("Promotions", StaffRoute.Promotions),
      entry("Extensions", StaffRoute.Extensions),
    ],
  },
  {
    area: "setup",
    icon: "settings",
    entries: [
      entry("Settings", StaffRoute.Settings),
      entry("Servers", StaffRoute.Servers),
      entry("Gateways", StaffRoute.Gateways),
      entry("Registrars", StaffRoute.Registrars),
      entry("Currencies", StaffRoute.Currencies),
      entry("TaxRules", StaffRoute.TaxRules),
      entry("Authorities", StaffRoute.Authorities),
      entry("MailTemplates", StaffRoute.MailTemplates),
      entry("WelcomeTemplates", StaffRoute.WelcomeTemplates),
      entry("Admins", StaffRoute.Admins),
      entry("Roles", StaffRoute.Roles),
      entry("ApiKeys", StaffRoute.ApiKeys),
    ],
  },
  { area: "reports", icon: "monitoring", entries: [entry("Reports", StaffRoute.Reports)] },
  {
    area: "logs",
    icon: "history",
    entries: [
      entry("Activities", StaffRoute.Activities),
      entry("ModuleCalls", StaffRoute.ModuleCalls),
      entry("Mails", StaffRoute.Mails),
      entry("Failures", StaffRoute.Failures),
    ],
  },
];

/** Whether an administrator may see a page. */
export const maySee = ({ permissions }: StaffSession, tag: StaffRoute["_tag"]): boolean => {
  const needed = needs[tag];
  return needed === "any" || Array.every(Array.ensure(needed), (each) => grants(permissions, each));
};

/** The places that an administrator gets to. */
export const sectionsFor = (session: StaffSession): ReadonlyArray<Section> =>
  Array.filter(
    Array.map(all, (section) => ({
      ...section,
      entries: Array.filter(section.entries, ({ tag }) => maySee(session, tag)),
    })),
    ({ entries }) => Array.isReadonlyArrayNonEmpty(entries),
  );

interface Linked extends Entry {
  readonly icon: string;
}

/** The pages about whoever is signed in. */
export const own: ReadonlyArray<Linked> = [
  { ...entry("Profile", StaffRoute.Profile), icon: "person" },
  { ...entry("Security", StaffRoute.Security), icon: "lock" },
  { ...entry("OwnKeys", StaffRoute.OwnKeys), icon: "key" },
];

const made: ReadonlyArray<Linked> = [
  { ...entry("NewCustomer", StaffRoute.NewCustomer), icon: "person_add" },
  { ...entry("NewQuote", StaffRoute.NewQuote), icon: "request_quote" },
  { ...entry("NewTicket", StaffRoute.NewTicket), icon: "support_agent" },
];

/** What staff make every day, wherever they are. */
export const madeBy = (session: StaffSession): ReadonlyArray<Linked> =>
  Array.filter(made, ({ tag }) => maySee(session, tag));

/** Whether a link leads to the page that is shown, or to the list that it belongs to, unless it has a link of its own. */
export const currentFor = ({ href }: Entry, path: string): "page" | "true" | undefined =>
  path === href()
    ? "page"
    : String.startsWith(`${href()}/`)(path) && !Array.some(own, (other) => other.href() === path)
      ? "true"
      : undefined;
