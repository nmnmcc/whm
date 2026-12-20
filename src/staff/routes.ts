/** The pages for staff. Every link is printed from here, so that none leads to nowhere. */
import { Array, Schema } from "effect";
import { Route } from "effect/ui";

import { CustomerFilter } from "#domain/Accounts";
import { AffiliateFilter } from "#domain/Affiliates";
import { ArticleFilter } from "#domain/Content";
import { CreditFilter } from "#domain/Credit";
import { StaffDomainFilter } from "#domain/Domains";
import {
  AddonId,
  AdminId,
  AffiliateId,
  ApplicationId,
  AnnouncementId,
  ArticleId,
  BlockId,
  CannedReplyId,
  CategoryId,
  CommissionId,
  ContactId,
  CustomerGroupId,
  CustomerId,
  DepartmentId,
  DomainId,
  EmailLogId,
  IdentityProviderId,
  IncomingMailId,
  InvoiceId,
  MailAccountId,
  NetworkIssueId,
  OptionGroupId,
  OrderId,
  PayoutId,
  ProductGroupId,
  ProductId,
  PromotionId,
  QuoteId,
  RoleId,
  ServerId,
  ServiceId,
  TaxRuleId,
  TicketId,
  TransactionId,
  TemplateId,
  UserId,
} from "#domain/Ids";
import { IncomingFilter } from "#domain/Incoming";
import { StaffInvoiceFilter } from "#domain/Invoices";
import { Language } from "#domain/Language";
import { ActivityFilter, FailureFilter, ModuleLogFilter } from "#domain/Logs";
import { AuthorityName, GatewayName, RegistrarName } from "#domain/Modules";
import { StaffOrderFilter } from "#domain/Orders";
import { TransactionFilter } from "#domain/Payments";
import { type Need, neededTo, Permission } from "#domain/Permission";
import { PromotionFilter } from "#domain/Promotions";
import { StaffQuoteFilter } from "#domain/Quotes";
import { ReportFilter, ReportName } from "#domain/Reports";
import { CancelRequestFilter, StaffServiceFilter } from "#domain/Services";
import { Section } from "#domain/Settings";
import { TicketFilter } from "#domain/Support";
import { TaxIdCheckFilter } from "#domain/TaxId";
import { TemplateName } from "#domain/Templates";
import { CurrencyCode, Extension } from "#domain/Text";
import { StaffUpgradeFilter } from "#domain/Upgrades";
import { UserFilter } from "#domain/Users";

const text = Schema.optional(Schema.String);

const New = Schema.Literal("new");

/** Short lists have the form for one of their entries, or for a new one, on the same page. */
const editing = <Id extends Schema.Codec<string, string>>(id: Id) => Schema.optionalKey(Schema.Union([New, id]));

export const StaffRoute = Route.union({
  Overview: Route.make("/admin"),

  SignIn: Route.make("/admin/login", { search: { next: text } }),
  ForgotPassword: Route.make("/admin/password"),

  Profile: Route.make("/admin/profile"),
  Security: Route.make("/admin/profile/security"),
  OwnKeys: Route.make("/admin/profile/keys"),

  Customers: Route.make("/admin/customers", { search: CustomerFilter.fields }),
  NewCustomer: Route.make("/admin/customers/new"),
  Customer: Route.make("/admin/customers/:id", { params: { id: CustomerId } }),
  CustomerProfile: Route.make("/admin/customers/:id/profile", { params: { id: CustomerId } }),
  CustomerContacts: Route.make("/admin/customers/:id/contacts", {
    params: { id: CustomerId },
    search: { edit: editing(ContactId) },
  }),
  CustomerCredit: Route.make("/admin/customers/:id/credit", {
    params: { id: CustomerId },
    search: CreditFilter.fields,
  }),
  CustomerTaxId: Route.make("/admin/customers/:id/tax-id", {
    params: { id: CustomerId },
    search: TaxIdCheckFilter.fields,
  }),
  CustomerMails: Route.make("/admin/customers/:id/mails", {
    params: { id: CustomerId },
    search: { before: Schema.optionalKey(EmailLogId) },
  }),
  CustomerMail: Route.make("/admin/customers/:id/mails/:mail", { params: { id: CustomerId, mail: EmailLogId } }),
  CustomerGroups: Route.make("/admin/customer-groups", { search: { edit: editing(CustomerGroupId) } }),
  /** The people who sign in, apart from the accounts that they get into. */
  Users: Route.make("/admin/users", { search: UserFilter.fields }),
  User: Route.make("/admin/users/:id", { params: { id: UserId } }),
  /** To one customer, or to those that are chosen there. */
  /** A mail to many, to one customer, or to that of a record which the mail is about. */
  Mailings: Route.make("/admin/mailing", {
    search: {
      customer: Schema.optionalKey(CustomerId),
      service: Schema.optionalKey(ServiceId),
      domain: Schema.optionalKey(DomainId),
      invoice: Schema.optionalKey(InvoiceId),
    },
  }),

  Orders: Route.make("/admin/orders", { search: StaffOrderFilter.fields }),
  Order: Route.make("/admin/orders/:id", { params: { id: OrderId } }),
  Services: Route.make("/admin/services", { search: StaffServiceFilter.fields }),
  Service: Route.make("/admin/services/:id", {
    params: { id: ServiceId },
    search: { form: Schema.optionalKey(Schema.Literals(["edit", "suspend", "password", "cancel"])) },
  }),
  CancelRequests: Route.make("/admin/cancellations", { search: CancelRequestFilter.fields }),
  Upgrades: Route.make("/admin/upgrades", { search: StaffUpgradeFilter.fields }),
  Domains: Route.make("/admin/domains", { search: StaffDomainFilter.fields }),
  Domain: Route.make("/admin/domains/:id", {
    params: { id: DomainId },
    search: { form: Schema.optionalKey(Schema.Literals(["edit", "nameservers"])) },
  }),

  Invoices: Route.make("/admin/invoices", { search: StaffInvoiceFilter.fields }),
  NewInvoice: Route.make("/admin/customers/:id/new-invoice", { params: { id: CustomerId } }),
  Invoice: Route.make("/admin/invoices/:id", {
    params: { id: InvoiceId },
    search: {
      form: Schema.optionalKey(Schema.Literals(["edit", "payment", "cancel"])),
      /** The payment that is paid back. */
      refund: Schema.optionalKey(TransactionId),
    },
  }),
  Transactions: Route.make("/admin/transactions", { search: TransactionFilter.fields }),
  Quotes: Route.make("/admin/quotes", { search: StaffQuoteFilter.fields }),
  NewQuote: Route.make("/admin/quotes/new", { search: { customer: Schema.optionalKey(CustomerId) } }),
  Quote: Route.make("/admin/quotes/:id", {
    params: { id: QuoteId },
    search: { form: Schema.optionalKey(Schema.Literal("edit")) },
  }),
  Affiliates: Route.make("/admin/affiliates", { search: AffiliateFilter.fields }),
  Affiliate: Route.make("/admin/affiliates/:id", {
    params: { id: AffiliateId },
    search: {
      form: Schema.optionalKey(Schema.Literals(["edit", "settle"])),
      commissions: Schema.optionalKey(CommissionId),
      payouts: Schema.optionalKey(PayoutId),
    },
  }),

  Tickets: Route.make("/admin/tickets", { search: TicketFilter.fields }),
  NewTicket: Route.make("/admin/tickets/new", { search: { customer: Schema.optionalKey(CustomerId) } }),
  Ticket: Route.make("/admin/tickets/:id", { params: { id: TicketId } }),
  CannedReplies: Route.make("/admin/canned-replies", { search: { edit: editing(CannedReplyId) } }),
  MailFilters: Route.make("/admin/mail-filters", { search: { edit: Schema.optionalKey(New) } }),
  Departments: Route.make("/admin/departments", { search: { edit: editing(DepartmentId) } }),

  Announcements: Route.make("/admin/announcements", {
    search: { before: Schema.optionalKey(AnnouncementId), edit: editing(AnnouncementId) },
  }),
  Articles: Route.make("/admin/articles", { search: ArticleFilter.fields }),
  NewArticle: Route.make("/admin/articles/new"),
  Article: Route.make("/admin/articles/:id", { params: { id: ArticleId } }),
  Categories: Route.make("/admin/categories", { search: { edit: editing(CategoryId) } }),
  NetworkIssues: Route.make("/admin/network-issues", {
    search: { before: Schema.optionalKey(NetworkIssueId), edit: editing(NetworkIssueId) },
  }),

  Products: Route.make("/admin/products"),
  NewProduct: Route.make("/admin/products/new"),
  Product: Route.make("/admin/products/:id", {
    params: { id: ProductId },
    /** Whether it was just made as a copy. It looks like its original, so that has to be said. */
    search: { copied: Schema.optionalKey(Schema.Literal("yes")) },
  }),
  ProductGroups: Route.make("/admin/product-groups", { search: { edit: editing(ProductGroupId) } }),
  Addons: Route.make("/admin/addons"),
  NewAddon: Route.make("/admin/addons/new"),
  Addon: Route.make("/admin/addons/:id", { params: { id: AddonId } }),
  OptionGroups: Route.make("/admin/option-groups"),
  NewOptionGroup: Route.make("/admin/option-groups/new"),
  OptionGroup: Route.make("/admin/option-groups/:id", { params: { id: OptionGroupId } }),
  Promotions: Route.make("/admin/promotions", { search: PromotionFilter.fields }),
  NewPromotion: Route.make("/admin/promotions/new"),
  Promotion: Route.make("/admin/promotions/:id", { params: { id: PromotionId } }),
  Extensions: Route.make("/admin/extensions"),
  NewExtension: Route.make("/admin/extensions/new"),
  Extension: Route.make("/admin/extensions/:extension", { params: { extension: Extension } }),

  Setup: Route.make("/admin/setup"),
  Settings: Route.make("/admin/settings/:section", { params: { section: Section } }),
  Servers: Route.make("/admin/servers"),
  NewServer: Route.make("/admin/servers/new"),
  Server: Route.make("/admin/servers/:id", { params: { id: ServerId } }),
  MailAccounts: Route.make("/admin/mail-accounts"),
  NewMailAccount: Route.make("/admin/mail-accounts/new"),
  MailAccount: Route.make("/admin/mail-accounts/:id", { params: { id: MailAccountId } }),
  Gateways: Route.make("/admin/gateways", { search: { edit: Schema.optionalKey(GatewayName) } }),
  Registrars: Route.make("/admin/registrars", { search: { edit: Schema.optionalKey(RegistrarName) } }),
  Currencies: Route.make("/admin/currencies", {
    search: { edit: Schema.optionalKey(Schema.Union([New, CurrencyCode])) },
  }),
  UnionTaxRules: Route.make("/admin/tax-rules/european-union"),
  Authorities: Route.make("/admin/tax-authorities", { search: { edit: Schema.optionalKey(AuthorityName) } }),
  TaxRules: Route.make("/admin/tax-rules", { search: { edit: editing(TaxRuleId) } }),
  Blocks: Route.make("/admin/blocked-networks", { search: { edit: editing(BlockId) } }),
  MailDomains: Route.make("/admin/refused-mail-domains"),
  Captcha: Route.make("/admin/captcha"),
  IdentityProviders: Route.make("/admin/sign-in-services", { search: { edit: editing(IdentityProviderId) } }),
  Applications: Route.make("/admin/applications", { search: { edit: editing(ApplicationId) } }),
  MailTemplates: Route.make("/admin/mail-templates"),
  MailTemplate: Route.make("/admin/mail-templates/:message", {
    params: { message: TemplateName },
    search: { language: Schema.optionalKey(Language) },
  }),
  OwnTemplates: Route.make("/admin/own-mail-templates", { search: { edit: editing(TemplateId) } }),
  Admins: Route.make("/admin/admins", { search: { edit: editing(AdminId) } }),
  Roles: Route.make("/admin/roles", { search: { edit: editing(RoleId) } }),
  ApiKeys: Route.make("/admin/keys"),

  Reports: Route.make("/admin/reports"),
  Report: Route.make("/admin/reports/:name", { params: { name: ReportName }, search: ReportFilter.fields }),

  Activities: Route.make("/admin/activities", { search: ActivityFilter.fields }),
  ModuleCalls: Route.make("/admin/module-calls", { search: ModuleLogFilter.fields }),
  Mails: Route.make("/admin/mails", { search: { before: Schema.optionalKey(EmailLogId) } }),
  Mail: Route.make("/admin/mails/:id", { params: { id: EmailLogId } }),
  IncomingMails: Route.make("/admin/incoming-mails", { search: IncomingFilter.fields }),
  IncomingMail: Route.make("/admin/incoming-mails/:id", { params: { id: IncomingMailId } }),
  Failures: Route.make("/admin/failures", { search: FailureFilter.fields }),

  NotFound: Route.make("/admin/*"),
});
export type StaffRoute = typeof StaffRoute.Type;
type Tag = StaffRoute["_tag"];

/** What an administrator needs to see a page. The API asks for the same once more. */
export const needs: Readonly<Record<Tag, Need | ReadonlyArray<Permission> | "any" | "self">> = {
  Overview: "any",
  SignIn: "any",
  ForgotPassword: "any",
  Profile: "any",
  Security: "self",
  OwnKeys: "any",
  Customers: "customers",
  NewCustomer: "customers.change",
  Customer: "customers",
  CustomerProfile: "customers",
  CustomerContacts: "customers",
  CustomerCredit: ["customers", "billing"],
  CustomerTaxId: "customers",
  CustomerMails: "customers",
  CustomerMail: "customers",
  CustomerGroups: "customers",
  Users: "customers",
  User: "customers",
  Mailings: "customers.change",
  Orders: "orders",
  Order: "orders",
  Services: "services",
  Service: "services",
  CancelRequests: "services",
  Upgrades: "services",
  Domains: "services",
  Domain: "services",
  Invoices: "billing",
  NewInvoice: "billing.change",
  Invoice: "billing",
  Transactions: "billing",
  Quotes: "billing",
  NewQuote: "billing.change",
  Quote: "billing",
  Affiliates: "billing",
  Affiliate: "billing",
  Tickets: "support",
  NewTicket: "support.change",
  Ticket: "support",
  CannedReplies: "support",
  MailFilters: "support",
  Departments: "settings",
  Announcements: "content",
  Articles: "content",
  NewArticle: "content.change",
  Article: "content",
  Categories: "content",
  NetworkIssues: "content",
  Products: "catalog",
  NewProduct: "catalog.change",
  Product: "catalog",
  ProductGroups: "catalog",
  Addons: "catalog",
  NewAddon: "catalog.change",
  Addon: "catalog",
  OptionGroups: "catalog",
  NewOptionGroup: "catalog.change",
  OptionGroup: "catalog",
  Promotions: "catalog",
  NewPromotion: "catalog.change",
  Promotion: "catalog",
  Extensions: "catalog",
  NewExtension: "catalog.change",
  Extension: "catalog",
  // This and the reports have the places that somebody may get to, and no others.
  Setup: "any",
  Settings: "settings",
  Servers: "settings",
  NewServer: "settings.change",
  Server: "settings",
  MailAccounts: "settings",
  NewMailAccount: "settings",
  MailAccount: "settings",
  Gateways: "settings",
  Registrars: "settings",
  Currencies: "settings",
  TaxRules: "settings",
  Blocks: "settings",
  MailDomains: "settings",
  Captcha: "settings",
  IdentityProviders: "settings",
  Applications: "settings",
  UnionTaxRules: "settings",
  Authorities: "settings",
  MailTemplates: "settings",
  MailTemplate: "settings",
  OwnTemplates: "settings",
  Admins: "admins",
  Roles: "admins",
  ApiKeys: "admins",
  Reports: "any",
  Report: "reports",
  Activities: "logs",
  ModuleCalls: "logs",
  Mails: "logs",
  Mail: "logs",
  IncomingMails: "logs",
  IncomingMail: "logs",
  Failures: "logs",
  NotFound: "any",
};

/** What the forms and buttons of a page need, unless they say something else: to change what the page is about. */
export const usualOn = (tag: Tag): Need | null => {
  const needed = needs[tag];
  if (needed === "any" || needed === "self") return null;
  return Array.reduce<Need, Need | null>(Array.ensure(needed), null, (_, area) =>
    neededTo<Need>(Permission.literals, "POST", area),
  );
};

const entrances: ReadonlyArray<Tag> = ["SignIn", "ForgotPassword"];
export const isEntrance = ({ _tag }: StaffRoute): boolean => Array.contains(entrances, _tag);
export const isOpen = isEntrance;
