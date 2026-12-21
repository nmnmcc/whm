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
  CustomerFiles: Component.lazy("CustomerFiles", () =>
    import("./pages/customers/CustomerFiles.ts").then((file) => file.CustomerFiles),
  ),
  CustomerNotes: Component.lazy("CustomerNotes", () =>
    import("./pages/customers/CustomerNotes.ts").then((file) => file.CustomerNotes),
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
  CustomerHoldings: Component.lazy("CustomerHoldings", () =>
    import("./pages/customers/CustomerHoldings.ts").then((file) => file.CustomerHoldings),
  ),
  CustomerPayMethods: Component.lazy("CustomerPayMethods", () =>
    import("./pages/customers/CustomerPayMethods.ts").then((file) => file.CustomerPayMethods),
  ),
  CustomerStatement: Component.lazy("CustomerStatement", () =>
    import("./pages/customers/CustomerStatement.ts").then((file) => file.CustomerStatement),
  ),
  CustomerData: Component.lazy("CustomerData", () =>
    import("./pages/customers/CustomerData.ts").then((file) => file.CustomerData),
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
  Users: Component.lazy("Users", () => import("./pages/customers/Users.ts").then((file) => file.Users)),
  User: Component.lazy("User", () => import("./pages/customers/User.ts").then((file) => file.User)),
  Mailings: Component.lazy("Mailings", () => import("./pages/customers/Mailings.ts").then((file) => file.Mailings)),
  Orders: Component.lazy("Orders", () => import("./pages/sales/Orders.ts").then((file) => file.Orders)),
  NewOrder: Component.lazy("NewOrder", () => import("./pages/sales/NewOrder.ts").then((file) => file.NewOrder)),
  Order: Component.lazy("Order", () => import("./pages/sales/Order.ts").then((file) => file.Order)),
  OrderLabels: Component.lazy("OrderLabels", () =>
    import("./pages/sales/OrderLabels.ts").then((file) => file.OrderLabels),
  ),
  Services: Component.lazy("Services", () => import("./pages/sales/Services.ts").then((file) => file.Services)),
  NewService: Component.lazy("NewService", () => import("./pages/sales/NewService.ts").then((file) => file.NewService)),
  Service: Component.lazy("Service", () => import("./pages/sales/Service.ts").then((file) => file.Service)),
  CancelRequests: Component.lazy("CancelRequests", () =>
    import("./pages/sales/CancelRequests.ts").then((file) => file.CancelRequests),
  ),
  ServiceChange: Component.lazy("ServiceChange", () =>
    import("./pages/sales/ServiceChange.ts").then((file) => file.ServiceChange),
  ),
  PriceChange: Component.lazy("PriceChange", () =>
    import("./pages/sales/PriceChange.ts").then((file) => file.PriceChange),
  ),
  Upgrades: Component.lazy("Upgrades", () => import("./pages/sales/Upgrades.ts").then((file) => file.Upgrades)),
  Domains: Component.lazy("Domains", () => import("./pages/sales/Domains.ts").then((file) => file.Domains)),
  NewDomain: Component.lazy("NewDomain", () => import("./pages/sales/NewDomain.ts").then((file) => file.NewDomain)),
  DomainFindings: Component.lazy("DomainFindings", () =>
    import("./pages/sales/DomainFindings.ts").then((file) => file.DomainFindings),
  ),
  HostedDomains: Component.lazy("HostedDomains", () =>
    import("./pages/sales/HostedDomains.ts").then((file) => file.HostedDomains),
  ),
  Whois: Component.lazy("Whois", () => import("./pages/sales/Whois.ts").then((file) => file.Whois)),
  Domain: Component.lazy("Domain", () => import("./pages/sales/Domain.ts").then((file) => file.Domain)),
  DomainPart: Component.lazy("DomainPart", () => import("./pages/sales/DomainPart.ts").then((file) => file.DomainPart)),
  InvoicesFile: Component.lazy("InvoicesFile", () =>
    import("./pages/billing/InvoicesFile.ts").then((file) => file.InvoicesFile),
  ),
  Invoices: Component.lazy("Invoices", () => import("./pages/billing/Invoices.ts").then((file) => file.Invoices)),
  NewInvoice: Component.lazy("NewInvoice", () =>
    import("./pages/billing/NewInvoice.ts").then((file) => file.NewInvoice),
  ),
  Billables: Component.lazy("Billables", () => import("./pages/billing/Billables.ts").then((file) => file.Billables)),
  NewBillable: Component.lazy("NewBillable", () =>
    import("./pages/billing/NewBillable.ts").then((file) => file.NewBillable),
  ),
  Billable: Component.lazy("Billable", () => import("./pages/billing/Billable.ts").then((file) => file.Billable)),
  Renewals: Component.lazy("Renewals", () => import("./pages/billing/Renewals.ts").then((file) => file.Renewals)),
  MergeInvoices: Component.lazy("MergeInvoices", () =>
    import("./pages/billing/MergeInvoices.ts").then((file) => file.MergeInvoices),
  ),
  GatherInvoices: Component.lazy("GatherInvoices", () =>
    import("./pages/billing/GatherInvoices.ts").then((file) => file.GatherInvoices),
  ),
  Invoice: Component.lazy("Invoice", () => import("./pages/billing/Invoice.ts").then((file) => file.Invoice)),
  Corrections: Component.lazy("Corrections", () =>
    import("./pages/billing/Corrections.ts").then((file) => file.Corrections),
  ),
  NewTransaction: Component.lazy("NewTransaction", () =>
    import("./pages/billing/NewTransaction.ts").then((file) => file.NewTransaction),
  ),
  Dispute: Component.lazy("Dispute", () => import("./pages/billing/Dispute.ts").then((file) => file.Dispute)),
  Disputes: Component.lazy("Disputes", () => import("./pages/billing/Disputes.ts").then((file) => file.Disputes)),
  Balances: Component.lazy("Balances", () => import("./pages/billing/Balances.ts").then((file) => file.Balances)),
  Transaction: Component.lazy("Transaction", () =>
    import("./pages/billing/Transaction.ts").then((file) => file.Transaction),
  ),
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
  SplitTicket: Component.lazy("SplitTicket", () =>
    import("./pages/support/SplitTicket.ts").then((file) => file.SplitTicket),
  ),
  Ticket: Component.lazy("Ticket", () => import("./pages/support/Ticket.ts").then((file) => file.Ticket)),
  CannedReplies: Component.lazy("CannedReplies", () =>
    import("./pages/support/CannedReplies.ts").then((file) => file.CannedReplies),
  ),
  OwnWords: Component.lazy("OwnWords", () => import("./pages/setup/OwnWords.ts").then((file) => file.OwnWords)),
  Website: Component.lazy("Website", () => import("./pages/setup/Website.ts").then((file) => file.Website)),
  MailFilters: Component.lazy("MailFilters", () =>
    import("./pages/support/MailFilters.ts").then((file) => file.MailFilters),
  ),
  CustomFields: Component.lazy("CustomFields", () =>
    import("./pages/setup/CustomFields.ts").then((file) => file.CustomFields),
  ),
  ProductFields: Component.lazy("ProductFields", () =>
    import("./pages/setup/CustomFields.ts").then((file) => file.ProductFields),
  ),
  Departments: Component.lazy("Departments", () =>
    import("./pages/support/Departments.ts").then((file) => file.Departments),
  ),
  Projects: Component.lazy("Projects", () => import("./pages/projects/Projects.ts").then((file) => file.Projects)),
  NewProject: Component.lazy("NewProject", () =>
    import("./pages/projects/NewProject.ts").then((file) => file.NewProject),
  ),
  Project: Component.lazy("Project", () => import("./pages/projects/Project.ts").then((file) => file.Project)),
  ProjectStatuses: Component.lazy("ProjectStatuses", () =>
    import("./pages/projects/ProjectStatuses.ts").then((file) => file.ProjectStatuses),
  ),
  TaskLists: Component.lazy("TaskLists", () => import("./pages/projects/TaskLists.ts").then((file) => file.TaskLists)),
  TicketStatuses: Component.lazy("TicketStatuses", () =>
    import("./pages/support/TicketStatuses.ts").then((file) => file.TicketStatuses),
  ),
  TicketRules: Component.lazy("TicketRules", () =>
    import("./pages/support/TicketRules.ts").then((file) => file.TicketRules),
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
  Downloads: Component.lazy("Downloads", () => import("./pages/content/Downloads.ts").then((file) => file.Downloads)),
  NewDownload: Component.lazy("NewDownload", () =>
    import("./pages/content/NewDownload.ts").then((file) => file.NewDownload),
  ),
  Download: Component.lazy("Download", () => import("./pages/content/Download.ts").then((file) => file.Download)),
  Pictures: Component.lazy("Pictures", () => import("./pages/content/Pictures.ts").then((file) => file.Pictures)),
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
  ExtensionCosts: Component.lazy("ExtensionCosts", () =>
    import("./pages/catalog/ExtensionCosts.ts").then((file) => file.ExtensionCosts),
  ),
  ChangeExtensions: Component.lazy("ChangeExtensions", () =>
    import("./pages/catalog/ChangeExtensions.ts").then((file) => file.ChangeExtensions),
  ),
  ExtensionCategories: Component.lazy("ExtensionCategories", () =>
    import("./pages/catalog/ExtensionCategories.ts").then((file) => file.ExtensionCategories),
  ),
  Extension: Component.lazy("Extension", () => import("./pages/catalog/Extension.ts").then((file) => file.Extension)),
  Setup: Component.lazy("Setup", () => import("./pages/setup/Setup.ts").then((file) => file.Setup)),
  Settings: Component.lazy("Settings", () => import("./pages/setup/Settings.ts").then((file) => file.Settings)),
  Servers: Component.lazy("Servers", () => import("./pages/setup/Servers.ts").then((file) => file.Servers)),
  NewServer: Component.lazy("NewServer", () => import("./pages/setup/NewServer.ts").then((file) => file.NewServer)),
  Server: Component.lazy("Server", () => import("./pages/setup/Server.ts").then((file) => file.Server)),
  ServerAccounts: Component.lazy("ServerAccounts", () =>
    import("./pages/setup/ServerAccounts.ts").then((file) => file.ServerAccounts),
  ),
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
  Files: Component.lazy("Files", () => import("./pages/setup/Files.ts").then((file) => file.Files)),
  Backups: Component.lazy("Backups", () => import("./pages/setup/Backups.ts").then((file) => file.Backups)),
  Numbers: Component.lazy("Numbers", () => import("./pages/setup/Numbers.ts").then((file) => file.Numbers)),
  UnionTaxRules: Component.lazy("UnionTaxRules", () =>
    import("./pages/setup/UnionTaxRules.ts").then((file) => file.UnionTaxRules),
  ),
  Authorities: Component.lazy("Authorities", () =>
    import("./pages/setup/Authorities.ts").then((file) => file.Authorities),
  ),
  AccessPoints: Component.lazy("AccessPoints", () =>
    import("./pages/setup/AccessPoints.ts").then((file) => file.AccessPoints),
  ),
  TaxRules: Component.lazy("TaxRules", () => import("./pages/setup/TaxRules.ts").then((file) => file.TaxRules)),
  Blocks: Component.lazy("Blocks", () => import("./pages/setup/Blocks.ts").then((file) => file.Blocks)),
  Captcha: Component.lazy("Captcha", () => import("./pages/setup/Captcha.ts").then((file) => file.Captcha)),
  Applications: Component.lazy("Applications", () =>
    import("./pages/setup/Applications.ts").then((file) => file.Applications),
  ),
  IdentityProviders: Component.lazy("IdentityProviders", () =>
    import("./pages/setup/IdentityProviders.ts").then((file) => file.IdentityProviders),
  ),
  MailDomains: Component.lazy("MailDomains", () =>
    import("./pages/setup/MailDomains.ts").then((file) => file.MailDomains),
  ),
  MailTemplates: Component.lazy("MailTemplates", () =>
    import("./pages/setup/MailTemplates.ts").then((file) => file.MailTemplates),
  ),
  MailTemplate: Component.lazy("MailTemplate", () =>
    import("./pages/setup/MailTemplate.ts").then((file) => file.MailTemplate),
  ),
  OwnTemplates: Component.lazy("OwnTemplates", () =>
    import("./pages/setup/OwnTemplates.ts").then((file) => file.OwnTemplates),
  ),
  NewOwnTemplate: Component.lazy("NewOwnTemplate", () =>
    import("./pages/setup/NewOwnTemplate.ts").then((file) => file.NewOwnTemplate),
  ),
  OwnTemplate: Component.lazy("OwnTemplate", () =>
    import("./pages/setup/OwnTemplate.ts").then((file) => file.OwnTemplate),
  ),
  Admins: Component.lazy("Admins", () => import("./pages/setup/Admins.ts").then((file) => file.Admins)),
  Roles: Component.lazy("Roles", () => import("./pages/setup/Roles.ts").then((file) => file.Roles)),
  ApiKeys: Component.lazy("ApiKeys", () => import("./pages/setup/ApiKeys.ts").then((file) => file.ApiKeys)),
  Reports: Component.lazy("Reports", () => import("./pages/reports/Reports.ts").then((file) => file.Reports)),
  Report: Component.lazy("Report", () => import("./pages/reports/Report.ts").then((file) => file.Report)),
  Exports: Component.lazy("Exports", () => import("./pages/reports/Exports.ts").then((file) => file.Exports)),
  Books: Component.lazy("Books", () => import("./pages/reports/Books.ts").then((file) => file.Books)),
  NewExport: Component.lazy("NewExport", () => import("./pages/reports/NewExport.ts").then((file) => file.NewExport)),
  Export: Component.lazy("Export", () => import("./pages/reports/Export.ts").then((file) => file.Export)),
  Activities: Component.lazy("Activities", () => import("./pages/logs/Activities.ts").then((file) => file.Activities)),
  ModuleCalls: Component.lazy("ModuleCalls", () =>
    import("./pages/logs/ModuleCalls.ts").then((file) => file.ModuleCalls),
  ),
  Mails: Component.lazy("Mails", () => import("./pages/logs/Mails.ts").then((file) => file.Mails)),
  IncomingMails: Component.lazy("IncomingMails", () =>
    import("./pages/logs/IncomingMails.ts").then((file) => file.IncomingMails),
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
    CustomerNotes: (route) => pages.CustomerNotes(h, of(route)),
    CustomerFiles: (route) => pages.CustomerFiles(h, of(route)),
    CustomerContacts: (route) => pages.CustomerContacts(h, of(route)),
    CustomerCredit: (route) => pages.CustomerCredit(h, of(route)),
    CustomerHoldings: (route) => pages.CustomerHoldings(h, of(route)),
    CustomerPayMethods: (route) => pages.CustomerPayMethods(h, of(route)),
    CustomerStatement: (route) => pages.CustomerStatement(h, of(route)),
    CustomerData: (route) => pages.CustomerData(h, of(route)),
    CustomerTaxId: (route) => pages.CustomerTaxId(h, of(route)),
    CustomerMails: (route) => pages.CustomerMails(h, of(route)),
    CustomerMail: (route) => pages.CustomerMail(h, of(route)),
    CustomerGroups: (route) => pages.CustomerGroups(h, of(route)),
    Users: (route) => pages.Users(h, of(route)),
    User: (route) => pages.User(h, of(route)),
    Mailings: (route) => pages.Mailings(h, of(route)),
    Orders: (route) => pages.Orders(h, of(route)),
    OrderLabels: (route) => pages.OrderLabels(h, of(route)),
    NewOrder: (route) => pages.NewOrder(h, of(route)),
    Order: (route) => pages.Order(h, of(route)),
    Services: (route) => pages.Services(h, of(route)),
    NewService: (route) => pages.NewService(h, of(route)),
    Service: (route) => pages.Service(h, of(route)),
    CancelRequests: (route) => pages.CancelRequests(h, of(route)),
    ServiceChange: (route) => pages.ServiceChange(h, of(route)),
    PriceChange: (route) => pages.PriceChange(h, of(route)),
    Upgrades: (route) => pages.Upgrades(h, of(route)),
    Domains: (route) => pages.Domains(h, of(route)),
    NewDomain: (route) => pages.NewDomain(h, of(route)),
    DomainFindings: (route) => pages.DomainFindings(h, of(route)),
    HostedDomains: (route) => pages.HostedDomains(h, of(route)),
    Whois: (route) => pages.Whois(h, of(route)),
    Domain: (route) => pages.Domain(h, of(route)),
    DomainPart: (route) => pages.DomainPart(h, of(route)),
    Invoices: (route) => pages.Invoices(h, of(route)),
    InvoicesFile: (route) => pages.InvoicesFile(h, of(route)),
    NewInvoice: (route) => pages.NewInvoice(h, of(route)),
    Billables: (route) => pages.Billables(h, of(route)),
    NewBillable: (route) => pages.NewBillable(h, of(route)),
    Billable: (route) => pages.Billable(h, of(route)),
    Renewals: (route) => pages.Renewals(h, of(route)),
    MergeInvoices: (route) => pages.MergeInvoices(h, of(route)),
    GatherInvoices: (route) => pages.GatherInvoices(h, of(route)),
    Invoice: (route) => pages.Invoice(h, of(route)),
    Corrections: (route) => pages.Corrections(h, of(route)),
    NewTransaction: (route) => pages.NewTransaction(h, of(route)),
    Transaction: (route) => pages.Transaction(h, of(route)),
    Transactions: (route) => pages.Transactions(h, of(route)),
    Disputes: (route) => pages.Disputes(h, of(route)),
    Dispute: (route) => pages.Dispute(h, of(route)),
    Balances: (route) => pages.Balances(h, of(route)),
    Quotes: (route) => pages.Quotes(h, of(route)),
    NewQuote: (route) => pages.NewQuote(h, of(route)),
    Quote: (route) => pages.Quote(h, of(route)),
    Affiliates: (route) => pages.Affiliates(h, of(route)),
    Affiliate: (route) => pages.Affiliate(h, of(route)),
    Tickets: (route) => pages.Tickets(h, of(route)),
    NewTicket: (route) => pages.NewTicket(h, of(route)),
    Ticket: (route) => pages.Ticket(h, of(route)),
    SplitTicket: (route) => pages.SplitTicket(h, of(route)),
    CannedReplies: (route) => pages.CannedReplies(h, of(route)),
    OwnWords: (route) => pages.OwnWords(h, of(route)),
    Website: (route) => pages.Website(h, of(route)),
    MailFilters: (route) => pages.MailFilters(h, of(route)),
    Departments: (route) => pages.Departments(h, of(route)),
    CustomFields: (route) => pages.CustomFields(h, of(route)),
    ProductFields: (route) => pages.ProductFields(h, of(route)),
    TicketStatuses: (route) => pages.TicketStatuses(h, of(route)),
    Projects: (route) => pages.Projects(h, of(route)),
    NewProject: (route) => pages.NewProject(h, of(route)),
    Project: (route) => pages.Project(h, of(route)),
    ProjectStatuses: (route) => pages.ProjectStatuses(h, of(route)),
    TaskLists: (route) => pages.TaskLists(h, of(route)),
    TicketRules: (route) => pages.TicketRules(h, of(route)),
    Announcements: (route) => pages.Announcements(h, of(route)),
    Articles: (route) => pages.Articles(h, of(route)),
    NewArticle: (route) => pages.NewArticle(h, of(route)),
    Article: (route) => pages.Article(h, of(route)),
    Categories: (route) => pages.Categories(h, of(route)),
    Downloads: (route) => pages.Downloads(h, of(route)),
    NewDownload: (route) => pages.NewDownload(h, of(route)),
    Download: (route) => pages.Download(h, of(route)),
    Pictures: (route) => pages.Pictures(h, of(route)),
    NetworkIssues: (route) => pages.NetworkIssues(h, of(route)),
    Products: (route) => pages.Products(h, of(route)),
    NewProduct: (route) => pages.NewProduct(h, of(route)),
    Product: (route) => pages.Product(h, of(route)),
    ProductGroups: (route) => pages.ProductGroups(h, of(route)),
    Addons: (route) => pages.Addons(h, of(route)),
    NewAddon: (route) => pages.NewAddon(h, of(route)),
    OptionGroups: (route) => pages.OptionGroups(h, of(route)),
    NewOptionGroup: (route) => pages.NewOptionGroup(h, of(route)),
    OptionGroup: (route) => pages.OptionGroup(h, of(route)),
    Promotions: (route) => pages.Promotions(h, of(route)),
    NewPromotion: (route) => pages.NewPromotion(h, of(route)),
    Promotion: (route) => pages.Promotion(h, of(route)),
    Extensions: (route) => pages.Extensions(h, of(route)),
    NewExtension: (route) => pages.NewExtension(h, of(route)),
    ExtensionCosts: (route) => pages.ExtensionCosts(h, of(route)),
    ChangeExtensions: (route) => pages.ChangeExtensions(h, of(route)),
    ExtensionCategories: (route) => pages.ExtensionCategories(h, of(route)),
    Extension: (route) => pages.Extension(h, of(route)),
    Setup: (route) => pages.Setup(h, of(route)),
    Settings: (route) => pages.Settings(h, of(route)),
    Servers: (route) => pages.Servers(h, of(route)),
    NewServer: (route) => pages.NewServer(h, of(route)),
    Server: (route) => pages.Server(h, of(route)),
    ServerAccounts: (route) => pages.ServerAccounts(h, of(route)),
    MailAccounts: (route) => pages.MailAccounts(h, of(route)),
    NewMailAccount: (route) => pages.NewMailAccount(h, of(route)),
    MailAccount: (route) => pages.MailAccount(h, of(route)),
    Gateways: (route) => pages.Gateways(h, of(route)),
    Registrars: (route) => pages.Registrars(h, of(route)),
    Currencies: (route) => pages.Currencies(h, of(route)),
    Files: (route) => pages.Files(h, of(route)),
    Backups: (route) => pages.Backups(h, of(route)),
    Numbers: (route) => pages.Numbers(h, of(route)),
    TaxRules: (route) => pages.TaxRules(h, of(route)),
    Blocks: (route) => pages.Blocks(h, of(route)),
    MailDomains: (route) => pages.MailDomains(h, of(route)),
    IdentityProviders: (route) => pages.IdentityProviders(h, of(route)),
    Captcha: (route) => pages.Captcha(h, of(route)),
    Applications: (route) => pages.Applications(h, of(route)),
    UnionTaxRules: (route) => pages.UnionTaxRules(h, of(route)),
    Authorities: (route) => pages.Authorities(h, of(route)),
    AccessPoints: (route) => pages.AccessPoints(h, of(route)),
    MailTemplates: (route) => pages.MailTemplates(h, of(route)),
    MailTemplate: (route) => pages.MailTemplate(h, of(route)),
    OwnTemplates: (route) => pages.OwnTemplates(h, of(route)),
    NewOwnTemplate: (route) => pages.NewOwnTemplate(h, of(route)),
    OwnTemplate: (route) => pages.OwnTemplate(h, of(route)),
    Admins: (route) => pages.Admins(h, of(route)),
    Roles: (route) => pages.Roles(h, of(route)),
    ApiKeys: (route) => pages.ApiKeys(h, of(route)),
    Reports: (route) => pages.Reports(h, of(route)),
    Report: (route) => pages.Report(h, of(route)),
    Exports: (route) => pages.Exports(h, of(route)),
    Books: (route) => pages.Books(h, of(route)),
    NewExport: (route) => pages.NewExport(h, of(route)),
    Export: (route) => pages.Export(h, of(route)),
    Activities: (route) => pages.Activities(h, of(route)),
    ModuleCalls: (route) => pages.ModuleCalls(h, of(route)),
    Mails: (route) => pages.Mails(h, of(route)),
    IncomingMails: (route) => pages.IncomingMails(h, of(route)),
    Failures: (route) => pages.Failures(h, of(route)),
    NotFound: () =>
      Page(h, {
        key,
        props: { title: common.missingPage.title, isPrivate: true },
        view: (page) => h.section.class("stack").children(page.title(h.h1), h.p(common.missingPage.text)),
      }),
  });
};
