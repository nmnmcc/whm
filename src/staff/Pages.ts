/** The pages. Each has what only it needs in a file of its own, which the browser loads when it gets there. */
import { Component } from "effect/ui";
import type { Html } from "effect/ui/html";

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
  Settings: Component.lazy("Settings", () => import("./pages/setup/Settings.ts").then((file) => file.Settings)),
  Servers: Component.lazy("Servers", () => import("./pages/setup/Servers.ts").then((file) => file.Servers)),
  NewServer: Component.lazy("NewServer", () => import("./pages/setup/NewServer.ts").then((file) => file.NewServer)),
  Server: Component.lazy("Server", () => import("./pages/setup/Server.ts").then((file) => file.Server)),
  Gateways: Component.lazy("Gateways", () => import("./pages/setup/Gateways.ts").then((file) => file.Gateways)),
  Registrars: Component.lazy("Registrars", () => import("./pages/setup/Registrars.ts").then((file) => file.Registrars)),
  Currencies: Component.lazy("Currencies", () => import("./pages/setup/Currencies.ts").then((file) => file.Currencies)),
  TaxRules: Component.lazy("TaxRules", () => import("./pages/setup/TaxRules.ts").then((file) => file.TaxRules)),
  MailTemplates: Component.lazy("MailTemplates", () =>
    import("./pages/setup/MailTemplates.ts").then((file) => file.MailTemplates),
  ),
  MailTemplate: Component.lazy("MailTemplate", () =>
    import("./pages/setup/MailTemplate.ts").then((file) => file.MailTemplate),
  ),
  WelcomeTemplates: Component.lazy("WelcomeTemplates", () =>
    import("./pages/setup/WelcomeTemplates.ts").then((file) => file.WelcomeTemplates),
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
  Failures: Component.lazy("Failures", () => import("./pages/logs/Failures.ts").then((file) => file.Failures)),
};

/** The page for an address. One with another path is another page, and one with another search is the same. */
export const show = <M>(h: Html.H<M>, { messages: { common } }: Wording, at: StaffRoute) => {
  const key = StaffRoute.printPath(at);
  return StaffRoute.match(at, {
    Overview: (route) => pages.Overview(h, { key, props: { route } }),
    SignIn: (route) => pages.SignIn(h, { key, props: { route } }),
    ForgotPassword: (route) => pages.ForgotPassword(h, { key, props: { route } }),
    Profile: (route) => pages.Profile(h, { key, props: { route } }),
    Security: (route) => pages.Security(h, { key, props: { route } }),
    OwnKeys: (route) => pages.OwnKeys(h, { key, props: { route } }),
    Customers: (route) => pages.Customers(h, { key, props: { route } }),
    NewCustomer: (route) => pages.NewCustomer(h, { key, props: { route } }),
    Customer: (route) => pages.Customer(h, { key, props: { route } }),
    CustomerProfile: (route) => pages.CustomerProfile(h, { key, props: { route } }),
    CustomerContacts: (route) => pages.CustomerContacts(h, { key, props: { route } }),
    CustomerCredit: (route) => pages.CustomerCredit(h, { key, props: { route } }),
    CustomerMails: (route) => pages.CustomerMails(h, { key, props: { route } }),
    CustomerMail: (route) => pages.CustomerMail(h, { key, props: { route } }),
    CustomerGroups: (route) => pages.CustomerGroups(h, { key, props: { route } }),
    Mailings: (route) => pages.Mailings(h, { key, props: { route } }),
    Orders: (route) => pages.Orders(h, { key, props: { route } }),
    Order: (route) => pages.Order(h, { key, props: { route } }),
    Services: (route) => pages.Services(h, { key, props: { route } }),
    Service: (route) => pages.Service(h, { key, props: { route } }),
    CancelRequests: (route) => pages.CancelRequests(h, { key, props: { route } }),
    Upgrades: (route) => pages.Upgrades(h, { key, props: { route } }),
    Domains: (route) => pages.Domains(h, { key, props: { route } }),
    Domain: (route) => pages.Domain(h, { key, props: { route } }),
    Invoices: (route) => pages.Invoices(h, { key, props: { route } }),
    NewInvoice: (route) => pages.NewInvoice(h, { key, props: { route } }),
    Invoice: (route) => pages.Invoice(h, { key, props: { route } }),
    Transactions: (route) => pages.Transactions(h, { key, props: { route } }),
    Quotes: (route) => pages.Quotes(h, { key, props: { route } }),
    NewQuote: (route) => pages.NewQuote(h, { key, props: { route } }),
    Quote: (route) => pages.Quote(h, { key, props: { route } }),
    Affiliates: (route) => pages.Affiliates(h, { key, props: { route } }),
    Affiliate: (route) => pages.Affiliate(h, { key, props: { route } }),
    Tickets: (route) => pages.Tickets(h, { key, props: { route } }),
    NewTicket: (route) => pages.NewTicket(h, { key, props: { route } }),
    Ticket: (route) => pages.Ticket(h, { key, props: { route } }),
    CannedReplies: (route) => pages.CannedReplies(h, { key, props: { route } }),
    Departments: (route) => pages.Departments(h, { key, props: { route } }),
    Announcements: (route) => pages.Announcements(h, { key, props: { route } }),
    Articles: (route) => pages.Articles(h, { key, props: { route } }),
    NewArticle: (route) => pages.NewArticle(h, { key, props: { route } }),
    Article: (route) => pages.Article(h, { key, props: { route } }),
    Categories: (route) => pages.Categories(h, { key, props: { route } }),
    NetworkIssues: (route) => pages.NetworkIssues(h, { key, props: { route } }),
    Products: (route) => pages.Products(h, { key, props: { route } }),
    NewProduct: (route) => pages.NewProduct(h, { key, props: { route } }),
    Product: (route) => pages.Product(h, { key, props: { route } }),
    ProductGroups: (route) => pages.ProductGroups(h, { key, props: { route } }),
    Addons: (route) => pages.Addons(h, { key, props: { route } }),
    NewAddon: (route) => pages.NewAddon(h, { key, props: { route } }),
    Addon: (route) => pages.Addon(h, { key, props: { route } }),
    OptionGroups: (route) => pages.OptionGroups(h, { key, props: { route } }),
    NewOptionGroup: (route) => pages.NewOptionGroup(h, { key, props: { route } }),
    OptionGroup: (route) => pages.OptionGroup(h, { key, props: { route } }),
    Promotions: (route) => pages.Promotions(h, { key, props: { route } }),
    NewPromotion: (route) => pages.NewPromotion(h, { key, props: { route } }),
    Promotion: (route) => pages.Promotion(h, { key, props: { route } }),
    Extensions: (route) => pages.Extensions(h, { key, props: { route } }),
    NewExtension: (route) => pages.NewExtension(h, { key, props: { route } }),
    Extension: (route) => pages.Extension(h, { key, props: { route } }),
    Settings: (route) => pages.Settings(h, { key, props: { route } }),
    Servers: (route) => pages.Servers(h, { key, props: { route } }),
    NewServer: (route) => pages.NewServer(h, { key, props: { route } }),
    Server: (route) => pages.Server(h, { key, props: { route } }),
    Gateways: (route) => pages.Gateways(h, { key, props: { route } }),
    Registrars: (route) => pages.Registrars(h, { key, props: { route } }),
    Currencies: (route) => pages.Currencies(h, { key, props: { route } }),
    TaxRules: (route) => pages.TaxRules(h, { key, props: { route } }),
    MailTemplates: (route) => pages.MailTemplates(h, { key, props: { route } }),
    MailTemplate: (route) => pages.MailTemplate(h, { key, props: { route } }),
    WelcomeTemplates: (route) => pages.WelcomeTemplates(h, { key, props: { route } }),
    Admins: (route) => pages.Admins(h, { key, props: { route } }),
    Roles: (route) => pages.Roles(h, { key, props: { route } }),
    ApiKeys: (route) => pages.ApiKeys(h, { key, props: { route } }),
    Reports: (route) => pages.Reports(h, { key, props: { route } }),
    Report: (route) => pages.Report(h, { key, props: { route } }),
    Activities: (route) => pages.Activities(h, { key, props: { route } }),
    ModuleCalls: (route) => pages.ModuleCalls(h, { key, props: { route } }),
    Mails: (route) => pages.Mails(h, { key, props: { route } }),
    Mail: (route) => pages.Mail(h, { key, props: { route } }),
    Failures: (route) => pages.Failures(h, { key, props: { route } }),
    NotFound: () =>
      Page(h, {
        key,
        props: { title: common.missingPage.title, isPrivate: true },
        view: (page) => h.section.class("stack").children(page.title(h.h1), h.p(common.missingPage.text)),
      }),
  });
};
