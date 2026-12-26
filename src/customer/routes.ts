/** The pages for customers and visitors. Every link is printed from here, so that none leads to nowhere. */
import { Array, Option, Schema, Struct } from "effect";
import { Route } from "effect/ui";

import { Years } from "#domain/Cart";
import { AnnouncementFilter, FindingKind } from "#domain/Content";
import { OwnCorrectionFilter } from "#domain/Corrections";
import { SignInPart } from "#domain/Credentials";
import { OwnCreditFilter } from "#domain/Credit";
import { OwnFileFilter } from "#domain/CustomerFiles";
import { Given } from "#domain/CustomFields";
import { Cycle } from "#domain/Cycle";
import { MemberDeeds } from "#domain/History";
import {
  AnnouncementId,
  ArticleId,
  CategoryId,
  CommissionId,
  ContactId,
  CorrectionId,
  CustomerFileId,
  CustomerId,
  DomainId,
  EmailLogId,
  ErrandId,
  InvoiceId,
  JointPaymentId,
  NetworkIssueId,
  OrderId,
  PayMethodId,
  PayableId,
  PayoutId,
  ProjectId,
  ProjectTaskId,
  QuoteId,
  ServiceId,
  StockWaitId,
  TicketFeeId,
} from "#domain/Ids";
import { OwnInvoiceFilter } from "#domain/Invoices";
import { MailFilter } from "#domain/Mail";
import { GatewayName } from "#domain/Modules";
import { OrderFilter } from "#domain/Orders";
import { OwnDomainPart } from "#domain/OwnDomains";
import { OwnProductFilter } from "#domain/OwnProducts";
import { KeptOutcome, OwnChargeFilter, Unpaid } from "#domain/Payments";
import { OwnProjectFilter } from "#domain/Projects";
import { OwnQuoteFilter } from "#domain/Quotes";
import { letsIn } from "#domain/SecretAddress";
import { ServicePart } from "#domain/Services";
import { SpanFilter } from "#domain/Spans";
import { DomainSource, DomainState, Narrowing } from "#domain/Store";
import { OwnTicketFilter, TicketNumber } from "#domain/Support";
import { HostName, NameLanguage, Line, OptionalLine, Slug } from "#domain/Text";
import { RecordKind, RecordUse } from "#domain/Zone";

const text = Schema.optional(Schema.String);
const New = Schema.Literal("new");

/** The parts of the page about signing in, each of which is changed in front of it. */
const SecurityPart = Schema.Literals([...SignInPart.literals, "email"]);
export type SecurityPart = typeof SecurityPart.Type;

/**
 * What came of the payment of an order: what a processor says to whoever comes back unpaid, or that it goes on with what
 * was chosen at the checkout.
 */
export const OrderPayment = Schema.Literals([...Unpaid.literals, "begun"]);

/** The pages about a service beside its first one, some of which have a form in front of them. */
const servicePart = {
  form: Schema.optionalKey(Schema.Literals(["mailbox", "forward", "limit"])),
  /** The mailbox or the forwarded name that the form is about. Without one it is for a new one. */
  address: Schema.optionalKey(Schema.String),
  /** Which addresses are listed, if not all. */
  show: Schema.optionalKey(Schema.Literals(["mailbox", "forward"])),
  /** The backup that is gone back to, in front of the others. */
  backup: Schema.optionalKey(Schema.String),
};
export const ServicePartSearch = Schema.Struct(servicePart);

/** What stands in front of the page of a machine: how it is made anew, or the name to which one of its addresses leads back. */
const serviceDeeds = {
  do: Schema.optionalKey(Schema.Literal("reinstall")),
  reverse: Schema.optionalKey(Schema.String),
};
export const ServiceDeeds = Schema.Struct(serviceDeeds);

/** The pages about a domain beside its first one. */
const domainPart = {
  /** What is entered in front of the page. */
  form: Schema.optionalKey(Schema.Literals(["new", "import", "mail", "web"])),
  /** The record or the forward that is changed there. */
  record: Schema.optionalKey(Schema.String),
  /** What narrows the records down. */
  search: Schema.optionalKey(OptionalLine),
  kind: Schema.optionalKey(RecordKind),
  use: Schema.optionalKey(RecordUse),
};

/** What a list of products shows of its part, and the form for those that are ticked, which stands in front of it. */
const productSearch = {
  ...Struct.omit(OwnProductFilter.fields, ["part"]),
  form: Schema.optionalKey(Schema.Literal("domains")),
};

/** A product of the store as an address names it: `hosting/start`. */
const ProductPath = Schema.TemplateLiteralParser([Slug, "/", Slug]);
export type ProductPath = typeof ProductPath.Type;

export const CustomerRoute = Route.union({
  Home: Route.make("/"),

  Store: Route.make("/store", { search: { name: text } }),
  ProductGroup: Route.make("/store/:group", {
    params: { group: Slug },
    /** How often one wants to pay. */
    search: { cycle: Schema.optionalKey(Cycle) },
  }),
  Product: Route.make("/store/:group/:product", {
    params: { group: Slug, product: Slug },
    search: {
      cycle: Schema.optionalKey(Cycle),
      /** How one wants to come by the domain for it. */
      domain: Schema.optionalKey(DomainSource),
      /** What was kept of it for whoever has waited for it. */
      kept: Schema.optionalKey(StockWaitId),
      /** The costs of the first year stand in front of it. */
      price: Schema.optionalKey(Schema.Literal("year")),
    },
  }),
  /** Where a link from a mail leads with which somebody shows that an address is theirs that is to hear of a product. */
  ConfirmWait: Route.make("/waiting/:token", { params: { token: Schema.String } }),
  /** Whoever has a domain elsewhere can bring it here. */
  DomainSearch: Route.make("/domain-search", {
    search: {
      name: text,
      ...Narrowing.fields,
      /** Only names in it are shown. */
      state: Schema.optionalKey(DomainState),
      /** A whole list of names, one in each line, of which those without an extension get the one that is looked for. */
      names: Schema.optionalKey(Schema.String),
      /** For how long the domains of a list shall be had. */
      years: Schema.optionalKey(Schema.FiniteFromString.pipe(Schema.decodeTo(Years))),
      /** The language of a name in other letters than a to z, if it is not the one that is likely. */
      language: Schema.optionalKey(NameLanguage),
      /** What stands in front of the search. */
      form: Schema.optionalKey(Schema.Literals(["transfer", "record"])),
      /** The domain that is to come here, also in front of it. */
      transfer: Schema.optionalKey(HostName),
    },
  }),
  /** What the registry says of a name, such as who has it. */
  Whois: Route.make("/domain-search/:name", { params: { name: HostName } }),
  /** The link of an affiliate, which leads on to a product or to the whole store. */
  Referral: Route.make("/a/:code", { params: { code: Line }, search: { to: Schema.optionalKey(ProductPath) } }),
  Checkout: Route.make("/checkout", {
    search: {
      /** What stands in front of the order. */
      form: Schema.optionalKey(Schema.Literals(["signIn", "registrant", "handOn"])),
      /** The domain of which there is more to choose, also in front of it. */
      domain: Schema.optionalKey(HostName),
      /** Whoever comes back from another service makes their account with it. */
      with: Schema.optionalKey(Schema.Literal("elsewhere")),
    },
  }),

  SignIn: Route.make("/login", { search: { next: text } }),
  /** Whoever has forgotten the password, or signs in without it, goes on there with a code from a mail. */
  SignInCode: Route.make("/login/code", {
    search: { next: text, for: Schema.optionalKey(Schema.Literal("password")) },
  }),
  /** What helps whoever has lost the second step. Another device of theirs is first, as it takes no longer than a minute. */
  Recover: Route.make("/login/recover", {
    search: { next: text, way: Schema.optionalKey(Schema.Literals(["code", "staff"])) },
  }),
  /** Where somebody keeps the second step that staff were asked to take away. */
  KeepSecondStep: Route.make("/login/keep/:token", { params: { token: Schema.String } }),
  RestoreEmail: Route.make("/login/restore/:token", { params: { token: Schema.String } }),
  /** Whoever comes back from another service with which they sign in may make an account with it. */
  Register: Route.make("/register", {
    search: {
      next: text,
      /** Values of custom fields that a link gives, as `key:value`. */
      field: Schema.optionalKey(Schema.Array(Given)),
    },
  }),
  /** Where another service sends back whoever signs in there. */
  SignInWith: Route.make("/login/with/:slug", {
    params: { slug: Slug },
    search: {
      code: text,
      state: text,
      error: text,
      /** Whether they become somebody new here instead of connecting it with who they are. */
      do: Schema.optionalKey(Schema.Literal("register")),
    },
  }),
  ChoosePassword: Route.make("/password/:token", { params: { token: Schema.String } }),
  /** Where a mail leads that has a link to the new password of a service. */
  ServicePassword: Route.make("/service-password/:token", { params: { token: Schema.String } }),
  /** Where somebody says whether mail of a customer may be forwarded to them. */
  ForwardConsent: Route.make("/forward/:token", { params: { token: Schema.String } }),
  /** Where somebody gets into the control panel of a website of a customer who has sent them a link. */
  GuestPanel: Route.make("/access/:token", { params: { token: Schema.String } }),
  VerifyEmail: Route.make("/verify/:token", { params: { token: Schema.String } }),
  /** Where the invitation into the account of somebody else leads. */
  Invitation: Route.make("/invitation/:token", {
    params: { token: Schema.String },
    /** Whoever is new can sign in with another address than the one to which the invitation went. */
    search: { do: Schema.optionalKey(Schema.Literal("address")) },
  }),
  /** Where a link leads with which a program of the operator signs someone in. */
  Enter: Route.make("/enter/:token", { params: { token: Schema.String }, search: { next: text } }),
  Unsubscribe: Route.make("/unsubscribe/:token", { params: { token: Schema.String } }),

  /** The accounts that someone gets into. Whoever was on the way to somewhere goes on there. */
  Accounts: Route.make("/accounts", {
    search: {
      next: text,
      do: Schema.optionalKey(Schema.Literal("new")),
      /** The account that somebody is about to leave. */
      leave: Schema.optionalKey(CustomerId),
    },
  }),
  /** With `edit` there is in front of it how the account gets another owner, or is closed. */
  Account: Route.make("/account", { search: { edit: Schema.optionalKey(Schema.Literals(["owner", "closing"])) } }),
  Security: Route.make("/account/security", { search: { edit: Schema.optionalKey(SecurityPart) } }),
  /** Where someone allows another program of the operator to learn who they are. */
  Consent: Route.make("/consent", { search: { request: Schema.String } }),
  Members: Route.make("/account/members", {
    search: {
      do: Schema.optionalKey(Schema.Literal("invite")),
      /** Where a part of the list of staff who were in the account begins. */
      before: Schema.optionalKey(ErrandId),
    },
  }),
  Member: Route.make("/account/members/:id", { params: { id: ContactId }, search: MemberDeeds.fields }),
  Contacts: Route.make("/account/contacts", { search: { edit: Schema.optionalKey(Schema.Union([New, ContactId])) } }),
  /** With `edit` there is in front of it how a file is sent: a new one, or this one with a signature. */
  Files: Route.make("/account/files", {
    search: { ...OwnFileFilter.fields, edit: Schema.optionalKey(Schema.Union([New, CustomerFileId])) },
  }),
  /** A mail that is open stands beside the others. */
  Mails: Route.make("/account/mails", { search: { ...MailFilter.fields, open: Schema.optionalKey(EmailLogId) } }),
  /** What stands in front of it: the form that adds one, one that is changed, or one that is to be deleted. */
  PayMethods: Route.make("/account/payment-methods", {
    search: {
      form: Schema.optionalKey(Schema.Literal("add")),
      edit: Schema.optionalKey(PayMethodId),
      remove: Schema.optionalKey(PayMethodId),
      kept: Schema.optionalKey(KeptOutcome),
      ...OwnChargeFilter.fields,
    },
  }),
  Affiliate: Route.make("/account/affiliate", {
    search: {
      commissions: Schema.optionalKey(CommissionId),
      payouts: Schema.optionalKey(PayoutId),
      /** The product to which the link leads that is given to others. */
      to: Schema.optionalKey(ProductPath),
      /** What stands in front of the page. */
      form: Schema.optionalKey(Schema.Literals(["payout", "qr"])),
    },
  }),

  /** All that someone has and had. Each part of it that goes on has a page of its own. */
  Products: Route.make("/products", {
    search: { part: Schema.optionalKey(Schema.Literal("ended")), ...productSearch },
  }),
  Sites: Route.make("/sites", { search: productSearch }),
  Services: Route.make("/services", { search: productSearch }),
  /** A website is found by its domain, and also by its ID, as any other service is. */
  Site: Route.make("/sites/:domain", { params: { domain: HostName } }),
  SitePart: Route.make("/sites/:domain/:part", {
    params: { domain: HostName, part: ServicePart },
    search: servicePart,
  }),
  /** Another domain for a website, beginning with the name that somebody looks for. */
  NewSiteDomain: Route.make("/sites/:domain/domains/new", {
    params: { domain: HostName },
    search: { name: Schema.optionalKey(Schema.String) },
  }),
  Service: Route.make("/services/:id", { params: { id: ServiceId }, search: serviceDeeds }),
  ServicePart: Route.make("/services/:id/:part", {
    params: { id: ServiceId, part: ServicePart },
    search: servicePart,
  }),
  /** All that is paid for again and again. The form is open for those that the address names. */
  Renewals: Route.make("/renewals", {
    search: { renew: Schema.optionalKey(Schema.Array(Schema.Union([ServiceId, DomainId]))) },
  }),
  Domains: Route.make("/domains", {
    search: {
      ...productSearch,
      /** The domain of another customer that somebody can take over, in front of the list. */
      offer: Schema.optionalKey(DomainId),
    },
  }),
  /** A domain is found by its name. */
  Domain: Route.make("/domains/:name", { params: { name: HostName } }),
  DomainPart: Route.make("/domains/:name/:part", {
    params: { name: HostName, part: OwnDomainPart },
    search: domainPart,
  }),
  DomainServers: Route.make("/domains/:name/dns/servers", { params: { name: HostName } }),
  DomainHosts: Route.make("/domains/:name/dns/hosts", { params: { name: HostName } }),
  Projects: Route.make("/projects", { search: OwnProjectFilter.fields }),
  Project: Route.make("/projects/:id", {
    params: { id: ProjectId },
    search: {
      do: Schema.optionalKey(Schema.Literals(["accept", "upload"])),
      /** The task that is confirmed or given back. */
      task: Schema.optionalKey(ProjectTaskId),
    },
  }),
  Orders: Route.make("/orders", { search: OrderFilter.fields }),
  Order: Route.make("/orders/:id", {
    params: { id: OrderId },
    search: { edit: Schema.optionalKey(Schema.Literals(["notes", "share"])), payment: Schema.optional(OrderPayment) },
  }),

  Invoices: Route.make("/invoices", { search: OwnInvoiceFilter.fields }),
  /** Whoever comes back from a payment processor and has not paid learns why. */
  Invoice: Route.make("/invoices/:id", {
    params: { id: InvoiceId },
    search: {
      payment: Schema.optional(Unpaid),
      form: Schema.optionalKey(Schema.Literals(["pay", "later", "objection", "share"])),
      /** How its amounts come about, instead of the invoice itself. */
      view: Schema.optionalKey(Schema.Literal("amounts")),
    },
  }),
  JointPayment: Route.make("/joint-payments/:id", {
    params: { id: JointPaymentId },
    search: { payment: Schema.optional(Unpaid), form: Schema.optionalKey(Schema.Literal("share")) },
  }),
  /** Where to send the money, for whoever pays by themselves. */
  BankTransfer: Route.make("/transfers/:id/:gateway", { params: { id: PayableId, gateway: GatewayName } }),
  /** Where somebody else pays for a customer who has sent them a link. */
  SharedPayment: Route.make("/pay/:token", {
    params: { token: Schema.String },
    search: { payment: Schema.optional(Unpaid) },
  }),
  /** Where somebody leaves a payment method for a customer, as staff have asked them for with a link. */
  MethodLink: Route.make("/payment-method/:token", {
    params: { token: Schema.String },
    search: { kept: Schema.optional(KeptOutcome) },
  }),
  SharedTransfer: Route.make("/pay/:token/transfer/:gateway", {
    params: { token: Schema.String, gateway: GatewayName },
  }),
  Corrections: Route.make("/corrections", { search: OwnCorrectionFilter.fields }),
  Correction: Route.make("/corrections/:id", { params: { id: CorrectionId } }),
  Credit: Route.make("/credit", {
    search: { ...OwnCreditFilter.fields, form: Schema.optionalKey(Schema.Literals(["add", "payout"])) },
  }),
  /** With `form` there is in front of it whether and how often it is sent by itself. */
  Statement: Route.make("/statement", {
    search: { ...SpanFilter.fields, form: Schema.optionalKey(Schema.Literal("sending")) },
  }),
  Quotes: Route.make("/quotes", { search: OwnQuoteFilter.fields }),
  /** With `form` there is in front of it what the customer accepts, or what they want to have changed. */
  Quote: Route.make("/quotes/:id", {
    params: { id: QuoteId },
    search: { form: Schema.optionalKey(Schema.Literals(["accept", "change"])) },
  }),

  Tickets: Route.make("/tickets", { search: OwnTicketFilter.fields }),
  /** What the message is about, if a page leads here that is about it. */
  NewTicket: Route.make("/tickets/new", {
    search: { service: Schema.optionalKey(ServiceId), subject: Schema.optionalKey(Line) },
  }),
  /**
   * Guests have the key of their ticket in the link. In front of it there is the form that changes a part with `edit`, and
   * paid work that staff have proposed with `fee`.
   */
  Ticket: Route.make("/tickets/:number", {
    params: { number: TicketNumber },
    search: {
      key: text,
      edit: Schema.optionalKey(Schema.Literals(["fields", "copies"])),
      fee: Schema.optionalKey(TicketFeeId),
    },
  }),
  Help: Route.make("/help", { search: { search: text, kind: Schema.optionalKey(FindingKind) } }),
  HelpCategory: Route.make("/help/categories/:id", { params: { id: CategoryId } }),
  Article: Route.make("/help/:id", { params: { id: ArticleId } }),
  News: Route.make("/news", { search: AnnouncementFilter.fields }),
  Announcement: Route.make("/news/:id", { params: { id: AnnouncementId } }),
  Status: Route.make("/status", {
    search: { before: Schema.optionalKey(NetworkIssueId), do: Schema.optionalKey(Schema.Literal("follow")) },
  }),
  /** Where a link from a mail leads with which somebody without an account shows that an address is theirs. */
  ConfirmFollowing: Route.make("/status/follow/:token", { params: { token: Schema.String } }),
  NetworkIssue: Route.make("/status/:id", { params: { id: NetworkIssueId } }),

  NotFound: Route.make("/*"),
});
export type CustomerRoute = typeof CustomerRoute.Type;
type Name = CustomerRoute["_tag"];

/** The pages that strangers see. All others send them to sign in. */
const open: ReadonlyArray<Name> = [
  "Home",
  "Store",
  "ProductGroup",
  "Product",
  "DomainSearch",
  "Whois",
  "Referral",
  "Checkout",
  "SignIn",
  "Register",
  "SignInWith",
  "SignInCode",
  "Recover",
  "KeepSecondStep",
  "RestoreEmail",
  "ChoosePassword",
  "ServicePassword",
  "ForwardConsent",
  "GuestPanel",
  "Invitation",
  "Enter",
  "Unsubscribe",
  "SharedPayment",
  "SharedTransfer",
  "MethodLink",
  "NewTicket",
  "Ticket",
  "Help",
  "HelpCategory",
  "Article",
  "News",
  "Announcement",
  "Status",
  "ConfirmFollowing",
  "ConfirmWait",
  "NetworkIssue",
  "NotFound",
];
/** Whether a page is there for visitors. */
export const isOpen = ({ _tag }: CustomerRoute): boolean => Array.contains(open, _tag);

/** The page for customers that has an address, if it is one of the installation at a place. */
export const pageAt = (address: string, place: URL): Option.Option<CustomerRoute> => {
  const found = URL.parse(address, place);
  return found?.origin === place.origin
    ? Option.filter(CustomerRoute.parse(`${found.pathname}${found.search}`), ({ _tag }) => _tag !== "NotFound")
    : Option.none();
};

/** Whether somebody comes to a ticket with its key from a mail. Without it, a visitor is asked where to send another one. */
const hasKey = (route: CustomerRoute): boolean => route._tag === "Ticket" && route.search.key !== undefined;

/** The page to which another one leads on, such as the sign-in. */
const nextOf = ({ search }: CustomerRoute): Option.Option<CustomerRoute> =>
  "next" in search && search.next !== undefined ? pageAt(search.next, new URL("https://here.invalid")) : Option.none();

/**
 * Whether whoever has the address of a page gets in with it, as with what another service says of who comes back. Nobody
 * else learns of it, such as a script that counts visits.
 */
export const isSecret = (route: CustomerRoute): boolean =>
  letsIn(route.params) || hasKey(route) || route._tag === "SignInWith" || Option.exists(nextOf(route), isSecret);

/** The pages for who is signed in, whether or not they have chosen an account. */
const personal: ReadonlyArray<Name> = ["Accounts", "Security", "Consent", "VerifyEmail"];
export const isPersonal = ({ _tag }: CustomerRoute): boolean => Array.contains(personal, _tag);

/** The pages for strangers that are about an account for everyone else. Who has chosen none is asked to. */
const either: ReadonlyArray<Name> = ["Home", "Checkout", "Ticket"];
export const needsChoice = (route: CustomerRoute): boolean =>
  !hasKey(route) && (Array.contains(either, route._tag) || !(isOpen(route) || isPersonal(route)));

/** The pages that make no sense to someone who is signed in. */
const entrances: ReadonlyArray<Name> = ["SignIn", "SignInCode", "Recover", "Register"];
export const isEntrance = ({ _tag }: CustomerRoute): boolean => Array.contains(entrances, _tag);
