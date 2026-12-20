/** How the pages for staff belong together, and who sees the links to them. */
import { Array, String } from "effect";

import type { StaffSession } from "#domain/Access";
import { grants } from "#domain/Permission";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { needs, StaffRoute } from "./routes.ts";

type Area = keyof StaffTexts["frame"]["areas"];

export interface Entry {
  readonly tag: keyof StaffTexts["titles"];
  readonly href: () => string;
}

interface Section {
  readonly area: Area;
  readonly entries: ReadonlyArray<Entry>;
}

const entry = (tag: Entry["tag"], route: { readonly href: () => string }): Entry => ({
  tag,
  href: route.href,
});

const all: ReadonlyArray<Section> = [
  {
    area: "customers",
    entries: [
      entry("Customers", StaffRoute.Customers),
      entry("CustomerGroups", StaffRoute.CustomerGroups),
      entry("Users", StaffRoute.Users),
      entry("Mailings", StaffRoute.Mailings),
    ],
  },
  {
    area: "sales",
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
    entries: [
      entry("Invoices", StaffRoute.Invoices),
      entry("Transactions", StaffRoute.Transactions),
      entry("Quotes", StaffRoute.Quotes),
      entry("Affiliates", StaffRoute.Affiliates),
    ],
  },
  {
    area: "support",
    entries: [
      entry("Tickets", StaffRoute.Tickets),
      entry("CannedReplies", StaffRoute.CannedReplies),
      entry("Departments", StaffRoute.Departments),
    ],
  },
  {
    area: "content",
    entries: [
      entry("Announcements", StaffRoute.Announcements),
      entry("Articles", StaffRoute.Articles),
      entry("Categories", StaffRoute.Categories),
      entry("NetworkIssues", StaffRoute.NetworkIssues),
    ],
  },
  {
    area: "catalog",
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
    entries: [
      entry("Settings", StaffRoute.Settings),
      entry("Servers", StaffRoute.Servers),
      entry("Gateways", StaffRoute.Gateways),
      entry("Registrars", StaffRoute.Registrars),
      entry("Currencies", StaffRoute.Currencies),
      entry("TaxRules", StaffRoute.TaxRules),
      entry("Blocks", StaffRoute.Blocks),
      entry("MailDomains", StaffRoute.MailDomains),
      entry("Captcha", StaffRoute.Captcha),
      entry("IdentityProviders", StaffRoute.IdentityProviders),
      entry("Applications", StaffRoute.Applications),
      entry("MailTemplates", StaffRoute.MailTemplates),
      entry("WelcomeTemplates", StaffRoute.WelcomeTemplates),
      entry("Admins", StaffRoute.Admins),
      entry("Roles", StaffRoute.Roles),
      entry("ApiKeys", StaffRoute.ApiKeys),
    ],
  },
  { area: "reports", entries: [entry("Reports", StaffRoute.Reports)] },
  {
    area: "logs",
    entries: [
      entry("Activities", StaffRoute.Activities),
      entry("ModuleCalls", StaffRoute.ModuleCalls),
      entry("Mails", StaffRoute.Mails),
      entry("Failures", StaffRoute.Failures),
    ],
  },
];

/** Whether an administrator may see a page. */
export const maySee = ({ needsSecondStep, permissions }: StaffSession, tag: StaffRoute["_tag"]): boolean => {
  const needed = needs[tag];
  if (needed === "self") return true;
  return (
    !needsSecondStep && (needed === "any" || Array.every(Array.ensure(needed), (each) => grants(permissions, each)))
  );
};

/** The places that an administrator gets to. */
export const sectionsFor = (session: StaffSession): ReadonlyArray<Section> =>
  Array.filter(
    Array.map(all, ({ area, entries }) => ({
      area,
      entries: Array.filter(entries, ({ tag }) => maySee(session, tag)),
    })),
    ({ entries }) => Array.isReadonlyArrayNonEmpty(entries),
  );

const own: ReadonlyArray<Entry> = [
  entry("Profile", StaffRoute.Profile),
  entry("Security", StaffRoute.Security),
  entry("OwnKeys", StaffRoute.OwnKeys),
];

/** The places that are about the administrator themselves. */
export const ownFor = (session: StaffSession): ReadonlyArray<Entry> =>
  Array.filter(own, ({ tag }) => maySee(session, tag));

/** Whether a link leads to the page that is shown, or to the list that it belongs to, unless it has a link of its own. */
export const currentFor = ({ href }: Entry, path: string): "page" | "true" | undefined =>
  path === href()
    ? "page"
    : String.startsWith(`${href()}/`)(path) && !Array.some(own, (other) => other.href() === path)
      ? "true"
      : undefined;
