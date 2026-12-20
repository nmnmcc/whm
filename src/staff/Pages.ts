/** The pages. Each has what only it needs in a file of its own, which the browser loads when it gets there. */
import { Component } from "effect/ui";
import type { Html } from "effect/ui/html";

import { arriving } from "#components/Loaded";
import { Page } from "#components/Page";
import type { Wording } from "#components/Words";

import { StaffRoute } from "./routes.ts";

export const pages = {
  Overview: Component.lazy("Overview", () => import("./pages/overview/Overview.ts").then((file) => file.Overview)),
  SignIn: Component.lazy("SignIn", () => import("./pages/entrance/SignIn.ts").then((file) => file.SignIn)),
  ForgotPassword: Component.lazy("ForgotPassword", () =>
    import("./pages/entrance/ForgotPassword.ts").then((file) => file.ForgotPassword),
  ),
  Profile: Component.lazy("Profile", () => import("./pages/profile/Profile.ts").then((file) => file.Profile)),
  Security: Component.lazy("Security", () => import("./pages/profile/Security.ts").then((file) => file.Security)),
  OwnKeys: Component.lazy("OwnKeys", () => import("./pages/profile/OwnKeys.ts").then((file) => file.OwnKeys)),
  Customers: Component.lazy("Customers", () => import("./pages/customers/Customers.ts").then((file) => file.Customers)),
  NewCustomer: Component.lazy("NewCustomer", () =>
    import("./pages/customers/NewCustomer.ts").then((file) => file.NewCustomer),
  ),
  Customer: Component.lazy("Customer", () => import("./pages/customers/Customer.ts").then((file) => file.Customer)),
  CustomerProfile: Component.lazy("CustomerProfile", () =>
    import("./pages/customers/CustomerProfile.ts").then((file) => file.CustomerProfile),
  ),
  CustomerContacts: Component.lazy("CustomerContacts", () =>
    import("./pages/customers/CustomerContacts.ts").then((file) => file.CustomerContacts),
  ),
  CustomerTaxId: Component.lazy("CustomerTaxId", () =>
    import("./pages/customers/CustomerTaxId.ts").then((file) => file.CustomerTaxId),
  ),
  CustomerCredit: Component.lazy("CustomerCredit", () =>
    import("./pages/customers/CustomerCredit.ts").then((file) => file.CustomerCredit),
  ),
  CustomerMails: Component.lazy("CustomerMails", () =>
    import("./pages/customers/CustomerMails.ts").then((file) => file.CustomerMails),
  ),
  CustomerMail: Component.lazy("CustomerMail", () =>
    import("./pages/customers/CustomerMail.ts").then((file) => file.CustomerMail),
  ),
  CustomerGroups: Component.lazy("CustomerGroups", () =>
    import("./pages/customers/CustomerGroups.ts").then((file) => file.CustomerGroups),
  ),
  Mailings: Component.lazy("Mailings", () => import("./pages/customers/Mailings.ts").then((file) => file.Mailings)),
  Campaigns: Component.lazy("Campaigns", () => import("./pages/customers/Campaigns.ts").then((file) => file.Campaigns)),
  NewCampaign: Component.lazy("NewCampaign", () =>
    import("./pages/customers/NewCampaign.ts").then((file) => file.NewCampaign),
  ),
  Campaign: Component.lazy("Campaign", () => import("./pages/customers/Campaign.ts").then((file) => file.Campaign)),
  EditCampaign: Component.lazy("EditCampaign", () =>
    import("./pages/customers/EditCampaign.ts").then((file) => file.EditCampaign),
  ),
  FollowUps: Component.lazy("FollowUps", () => import("./pages/customers/FollowUps.ts").then((file) => file.FollowUps)),
  NewFollowUp: Component.lazy("NewFollowUp", () =>
    import("./pages/customers/NewFollowUp.ts").then((file) => file.NewFollowUp),
  ),
  FollowUp: Component.lazy("FollowUp", () => import("./pages/customers/FollowUp.ts").then((file) => file.FollowUp)),
  Orders: Component.lazy("Orders", () => import("./pages/sales/Orders.ts").then((file) => file.Orders)),
  Order: Component.lazy("Order", () => import("./pages/sales/Order.ts").then((file) => file.Order)),
  Services: Component.lazy("Services", () => import("./pages/sales/Services.ts").then((file) => file.Services)),
  Service: Component.lazy("Service", () => import("./pages/sales/Service.ts").then((file) => file.Service)),
  CancelRequests: Component.lazy("CancelRequests", () =>
    import("./pages/sales/CancelRequests.ts").then((file) => file.CancelRequests),
  ),
  Upgrades: Component.lazy("Upgrades", () => import("./pages/sales/Upgrades.ts").then((file) => file.Upgrades)),
  Domains: Component.lazy("Domains", () => import("./pages/sales/Domains.ts").then((file) => file.Domains)),
  Domain: Component.lazy("Domain", () => import("./pages/sales/Domain.ts").then((file) => file.Domain)),
  Invoices: Component.lazy("Invoices", () => import("./pages/billing/Invoices.ts").then((file) => file.Invoices)),
  NewInvoice: Component.lazy("NewInvoice", () =>
    import("./pages/billing/NewInvoice.ts").then((file) => file.NewInvoice),
  ),
  Invoice: Component.lazy("Invoice", () => import("./pages/billing/Invoice.ts").then((file) => file.Invoice)),
  Transactions: Component.lazy("Transactions", () =>
    import("./pages/billing/Transactions.ts").then((file) => file.Transactions),
  ),
  Quotes: Component.lazy("Quotes", () => import("./pages/billing/Quotes.ts").then((file) => file.Quotes)),
  NewQuote: Component.lazy("NewQuote", () => import("./pages/billing/NewQuote.ts").then((file) => file.NewQuote)),
  Quote: Component.lazy("Quote", () => import("./pages/billing/Quote.ts").then((file) => file.Quote)),
  Affiliates: Component.lazy("Affiliates", () =>
    import("./pages/billing/Affiliates.ts").then((file) => file.Affiliates),
  ),
  Affiliate: Component.lazy("Affiliate", () => import("./pages/billing/Affiliate.ts").then((file) => file.Affiliate)),
  Tickets: Component.lazy("Tickets", () => import("./pages/support/Tickets.ts").then((file) => file.Tickets)),
  NewTicket: Component.lazy("NewTicket", () => import("./pages/support/NewTicket.ts").then((file) => file.NewTicket)),
  Ticket: Component.lazy("Ticket", () => import("./pages/support/Ticket.ts").then((file) => file.Ticket)),
  CannedReplies: Component.lazy("CannedReplies", () =>
    import("./pages/support/CannedReplies.ts").then((file) => file.CannedReplies),
  ),
  MailFilters: Component.lazy("MailFilters", () =>
    import("./pages/support/MailFilters.ts").then((file) => file.MailFilters),
  ),
  Departments: Component.lazy("Departments", () =>
    import("./pages/support/Departments.ts").then((file) => file.Departments),
  ),
  Announcements: Component.lazy("Announcements", () =>
    import("./pages/content/Announcements.ts").then((file) => file.Announcements),
  ),
  Articles: Component.lazy("Articles", () => import("./pages/content/Articles.ts").then((file) => file.Articles)),
  NewArticle: Component.lazy("NewArticle", () =>
    import("./pages/content/NewArticle.ts").then((file) => file.NewArticle),
  ),
  Article: Component.lazy("Article", () => import("./pages/content/Article.ts").then((file) => file.Article)),
  Categories: Component.lazy("Categories", () =>
    import("./pages/content/Categories.ts").then((file) => file.Categories),
  ),
  NetworkIssues: Component.lazy("NetworkIssues", () =>
    import("./pages/content/NetworkIssues.ts").then((file) => file.NetworkIssues),
  ),
  Products: Component.lazy("Products", () => import("./pages/catalog/Products.ts").then((file) => file.Products)),
  NewProduct: Component.lazy("NewProduct", () =>
    import("./pages/catalog/NewProduct.ts").then((file) => file.NewProduct),
  ),
  Product: Component.lazy("Product", () => import("./pages/catalog/Product.ts").then((file) => file.Product)),
  ProductGroups: Component.lazy("ProductGroups", () =>
    import("./pages/catalog/ProductGroups.ts").then((file) => file.ProductGroups),
  ),
  Addons: Component.lazy("Addons", () => import("./pages/catalog/Addons.ts").then((file) => file.Addons)),
  NewAddon: Component.lazy("NewAddon", () => import("./pages/catalog/NewAddon.ts").then((file) => file.NewAddon)),
  Addon: Component.lazy("Addon", () => import("./pages/catalog/Addon.ts").then((file) => file.Addon)),
  OptionGroups: Component.lazy("OptionGroups", () =>
    import("./pages/catalog/OptionGroups.ts").then((file) => file.OptionGroups),
  ),
  NewOptionGroup: Component.lazy("NewOptionGroup", () =>
    import("./pages/catalog/NewOptionGroup.ts").then((file) => file.NewOptionGroup),
  ),
  OptionGroup: Component.lazy("OptionGroup", () =>
    import("./pages/catalog/OptionGroup.ts").then((file) => file.OptionGroup),
  ),
  Promotions: Component.lazy("Promotions", () =>
    import("./pages/catalog/Promotions.ts").then((file) => file.Promotions),
  ),
  NewPromotion: Component.lazy("NewPromotion", () =>
    import("./pages/catalog/NewPromotion.ts").then((file) => file.NewPromotion),
  ),
  Promotion: Component.lazy("Promotion", () => import("./pages/catalog/Promotion.ts").then((file) => file.Promotion)),
  Extensions: Component.lazy("Extensions", () =>
    import("./pages/catalog/Extensions.ts").then((file) => file.Extensions),
  ),
  NewExtension: Component.lazy("NewExtension", () =>
    import("./pages/catalog/NewExtension.ts").then((file) => file.NewExtension),
  ),
  Extension: Component.lazy("Extension", () => import("./pages/catalog/Extension.ts").then((file) => file.Extension)),
  Setup: Component.lazy("Setup", () => import("./pages/setup/Setup.ts").then((file) => file.Setup)),
  Settings: Component.lazy("Settings", () => import("./pages/setup/Settings.ts").then((file) => file.Settings)),
  Servers: Component.lazy("Servers", () => import("./pages/setup/Servers.ts").then((file) => file.Servers)),
  NewServer: Component.lazy("NewServer", () => import("./pages/setup/NewServer.ts").then((file) => file.NewServer)),
  Server: Component.lazy("Server", () => import("./pages/setup/Server.ts").then((file) => file.Server)),
  MailAccounts: Component.lazy("MailAccounts", () =>
    import("./pages/setup/MailAccounts.ts").then((file) => file.MailAccounts),
  ),
  NewMailAccount: Component.lazy("NewMailAccount", () =>
    import("./pages/setup/NewMailAccount.ts").then((file) => file.NewMailAccount),
  ),
  MailAccount: Component.lazy("MailAccount", () =>
    import("./pages/setup/MailAccount.ts").then((file) => file.MailAccount),
  ),
  Gateways: Component.lazy("Gateways", () => import("./pages/setup/Gateways.ts").then((file) => file.Gateways)),
  Registrars: Component.lazy("Registrars", () => import("./pages/setup/Registrars.ts").then((file) => file.Registrars)),
  Currencies: Component.lazy("Currencies", () => import("./pages/setup/Currencies.ts").then((file) => file.Currencies)),
  UnionTaxRules: Component.lazy("UnionTaxRules", () =>
    import("./pages/setup/UnionTaxRules.ts").then((file) => file.UnionTaxRules),
  ),
  Authorities: Component.lazy("Authorities", () =>
    import("./pages/setup/Authorities.ts").then((file) => file.Authorities),
  ),
  TaxRules: Component.lazy("TaxRules", () => import("./pages/setup/TaxRules.ts").then((file) => file.TaxRules)),
  MailTemplates: Component.lazy("MailTemplates", () =>
    import("./pages/setup/MailTemplates.ts").then((file) => file.MailTemplates),
  ),
  MailTemplate: Component.lazy("MailTemplate", () =>
    import("./pages/setup/MailTemplate.ts").then((file) => file.MailTemplate),
  ),
  OwnTemplates: Component.lazy("OwnTemplates", () =>
    import("./pages/setup/OwnTemplates.ts").then((file) => file.OwnTemplates),
  ),
  Hooks: Component.lazy("Hooks", () => import("./pages/setup/Hooks.ts").then((file) => file.Hooks)),
  NewHook: Component.lazy("NewHook", () => import("./pages/setup/NewHook.ts").then((file) => file.NewHook)),
  Hook: Component.lazy("Hook", () => import("./pages/setup/Hook.ts").then((file) => file.Hook)),
  HookDelivery: Component.lazy("HookDelivery", () =>
    import("./pages/setup/HookDelivery.ts").then((file) => file.HookDelivery),
  ),
  Admins: Component.lazy("Admins", () => import("./pages/setup/Admins.ts").then((file) => file.Admins)),
  Roles: Component.lazy("Roles", () => import("./pages/setup/Roles.ts").then((file) => file.Roles)),
  ApiKeys: Component.lazy("ApiKeys", () => import("./pages/setup/ApiKeys.ts").then((file) => file.ApiKeys)),
  Reports: Component.lazy("Reports", () => import("./pages/reports/Reports.ts").then((file) => file.Reports)),
  Report: Component.lazy("Report", () => import("./pages/reports/Report.ts").then((file) => file.Report)),
  Activities: Component.lazy("Activities", () => import("./pages/logs/Activities.ts").then((file) => file.Activities)),
  ModuleCalls: Component.lazy("ModuleCalls", () =>
    import("./pages/logs/ModuleCalls.ts").then((file) => file.ModuleCalls),
  ),
  Mails: Component.lazy("Mails", () => import("./pages/logs/Mails.ts").then((file) => file.Mails)),
  Mail: Component.lazy("Mail", () => import("./pages/logs/Mail.ts").then((file) => file.Mail)),
  Calendar: Component.lazy("Calendar", () => import("./pages/planning/Calendar.ts").then((file) => file.Calendar)),
  Todos: Component.lazy("Todos", () => import("./pages/planning/Todos.ts").then((file) => file.Todos)),
  Board: Component.lazy("Board", () => import("./pages/planning/Board.ts").then((file) => file.Board)),
  Notebook: Component.lazy("Notebook", () => import("./pages/planning/Notebook.ts").then((file) => file.Notebook)),
  Search: Component.lazy("Search", () => import("./pages/overview/Search.ts").then((file) => file.Search)),
  Health: Component.lazy("Health", () => import("./pages/overview/Health.ts").then((file) => file.Health)),
  FirstSteps: Component.lazy("FirstSteps", () =>
    import("./pages/overview/FirstSteps.ts").then((file) => file.FirstSteps),
  ),
  DailyWork: Component.lazy("DailyWork", () => import("./pages/logs/DailyWork.ts").then((file) => file.DailyWork)),
  DailyDay: Component.lazy("DailyDay", () => import("./pages/logs/DailyDay.ts").then((file) => file.DailyDay)),
  IncomingMails: Component.lazy("IncomingMails", () =>
    import("./pages/logs/IncomingMails.ts").then((file) => file.IncomingMails),
  ),
  IncomingMail: Component.lazy("IncomingMail", () =>
    import("./pages/logs/IncomingMail.ts").then((file) => file.IncomingMail),
  ),
  Failures: Component.lazy("Failures", () => import("./pages/logs/Failures.ts").then((file) => file.Failures)),
};

/** The page for an address. One with another path is another page, and one with another search is the same. */
export const show = <M>(h: Html.H<M>, words: Wording, at: StaffRoute) => {
  const { common } = words.messages;
  const key = StaffRoute.printPath(at);
  const fallback = arriving(h, words, StaffRoute.print(at));
  const of = <R extends StaffRoute>(route: R) => ({ key, props: { route }, fallback });
  return StaffRoute.match(at, {
    Overview: (route) => pages.Overview(h, of(route)),
    SignIn: (route) => pages.SignIn(h, of(route)),
    ForgotPassword: (route) => pages.ForgotPassword(h, of(route)),
    Profile: (route) => pages.Profile(h, of(route)),
    Security: (route) => pages.Security(h, of(route)),
    OwnKeys: (route) => pages.OwnKeys(h, of(route)),
    Customers: (route) => pages.Customers(h, of(route)),
    NewCustomer: (route) => pages.NewCustomer(h, of(route)),
    Customer: (route) => pages.Customer(h, of(route)),
    CustomerProfile: (route) => pages.CustomerProfile(h, of(route)),
    CustomerContacts: (route) => pages.CustomerContacts(h, of(route)),
    CustomerCredit: (route) => pages.CustomerCredit(h, of(route)),
    CustomerTaxId: (route) => pages.CustomerTaxId(h, of(route)),
    CustomerMails: (route) => pages.CustomerMails(h, of(route)),
    CustomerMail: (route) => pages.CustomerMail(h, of(route)),
    CustomerGroups: (route) => pages.CustomerGroups(h, of(route)),
    Mailings: (route) => pages.Mailings(h, of(route)),
    Campaigns: (route) => pages.Campaigns(h, of(route)),
    NewCampaign: (route) => pages.NewCampaign(h, of(route)),
    Campaign: (route) => pages.Campaign(h, of(route)),
    EditCampaign: (route) => pages.EditCampaign(h, of(route)),
    FollowUps: (route) => pages.FollowUps(h, of(route)),
    NewFollowUp: (route) => pages.NewFollowUp(h, of(route)),
    FollowUp: (route) => pages.FollowUp(h, of(route)),
    Orders: (route) => pages.Orders(h, of(route)),
    Order: (route) => pages.Order(h, of(route)),
    Services: (route) => pages.Services(h, of(route)),
    Service: (route) => pages.Service(h, of(route)),
    CancelRequests: (route) => pages.CancelRequests(h, of(route)),
    Upgrades: (route) => pages.Upgrades(h, of(route)),
    Domains: (route) => pages.Domains(h, of(route)),
    Domain: (route) => pages.Domain(h, of(route)),
    Invoices: (route) => pages.Invoices(h, of(route)),
    NewInvoice: (route) => pages.NewInvoice(h, of(route)),
    Invoice: (route) => pages.Invoice(h, of(route)),
    Transactions: (route) => pages.Transactions(h, of(route)),
    Quotes: (route) => pages.Quotes(h, of(route)),
    NewQuote: (route) => pages.NewQuote(h, of(route)),
    Quote: (route) => pages.Quote(h, of(route)),
    Affiliates: (route) => pages.Affiliates(h, of(route)),
    Affiliate: (route) => pages.Affiliate(h, of(route)),
    Tickets: (route) => pages.Tickets(h, of(route)),
    NewTicket: (route) => pages.NewTicket(h, of(route)),
    Ticket: (route) => pages.Ticket(h, of(route)),
    CannedReplies: (route) => pages.CannedReplies(h, of(route)),
    MailFilters: (route) => pages.MailFilters(h, of(route)),
    Departments: (route) => pages.Departments(h, of(route)),
    Announcements: (route) => pages.Announcements(h, of(route)),
    Articles: (route) => pages.Articles(h, of(route)),
    NewArticle: (route) => pages.NewArticle(h, of(route)),
    Article: (route) => pages.Article(h, of(route)),
    Categories: (route) => pages.Categories(h, of(route)),
    NetworkIssues: (route) => pages.NetworkIssues(h, of(route)),
    Products: (route) => pages.Products(h, of(route)),
    NewProduct: (route) => pages.NewProduct(h, of(route)),
    Product: (route) => pages.Product(h, of(route)),
    ProductGroups: (route) => pages.ProductGroups(h, of(route)),
    Addons: (route) => pages.Addons(h, of(route)),
    NewAddon: (route) => pages.NewAddon(h, of(route)),
    Addon: (route) => pages.Addon(h, of(route)),
    OptionGroups: (route) => pages.OptionGroups(h, of(route)),
    NewOptionGroup: (route) => pages.NewOptionGroup(h, of(route)),
    OptionGroup: (route) => pages.OptionGroup(h, of(route)),
    Promotions: (route) => pages.Promotions(h, of(route)),
    NewPromotion: (route) => pages.NewPromotion(h, of(route)),
    Promotion: (route) => pages.Promotion(h, of(route)),
    Extensions: (route) => pages.Extensions(h, of(route)),
    NewExtension: (route) => pages.NewExtension(h, of(route)),
    Extension: (route) => pages.Extension(h, of(route)),
    Setup: (route) => pages.Setup(h, of(route)),
    Settings: (route) => pages.Settings(h, of(route)),
    Servers: (route) => pages.Servers(h, of(route)),
    NewServer: (route) => pages.NewServer(h, of(route)),
    Server: (route) => pages.Server(h, of(route)),
    MailAccounts: (route) => pages.MailAccounts(h, of(route)),
    NewMailAccount: (route) => pages.NewMailAccount(h, of(route)),
    MailAccount: (route) => pages.MailAccount(h, of(route)),
    Gateways: (route) => pages.Gateways(h, of(route)),
    Registrars: (route) => pages.Registrars(h, of(route)),
    Currencies: (route) => pages.Currencies(h, of(route)),
    TaxRules: (route) => pages.TaxRules(h, of(route)),
    UnionTaxRules: (route) => pages.UnionTaxRules(h, of(route)),
    Authorities: (route) => pages.Authorities(h, of(route)),
    MailTemplates: (route) => pages.MailTemplates(h, of(route)),
    MailTemplate: (route) => pages.MailTemplate(h, of(route)),
    Hooks: (route) => pages.Hooks(h, of(route)),
    NewHook: (route) => pages.NewHook(h, of(route)),
    Hook: (route) => pages.Hook(h, of(route)),
    HookDelivery: (route) => pages.HookDelivery(h, of(route)),
    OwnTemplates: (route) => pages.OwnTemplates(h, of(route)),
    Admins: (route) => pages.Admins(h, of(route)),
    Roles: (route) => pages.Roles(h, of(route)),
    ApiKeys: (route) => pages.ApiKeys(h, of(route)),
    Reports: (route) => pages.Reports(h, of(route)),
    Report: (route) => pages.Report(h, of(route)),
    Activities: (route) => pages.Activities(h, of(route)),
    ModuleCalls: (route) => pages.ModuleCalls(h, of(route)),
    Mails: (route) => pages.Mails(h, of(route)),
    Mail: (route) => pages.Mail(h, of(route)),
    Calendar: (route) => pages.Calendar(h, of(route)),
    Todos: (route) => pages.Todos(h, of(route)),
    Board: (route) => pages.Board(h, of(route)),
    Notebook: (route) => pages.Notebook(h, of(route)),
    Search: (route) => pages.Search(h, of(route)),
    Health: (route) => pages.Health(h, of(route)),
    FirstSteps: (route) => pages.FirstSteps(h, of(route)),
    DailyWork: (route) => pages.DailyWork(h, of(route)),
    DailyDay: (route) => pages.DailyDay(h, of(route)),
    IncomingMails: (route) => pages.IncomingMails(h, of(route)),
    IncomingMail: (route) => pages.IncomingMail(h, of(route)),
    Failures: (route) => pages.Failures(h, of(route)),
    NotFound: () =>
      Page(h, {
        key,
        props: { title: common.missingPage.title, isPrivate: true },
        view: (page) => h.section.class("stack").children(page.title(h.h1), h.p(common.missingPage.text)),
      }),
  });
};
