/** The pages for staff. Every link is printed from here, so that none leads to nowhere. */
import { Array, Schema } from "effect";
import { Route } from "effect/ui";

import { CustomerFilter } from "#domain/Accounts";
import { AffiliateFilter } from "#domain/Affiliates";
import { Step } from "#domain/Arrangement";
import { EntryKind } from "#domain/Calendar";
import { CalendarDate } from "#domain/CalendarDate";
import { ReceiptState } from "#domain/Campaigns";
import { ArticleFilter } from "#domain/Content";
import { CreditFilter } from "#domain/Credit";
import { DailyEntryFilter, DailyFilter } from "#domain/DailyWork";
import { StaffDomainFilter } from "#domain/Domains";
import { DeliveryFilter } from "#domain/Hooks";
import {
  AddonId,
  AdminId,
  AffiliateId,
  AnnouncementId,
  ArticleId,
  BoardNoteId,
  CalendarEventId,
  CampaignId,
  CannedReplyId,
  CategoryId,
  CommissionId,
  ContactId,
  CustomerGroupId,
  CustomerId,
  DeliveryId,
  DepartmentId,
  DomainId,
  EmailLogId,
  FollowUpId,
  HookId,
  IncomingMailId,
  InvoiceId,
  MailAccountId,
  ModuleLogId,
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
  TodoId,
  TransactionId,
  TemplateId,
} from "#domain/Ids";
import { IncomingFilter } from "#domain/Incoming";
import { StaffInvoiceFilter } from "#domain/Invoices";
import { Language } from "#domain/Language";
import { ActivityFilter, FailureFilter, ModuleLogFilter } from "#domain/Logs";
import { StaffMailFilter } from "#domain/Mail";
import { AuthorityName, GatewayName, RegistrarName } from "#domain/Modules";
import { StaffOrderFilter } from "#domain/Orders";
import { TransactionFilter } from "#domain/Payments";
import { PromotionFilter } from "#domain/Promotions";
import { StaffQuoteFilter } from "#domain/Quotes";
import { ReportFilter, ReportName } from "#domain/Reports";
import { CancelRequestFilter, StaffServiceFilter } from "#domain/Services";
import { Section } from "#domain/Settings";
import { TicketFilter } from "#domain/Support";
import { TaxIdCheckFilter } from "#domain/TaxId";
import { TemplateName } from "#domain/Templates";
import { CurrencyCode, Extension } from "#domain/Text";
import { TodoFilter } from "#domain/Todos";
import { StaffUpgradeFilter } from "#domain/Upgrades";
import type { Permission } from "#domain/Vocabulary";

const text = Schema.optional(Schema.String);

const New = Schema.Literal("new");

/** Short lists have the form for one of their entries, or for a new one, on the same page. */
const editing = <Id extends Schema.Codec<string, string>>(id: Id) => Schema.optionalKey(Schema.Union([New, id]));

/** How much the calendar shows at once. */
export const CalendarView = Schema.Literals(["month", "week", "day"]);
export type CalendarView = typeof CalendarView.Type;

export const StaffRoute = Route.union({
  Overview: Route.make("/admin", {
    search: {
      /** Whether the parts of the page are arranged. */
      arrange: Schema.optionalKey(Schema.Literal("yes")),
      /** How long the steps of the picture are. */
      step: Schema.optionalKey(Step),
    },
  }),

  Search: Route.make("/admin/search", { search: { q: text } }),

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
  Campaigns: Route.make("/admin/campaigns", { search: { before: Schema.optionalKey(CampaignId) } }),
  NewCampaign: Route.make("/admin/campaigns/new"),
  Campaign: Route.make("/admin/campaigns/:id", {
    params: { id: CampaignId },
    search: { state: Schema.optionalKey(ReceiptState), before: Schema.optionalKey(CustomerId) },
  }),
  EditCampaign: Route.make("/admin/campaigns/:id/edit", { params: { id: CampaignId } }),
  FollowUps: Route.make("/admin/follow-ups"),
  NewFollowUp: Route.make("/admin/follow-ups/new"),
  FollowUp: Route.make("/admin/follow-ups/:id", { params: { id: FollowUpId } }),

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
  MailTemplates: Route.make("/admin/mail-templates"),
  MailTemplate: Route.make("/admin/mail-templates/:message", {
    params: { message: TemplateName },
    search: { language: Schema.optionalKey(Language) },
  }),
  Hooks: Route.make("/admin/hooks"),
  NewHook: Route.make("/admin/hooks/new"),
  Hook: Route.make("/admin/hooks/:id", {
    params: { id: HookId },
    /** Whether it was just made as a copy. */
    search: { ...DeliveryFilter.fields, copied: Schema.optionalKey(Schema.Literal("yes")) },
  }),
  HookDelivery: Route.make("/admin/deliveries/:id", { params: { id: DeliveryId } }),
  OwnTemplates: Route.make("/admin/own-mail-templates"),
  NewOwnTemplate: Route.make("/admin/own-mail-templates/new"),
  OwnTemplate: Route.make("/admin/own-mail-templates/:id", { params: { id: TemplateId } }),
  Admins: Route.make("/admin/admins", { search: { edit: editing(AdminId) } }),
  Roles: Route.make("/admin/roles", { search: { edit: editing(RoleId) } }),
  ApiKeys: Route.make("/admin/keys"),

  Reports: Route.make("/admin/reports"),
  Report: Route.make("/admin/reports/:name", { params: { name: ReportName }, search: ReportFilter.fields }),

  Activities: Route.make("/admin/activities", { search: ActivityFilter.fields }),
  ModuleCalls: Route.make("/admin/module-calls", {
    search: { ...ModuleLogFilter.fields, open: Schema.optionalKey(ModuleLogId) },
  }),
  Mails: Route.make("/admin/mails", {
    search: { ...StaffMailFilter.fields, open: Schema.optionalKey(EmailLogId) },
  }),
  IncomingMails: Route.make("/admin/incoming-mails", {
    search: { ...IncomingFilter.fields, open: Schema.optionalKey(IncomingMailId) },
  }),
  Calendar: Route.make("/admin/calendar", {
    search: {
      view: Schema.optionalKey(CalendarView),
      day: Schema.optionalKey(CalendarDate),
      kind: Schema.optionalKey(EntryKind),
      edit: editing(CalendarEventId),
    },
  }),
  Todos: Route.make("/admin/todos", { search: { ...TodoFilter.fields, edit: editing(TodoId) } }),
  Board: Route.make("/admin/board", { search: { edit: editing(BoardNoteId) } }),
  Notebook: Route.make("/admin/notebook", { search: { of: Schema.optionalKey(AdminId) } }),
  Health: Route.make("/admin/health"),
  FirstSteps: Route.make("/admin/first-steps"),
  Failures: Route.make("/admin/failures", { search: FailureFilter.fields }),
  DailyWork: Route.make("/admin/daily-work", {
    search: {
      ...DailyFilter.fields,
      /** The day that stands beside the others, with what was done on it. */
      open: Schema.optionalKey(CalendarDate),
      task: DailyEntryFilter.fields.task,
      only: DailyEntryFilter.fields.only,
      /** Where the entries of that day go on. */
      earlier: DailyEntryFilter.fields.before,
    },
  }),

  NotFound: Route.make("/admin/*"),
});
export type StaffRoute = typeof StaffRoute.Type;
type Tag = StaffRoute["_tag"];

/** What an administrator needs to see a page. The API asks for the same once more. */
export const needs: Readonly<Record<Tag, Permission | ReadonlyArray<Permission> | "any">> = {
  Overview: "any",
  SignIn: "any",
  ForgotPassword: "any",
  Search: "any",
  Profile: "any",
  Security: "any",
  OwnKeys: "any",
  Customers: "customers",
  NewCustomer: "customers",
  Customer: "customers",
  CustomerProfile: "customers",
  CustomerContacts: "customers",
  CustomerCredit: ["customers", "billing"],
  CustomerTaxId: "customers",
  CustomerMails: "customers",
  CustomerMail: "customers",
  CustomerGroups: "customers",
  Mailings: "customers",
  Campaigns: "customers",
  NewCampaign: "customers",
  Campaign: "customers",
  EditCampaign: "customers",
  FollowUps: "customers",
  NewFollowUp: "customers",
  FollowUp: "customers",
  Orders: "orders",
  Order: "orders",
  Services: "services",
  Service: "services",
  CancelRequests: "services",
  Upgrades: "services",
  Domains: "services",
  Domain: "services",
  Invoices: "billing",
  NewInvoice: "billing",
  Invoice: "billing",
  Transactions: "billing",
  Quotes: "billing",
  NewQuote: "billing",
  Quote: "billing",
  Affiliates: "billing",
  Affiliate: "billing",
  Tickets: "support",
  NewTicket: "support",
  Ticket: "support",
  CannedReplies: "support",
  MailFilters: "support",
  Departments: "settings",
  Announcements: "content",
  Articles: "content",
  NewArticle: "content",
  Article: "content",
  Categories: "content",
  NetworkIssues: "content",
  Products: "catalog",
  NewProduct: "catalog",
  Product: "catalog",
  ProductGroups: "catalog",
  Addons: "catalog",
  NewAddon: "catalog",
  Addon: "catalog",
  OptionGroups: "catalog",
  NewOptionGroup: "catalog",
  OptionGroup: "catalog",
  Promotions: "catalog",
  NewPromotion: "catalog",
  Promotion: "catalog",
  Extensions: "catalog",
  NewExtension: "catalog",
  Extension: "catalog",
  // This and the reports have the places that somebody may get to, and no others.
  Setup: "any",
  Settings: "settings",
  Servers: "settings",
  NewServer: "settings",
  Server: "settings",
  MailAccounts: "settings",
  NewMailAccount: "settings",
  MailAccount: "settings",
  Gateways: "settings",
  Registrars: "settings",
  Currencies: "settings",
  TaxRules: "settings",
  UnionTaxRules: "settings",
  Authorities: "settings",
  MailTemplates: "settings",
  MailTemplate: "settings",
  OwnTemplates: "settings",
  Hooks: "settings",
  NewHook: "settings",
  Hook: "settings",
  HookDelivery: "settings",
  NewOwnTemplate: "settings",
  OwnTemplate: "settings",
  Admins: "admins",
  Roles: "admins",
  ApiKeys: "admins",
  Reports: "any",
  Report: "reports",
  Activities: "logs",
  ModuleCalls: "logs",
  Mails: "logs",
  Calendar: "any",
  Todos: "any",
  Board: "any",
  Notebook: "any",
  Health: "logs",
  FirstSteps: "settings",
  IncomingMails: "logs",
  Failures: "logs",
  DailyWork: "logs",
  NotFound: "any",
};

const entrances: ReadonlyArray<Tag> = ["SignIn", "ForgotPassword"];
export const isEntrance = ({ _tag }: StaffRoute): boolean => Array.contains(entrances, _tag);
export const isOpen = isEntrance;
