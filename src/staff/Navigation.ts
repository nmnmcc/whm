/** How the pages for staff belong together, and who sees the links to them. */
import { Array, Option, Schema, String } from "effect";

import { above, type WaysOn, wordsIn } from "#components/Missing";
import { CustomerRoute } from "#customer/routes";
import type { StaffSession } from "#domain/Access";
import { grants } from "#domain/Permission";
import { Section as Rules } from "#domain/Settings";
import type { SiteView, StaffVisit } from "#domain/Site";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";
import type { SharedMessages } from "#localization/Messages";

import { needs, StaffRoute } from "./routes.ts";

type Area = keyof StaffTexts["frame"]["areas"];

export interface Entry {
  readonly tag: keyof StaffTexts["titles"] & StaffRoute["_tag"];
  readonly href: () => string;
}

interface Section {
  readonly area: Area;
  readonly icon: string;
  /** The page that leads to all others, if there are too many of them to stand side by side. */
  readonly home?: () => string;
  readonly entries: ReadonlyArray<Entry>;
}

const entry = (tag: Entry["tag"], route: { readonly href: () => string }): Entry => ({
  tag,
  href: route.href,
});

interface Linked extends Entry {
  readonly icon: string;
}

type Session = Pick<StaffSession, "permissions" | "needsSecondStep">;
type Hub = StaffTexts["setup"]["hub"];

/** A page on which something is set up. The rules of the operator are one page for each of their sections. */
interface Place extends Linked {
  readonly name: keyof Hub["about"];
}

const isRules = Schema.is(Rules);

export const placeName = ({ settings, titles }: StaffTexts, { name, tag }: Pick<Place, "name" | "tag">): string =>
  isRules(name) ? settings.section[name] : titles[tag];

const rules = (name: Rules, icon: string): Place => ({
  tag: "Settings",
  name,
  icon,
  href: () => StaffRoute.Settings.href({ params: { section: name } }),
});
const place = (
  tag: Extract<keyof Hub["about"], Entry["tag"]>,
  route: { readonly href: () => string },
  icon: string,
): Place => ({ ...entry(tag, route), name: tag, icon });

/** Everything that is set up, by what it is about. */
const setup: ReadonlyArray<{ readonly group: keyof Hub["groups"]; readonly places: ReadonlyArray<Place> }> = [
  {
    group: "company",
    places: [
      place("FirstSteps", StaffRoute.FirstSteps, "checklist"),
      rules("company", "storefront"),
      rules("accounts", "how_to_reg"),
      place("CustomFields", StaffRoute.CustomFields, "dynamic_form"),
      rules("maintenance", "construction"),
      place("Admins", StaffRoute.Admins, "badge"),
      place("Roles", StaffRoute.Roles, "admin_panel_settings"),
      place("ApiKeys", StaffRoute.ApiKeys, "key"),
    ],
  },
  {
    group: "look",
    places: [
      rules("look", "palette"),
      rules("front", "home"),
      rules("frame", "web_asset"),
      place("OwnWords", StaffRoute.OwnWords, "format_quote"),
      rules("documents", "description"),
      rules("web", "query_stats"),
      place("Website", StaffRoute.Website, "code"),
    ],
  },
  {
    group: "money",
    places: [
      rules("invoices", "receipt_long"),
      place("Numbers", StaffRoute.Numbers, "pin"),
      place("Gateways", StaffRoute.Gateways, "credit_card"),
      place("Currencies", StaffRoute.Currencies, "currency_exchange"),
      rules("taxes", "percent"),
      place("TaxRules", StaffRoute.TaxRules, "rule"),
      rules("einvoicing", "receipt"),
      place("AccessPoints", StaffRoute.AccessPoints, "send"),
      place("Authorities", StaffRoute.Authorities, "account_balance"),
      rules("affiliates", "handshake"),
      rules("books", "account_balance_wallet"),
    ],
  },
  {
    group: "delivery",
    places: [
      rules("services", "rocket_launch"),
      place("OrderLabels", StaffRoute.OrderLabels, "label"),
      place("Servers", StaffRoute.Servers, "dns"),
      place("Registrars", StaffRoute.Registrars, "language"),
      rules("domains", "public"),
      rules("automation", "schedule"),
      rules("projects", "assignment"),
      place("ProjectStatuses", StaffRoute.ProjectStatuses, "label_important"),
      place("TaskLists", StaffRoute.TaskLists, "checklist"),
    ],
  },
  {
    group: "security",
    places: [
      rules("security", "shield"),
      place("Blocks", StaffRoute.Blocks, "block"),
      place("MailDomains", StaffRoute.MailDomains, "unsubscribe"),
      place("Captcha", StaffRoute.Captcha, "smart_toy"),
      place("IdentityProviders", StaffRoute.IdentityProviders, "login"),
      place("Applications", StaffRoute.Applications, "apps"),
      place("Plugins", StaffRoute.Plugins, "extension"),
    ],
  },
  {
    group: "contact",
    places: [
      rules("support", "support_agent"),
      place("Departments", StaffRoute.Departments, "groups"),
      place("TicketStatuses", StaffRoute.TicketStatuses, "label"),
      place("TicketRules", StaffRoute.TicketRules, "bolt"),
      rules("mails", "send"),
      place("MailTemplates", StaffRoute.MailTemplates, "mail"),
      place("OwnTemplates", StaffRoute.OwnTemplates, "draft"),
      place("MailAccounts", StaffRoute.MailAccounts, "alternate_email"),
      place("MailFilters", StaffRoute.MailFilters, "filter_alt"),
      rules("content", "campaign"),
      place("Hooks", StaffRoute.Hooks, "webhook"),
    ],
  },
  {
    group: "keeping",
    places: [
      place("Files", StaffRoute.Files, "cloud"),
      place("Backups", StaffRoute.Backups, "backup"),
      rules("retention", "auto_delete"),
    ],
  },
];

interface Log extends Linked {
  readonly tag: keyof StaffTexts["reports"]["logs"];
}

const logs: ReadonlyArray<Log> = [
  { tag: "Health", href: StaffRoute.Health.href, icon: "monitor_heart" },
  { tag: "DailyWork", href: StaffRoute.DailyWork.href, icon: "event_repeat" },
  { tag: "Activities", href: StaffRoute.Activities.href, icon: "history" },
  { tag: "Mails", href: StaffRoute.Mails.href, icon: "outgoing_mail" },
  { tag: "IncomingMails", href: StaffRoute.IncomingMails.href, icon: "inbox" },
  { tag: "ModuleCalls", href: StaffRoute.ModuleCalls.href, icon: "swap_calls" },
  { tag: "Failures", href: StaffRoute.Failures.href, icon: "error" },
  { tag: "Mistakes", href: StaffRoute.Mistakes.href, icon: "bug_report" },
];

const all: ReadonlyArray<Section> = [
  {
    area: "overview",
    icon: "space_dashboard",
    entries: [
      entry("Overview", StaffRoute.Overview),
      entry("Todos", StaffRoute.Todos),
      entry("Calendar", StaffRoute.Calendar),
      entry("Board", StaffRoute.Board),
      entry("Notebook", StaffRoute.Notebook),
    ],
  },
  {
    area: "customers",
    icon: "group",
    entries: [
      entry("Customers", StaffRoute.Customers),
      entry("CustomerGroups", StaffRoute.CustomerGroups),
      entry("Users", StaffRoute.Users),
      entry("Mailings", StaffRoute.Mailings),
      entry("Campaigns", StaffRoute.Campaigns),
      entry("FollowUps", StaffRoute.FollowUps),
    ],
  },
  {
    area: "sales",
    icon: "shopping_bag",
    entries: [
      entry("Orders", StaffRoute.Orders),
      entry("Services", StaffRoute.Services),
      entry("Domains", StaffRoute.Domains),
      entry("DomainFindings", StaffRoute.DomainFindings),
      entry("Whois", StaffRoute.Whois),
      entry("HostedDomains", StaffRoute.HostedDomains),
      entry("CancelRequests", StaffRoute.CancelRequests),
      entry("Upgrades", StaffRoute.Upgrades),
      entry("PriceChange", StaffRoute.PriceChange),
    ],
  },
  {
    area: "billing",
    icon: "receipt_long",
    entries: [
      entry("Invoices", StaffRoute.Invoices),
      entry("Corrections", StaffRoute.Corrections),
      entry("Transactions", StaffRoute.Transactions),
      entry("Disputes", StaffRoute.Disputes),
      entry("Balances", StaffRoute.Balances),
      entry("Billables", StaffRoute.Billables),
      entry("Quotes", StaffRoute.Quotes),
      entry("Affiliates", StaffRoute.Affiliates),
    ],
  },
  {
    area: "support",
    icon: "support_agent",
    entries: [
      entry("Tickets", StaffRoute.Tickets),
      entry("Projects", StaffRoute.Projects),
      entry("CannedReplies", StaffRoute.CannedReplies),
      entry("Announcements", StaffRoute.Announcements),
      entry("Articles", StaffRoute.Articles),
      entry("Categories", StaffRoute.Categories),
      entry("Downloads", StaffRoute.Downloads),
      entry("Pictures", StaffRoute.Pictures),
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
    home: StaffRoute.Setup.href,
    entries: Array.flatMap(setup, ({ places }) => places),
  },
  {
    area: "reports",
    icon: "monitoring",
    home: StaffRoute.Reports.href,
    // Whoever sees neither of them has no use for the page that leads there.
    entries: [
      entry("Report", StaffRoute.Reports),
      entry("Exports", StaffRoute.Exports),
      entry("Books", StaffRoute.Books),
      ...logs,
    ],
  },
];

/** Whether an administrator may see a page. */
export const maySee = ({ needsSecondStep, permissions }: Session, tag: StaffRoute["_tag"]): boolean => {
  const needed = needs[tag];
  if (needed === "self") return true;
  return (
    !needsSecondStep && (needed === "any" || Array.every(Array.ensure(needed), (each) => grants(permissions, each)))
  );
};

type Installation = Pick<SiteView, "projects">;

/** The pages of projects, which nobody sees while the operator does without them. Their rules stay to be found. */
const ofProjects: ReadonlyArray<StaffRoute["_tag"]> = [
  "Projects",
  "NewProject",
  "Project",
  "ProjectStatuses",
  "TaskLists",
];

/** Whether the installation has a page, as the operator has set it up. */
export const isThere = (site: Installation, tag: StaffRoute["_tag"]): boolean =>
  site.projects || !Array.contains(ofProjects, tag);

/** The places that an administrator gets to. */
export const sectionsFor = (session: Session, site: Installation): ReadonlyArray<Section> =>
  Array.filter(
    Array.map(all, (section) => ({
      ...section,
      entries: Array.filter(section.entries, ({ tag }) => maySee(session, tag) && isThere(site, tag)),
    })),
    ({ entries }) => Array.isReadonlyArrayNonEmpty(entries),
  );

/** The places to set something up that an administrator gets to. */
export const setupFor = (session: Session, site: Installation): typeof setup =>
  Array.filter(
    Array.map(setup, ({ group, places }) => ({
      group,
      places: Array.filter(places, ({ tag }) => maySee(session, tag) && isThere(site, tag)),
    })),
    ({ places }) => Array.isReadonlyArrayNonEmpty(places),
  );

/** The logs that an administrator gets to see. */
export const logsFor = (session: Session): typeof logs => Array.filter(logs, ({ tag }) => maySee(session, tag));

/** The pages about whoever is signed in. */
const own: ReadonlyArray<Linked> = [
  { ...entry("Profile", StaffRoute.Profile), icon: "person" },
  { ...entry("Security", StaffRoute.Security), icon: "lock" },
  { ...entry("OwnKeys", StaffRoute.OwnKeys), icon: "key" },
];

/** Those of them that the administrator may see. */
export const ownFor = (session: Session): ReadonlyArray<Linked> => Array.filter(own, ({ tag }) => maySee(session, tag));

/** Something to make, and the page on which it is made, which says who may. */
interface Making {
  readonly tag: keyof StaffTexts["titles"];
  readonly href: () => string;
  readonly icon: string;
  readonly page: StaffRoute["_tag"];
}

const making = (tag: Entry["tag"], route: { readonly href: () => string }, icon: string): Making => ({
  ...entry(tag, route),
  icon,
  page: tag,
});

const made: ReadonlyArray<Making> = [
  making("NewCustomer", StaffRoute.NewCustomer, "person_add"),
  {
    tag: "NewOrder",
    page: "NewOrder",
    icon: "add_shopping_cart",
    href: () => StaffRoute.Orders.href({ search: { edit: "new" } }),
  },
  {
    tag: "NewInvoice",
    page: "NewInvoice",
    icon: "receipt_long",
    href: () => StaffRoute.Invoices.href({ search: { edit: "new" } }),
  },
  making("NewQuote", StaffRoute.NewQuote, "request_quote"),
  making("NewTicket", StaffRoute.NewTicket, "support_agent"),
  { tag: "NewTodo", page: "Todos", icon: "add_task", href: () => StaffRoute.Todos.href({ search: { edit: "new" } }) },
  {
    tag: "NewEvent",
    page: "Calendar",
    icon: "event",
    href: () => StaffRoute.Calendar.href({ search: { edit: "new" } }),
  },
];

/** What staff make every day, wherever they are. */
export const madeBy = (session: Session): ReadonlyArray<Making> =>
  Array.filter(made, ({ page }) => maySee(session, page));

/**
 * Whether a link leads to the page that is shown, or to the list that it belongs to, unless it has a link of its own.
 * The overview is the first page of all, but no list of them.
 */
export const currentFor = ({ href }: Entry, path: string): "page" | "true" | undefined =>
  path === href()
    ? "page"
    : href() !== StaffRoute.Overview.href() &&
        String.startsWith(`${href()}/`)(path) &&
        !Array.some(own, (other) => other.href() === path)
      ? "true"
      : undefined;

/** Where to go on from a page that is missing: to the list in which it would be, and to what finds everything. */
export const waysOn = (
  { titles }: StaffTexts,
  { common }: SharedMessages,
  { session, site }: StaffVisit,
  route: StaffRoute,
): WaysOn => {
  if (session === null) {
    return {
      links: [
        { label: common.signIn, icon: "login", href: StaffRoute.SignIn.href() },
        { label: site.companyName, icon: "home", href: CustomerRoute.Home.href() },
      ],
      search: null,
    };
  }
  const path = StaffRoute.printPath(route);
  const near = above(
    Array.flatMap(sectionsFor(session, site), ({ entries, icon }) => Array.map(entries, (one) => ({ ...one, icon }))),
    path,
  );
  const overview = { label: titles.Overview, icon: "dashboard", href: StaffRoute.Overview.href() };
  return {
    links: [
      ...Array.map(
        Array.filter(Option.toArray(near), ({ tag }) => tag !== "Overview"),
        ({ href, icon, tag }) => ({ label: titles[tag], icon, href: href() }),
      ),
      overview,
      {
        label: titles.Search,
        icon: "search",
        href: StaffRoute.Search.href({ search: { q: wordsIn(String.slice(StaffRoute.Overview.href().length)(path)) } }),
      },
    ],
    search: null,
  };
};
