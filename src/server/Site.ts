/** Where people reach this installation, and the addresses that go out in mails and to payment processors. */
import { Context, Effect, Layer, Redacted, String } from "effect";
import { HttpApiClient } from "effect/http-api";

import { PictureRoute } from "#components/Pictures";
import { CustomerRoute, pageAt } from "#customer/routes";
import type { Realm } from "#domain/Access";
import { accountInAddress } from "#domain/api/Access";
import { CustomerSide } from "#domain/api/CustomerSide";
import type { CalendarDate } from "#domain/CalendarDate";
import type { Event } from "#domain/Hooks";
import type {
  AnnouncementId,
  ApiKeyId,
  CalendarEventId,
  CampaignId,
  ContactId,
  CustomerId,
  DomainId,
  DailyRunId,
  DisputeId,
  EmailLogId,
  ExportId,
  FailureId,
  InvoiceId,
  NetworkIssueId,
  JointPaymentId,
  MailAccountId,
  OrderId,
  PayableId,
  PictureId,
  ProjectId,
  ProjectTaskId,
  QuoteId,
  ServiceId,
  StockWaitId,
  TicketId,
  TodoId,
  TransactionId,
} from "#domain/Ids";
import type { Language } from "#domain/Language";
import { consentPath } from "#domain/MailAccounts";
import { type GatewayName, notificationsPath } from "#domain/Modules";
import type { Side } from "#domain/Payments";
import type { ReportName } from "#domain/Reports";
import type { ViewConditions } from "#domain/SavedViews";
import { addressIn } from "#domain/Site";
import type { Span } from "#domain/Spans";
import type { TicketNumber } from "#domain/Support";
import type { HostName, Slug } from "#domain/Text";
import { StaffRoute } from "#staff/routes";
import { addressOf } from "#staff/Viewed";

import * as Variables from "./Variables.ts";

/** The addresses of the API below that of the installation. */
const addresses = HttpApiClient.urlBuilder(CustomerSide);

/** The links to all pages begin with the path of the installation, for as long as it is there. */
const lead = ({ pathname }: URL) =>
  Effect.forEach([CustomerRoute, StaffRoute, PictureRoute], ({ base, setBase }) =>
    Effect.acquireRelease(
      Effect.sync(() => {
        const before = base();
        setBase(pathname);
        return before;
      }),
      (before) => Effect.sync(() => setBase(before)),
    ),
  );

export class Site extends Context.Service<Site, { readonly url: URL; readonly source: URL }>()("wsctl/server/Site") {
  /**
   * `WSCTL_URL` is the address, such as `https://my.example.com` or `https://example.com/billing`.
   * Who runs a changed wsctl says with `WSCTL_SOURCE_URL` where its source is.
   */
  static readonly layer = Layer.effect(
    this,
    Effect.map(
      Effect.all({
        url: Variables.url.config,
        source: Variables.sourceUrl.config,
      }),
      Site.of,
    ).pipe(Effect.tap(({ url }) => lead(url))),
  );
}

/** What an event is about. */
type Subjects = Pick<Event, "customer" | "domain" | "invoice" | "order" | "quote" | "service" | "ticket">;

/** The address of a page. Its path can be printed only once it is known where the installation is. */
const link = (path: () => string) => Effect.map(Site, ({ url }) => new URL(path(), url));

/** The address of a part of the API. */
const call = (path: string) => Effect.map(Site, ({ url }) => new URL(addressIn({ url: url.href }, path)));

/** The account that a link leads into, if whoever follows it may get into several. */
export const Within = Context.Reference<CustomerId | null>("wsctl/server/Within", { defaultValue: () => null });

/** The address of a page about something in an account. */
const linkWithin = (path: () => string) =>
  Effect.gen(function* () {
    const page = yield* link(path);
    const account = yield* Within;
    if (account !== null) page.searchParams.set(accountInAddress, account);
    return page;
  });

/** Any page for customers. */
export const customerPage = (page: CustomerRoute) => linkWithin(() => CustomerRoute.print(page));

/** Where a panel asks where someone goes who follows one of the links in it. */
export const panelEntrance = call("/panel/entrance");

export const invoicePage = (id: InvoiceId) => linkWithin(() => CustomerRoute.Invoice.href({ params: { id } }));
export const orderPage = (id: OrderId) => linkWithin(() => CustomerRoute.Order.href({ params: { id } }));
export const statementPage = (search: Span) => linkWithin(() => CustomerRoute.Statement.href({ search }));
export const projectPage = (id: ProjectId) => linkWithin(() => CustomerRoute.Project.href({ params: { id } }));

/** Where a customer confirms a task of a project. */
export const taskPage = (id: ProjectId, task: ProjectTaskId) =>
  linkWithin(() => CustomerRoute.Project.href({ params: { id }, search: { do: "accept", task } }));

/** Where several invoices are paid at once. */
export const jointPaymentPage = (id: JointPaymentId) =>
  linkWithin(() => CustomerRoute.JointPayment.href({ params: { id } }));

/** Where a customer comes back to from the page of a payment processor, which is told of what came of it. */
export const returnPage = (id: PayableId, gateway: GatewayName) => call(`/api/payables/${id}/return/${gateway}`);

/** The same for whoever pays for what they have just ordered, and goes on with their order then. */
export const orderReturnPage = (id: OrderId, gateway: GatewayName) => call(`/api/orders/${id}/return/${gateway}`);

/** Where somebody pays who has a link for that, and where they come back to from the page of a payment processor. */
export const sharedPaymentPage = (token: Redacted.Redacted) =>
  link(() => CustomerRoute.SharedPayment.href({ params: { token: Redacted.value(token) } }));
export const sharedReturnPage = (token: Redacted.Redacted, gateway: GatewayName) =>
  call(`/api/payment-links/${Redacted.value(token)}/return/${gateway}`);

/** Where somebody leaves a payment method for a customer without signing in, and where they come back to. */
export const methodLinkPage = (token: Redacted.Redacted) =>
  link(() => CustomerRoute.MethodLink.href({ params: { token: Redacted.value(token) } }));
export const methodReturnPage = (token: Redacted.Redacted, gateway: GatewayName) =>
  call(`/api/method-links/${Redacted.value(token)}/return/${gateway}`);

/** A page that hands the browser on to a page of a payment processor, with a form that it posts there. */
export const forwardPage = (note: string) => call(`/api/forward?note=${note}`);

/** Where a payment processor tells what has become of a payment. */
export const notificationsPage = (gateway: GatewayName) => call(notificationsPath(gateway));

/** Where someone comes back to who has given a payment method to be kept, and the page they come from. */
export const keptPage = (side: Side, id: CustomerId, gateway: GatewayName) =>
  call(`/api/payment-methods/${side}/${id}/return/${gateway}`);
export const payMethodsPage = (side: Side, id: CustomerId) =>
  side === "customer"
    ? Effect.provideService(
        linkWithin(() => CustomerRoute.PayMethods.href()),
        Within,
        id,
      )
    : link(() => StaffRoute.CustomerPayMethods.href({ params: { id } }));

/** Where customers sign in. */
export const signInPage = link(() => CustomerRoute.SignIn.href());

/** Where somebody sees how and where they are signed in. */
export const securityPage = (realm: Realm) =>
  link(() => (realm === "staff" ? StaffRoute : CustomerRoute).Security.href());

export const accountsPage = link(() => CustomerRoute.Accounts.href());
export const membersPage = linkWithin(() => CustomerRoute.Members.href());
export const memberPage = (id: ContactId) => linkWithin(() => CustomerRoute.Member.href({ params: { id } }));
export const contactsPage = linkWithin(() => CustomerRoute.Contacts.href());
export const homePage = linkWithin(() => CustomerRoute.Home.href());
export const servicesPage = linkWithin(() => CustomerRoute.Services.href());
export const servicePage = (id: ServiceId) => linkWithin(() => CustomerRoute.Service.href({ params: { id } }));
/** Where its customer chooses another plan for a service. */
export const planPage = (id: ServiceId) =>
  linkWithin(() => CustomerRoute.ServicePart.href({ params: { id, part: "plan" } }));
export const domainPage = (name: HostName) => linkWithin(() => CustomerRoute.Domain.href({ params: { name } }));
/** What somebody is offered of a domain of another customer, whichever of their accounts they open for it. */
export const offeredDomainPage = (id: DomainId) => link(() => CustomerRoute.Domains.href({ search: { offer: id } }));
/** What the store has of a name, for whoever wants to register it. */
export const searchPage = (name: HostName) => linkWithin(() => CustomerRoute.DomainSearch.href({ search: { name } }));
/** What is kept of a product for whoever has waited for it. */
export const keptStockPage = (params: { readonly group: Slug; readonly product: Slug }, id: StockWaitId) =>
  linkWithin(() => CustomerRoute.Product.href({ params, search: { kept: id } }));
export const quotePage = (id: QuoteId) => linkWithin(() => CustomerRoute.Quote.href({ params: { id } }));

/** What customers say about themselves. */
export const filesPage = linkWithin(() => CustomerRoute.Files.href());
export const creditPage = linkWithin(() => CustomerRoute.Credit.href());
export const profilePage = linkWithin(() => CustomerRoute.Account.href());

/** Where affiliates see what they have earned. */
export const affiliatePage = linkWithin(() => CustomerRoute.Affiliate.href());

/** What affiliates give to others. */
export const affiliateLink = (code: string) => link(() => CustomerRoute.Referral.href({ params: { code } }));

/** Customers sign in to read a ticket. A guest needs its key. */
export const ticketPage = (number: TicketNumber, key: string | null) =>
  key === null
    ? linkWithin(() => CustomerRoute.Ticket.href({ params: { number } }))
    : link(() => CustomerRoute.Ticket.href({ params: { number }, search: { key } }));

/** Where someone who gets news and offers ends that, and where the program does it with which they read mail. */
export const unsubscribePage = (token: string) => link(() => CustomerRoute.Unsubscribe.href({ params: { token } }));
/** Where somebody shows that an address is theirs which is to follow the network, what is told of an issue, and where customers choose. */
export const confirmFollowingPage = (token: string) =>
  link(() => CustomerRoute.ConfirmFollowing.href({ params: { token } }));
/** Where somebody shows that an address is theirs which is to hear of a product that is sold out. */
export const confirmWaitPage = (token: string) => link(() => CustomerRoute.ConfirmWait.href({ params: { token } }));
export const networkIssuePage = (id: NetworkIssueId) => link(() => CustomerRoute.NetworkIssue.href({ params: { id } }));
export const followingPage = linkWithin(() => CustomerRoute.Status.href({ search: { do: "follow" } }));
export const unsubscribeCall = (token: string) => call(`/api/unsubscribe/${token}`);

/** Where an administrator comes back to who has let wsctl into a mailbox, and the pages to go on from there. */
export const consentReturn = call(consentPath);
export const mailAccountPage = (id: MailAccountId) => link(() => StaffRoute.MailAccount.href({ params: { id } }));
export const mailAccountsPage = link(() => StaffRoute.Connections.href({ search: { kind: "mail" } }));
/** Where the pictures of texts are, for where those are read outside of any page. */
export const pictureAddresses = Effect.map(
  Site,
  ({ url }) =>
    (id: PictureId): string =>
      new URL(PictureRoute.Picture.href({ params: { id } }), url).href,
);

/** The pages and the addresses of what feed readers get. */
export const newsPage = link(() => CustomerRoute.News.href());
export const announcementPage = (id: AnnouncementId) => link(() => CustomerRoute.Announcement.href({ params: { id } }));
export const newsFeed = (language: Language) => call(addresses.content.newsFeed({ query: { language } }));

export const networkPage = link(() => CustomerRoute.Status.href());
export const issuePage = (id: NetworkIssueId) => link(() => CustomerRoute.NetworkIssue.href({ params: { id } }));
export const networkFeed = (language: Language) => call(addresses.content.networkFeed({ query: { language } }));

/** The calendar of an administrator, for calendar programs. */
export const ownCalendar = (token: Redacted.Redacted) => call(`/api/calendars/staff/${Redacted.value(token)}`);

/** A day of the calendar, or an event of it. */
export const staffCalendarPage = (search: { readonly day: CalendarDate; readonly edit?: CalendarEventId }) =>
  link(() => StaffRoute.Calendar.href({ search }));
export const staffOrderPage = (id: OrderId) => link(() => StaffRoute.Order.href({ params: { id } }));
export const staffTicketPage = (id: TicketId) => link(() => StaffRoute.Ticket.href({ params: { id } }));

/** The page for staff that is closest to what an event is about. */
export const staffPage = ({ customer, domain, invoice, order, quote, service, ticket }: Subjects) =>
  Effect.map(Site, ({ url }) => {
    const path = ticket
      ? StaffRoute.Ticket.href({ params: { id: ticket.id } })
      : order
        ? StaffRoute.Order.href({ params: { id: order.id } })
        : quote
          ? StaffRoute.Quote.href({ params: { id: quote.id } })
          : invoice
            ? StaffRoute.Invoice.href({ params: { id: invoice.id } })
            : service
              ? StaffRoute.Service.href({ params: { id: service.id } })
              : domain
                ? StaffRoute.Domain.href({ params: { id: domain.id } })
                : customer
                  ? StaffRoute.Customer.href({ params: { id: customer.id } })
                  : null;
    return path === null ? null : new URL(path, url).href;
  });

export const staffServicePage = (id: ServiceId) => link(() => StaffRoute.Service.href({ params: { id } }));
export const staffQuotePage = (id: QuoteId) => link(() => StaffRoute.Quote.href({ params: { id } }));
export const staffDailyRunPage = (id: DailyRunId) => link(() => StaffRoute.DailyRun.href({ params: { id } }));
export const staffViewPage = (conditions: ViewConditions) => link(() => addressOf(conditions));
export const staffTodoPage = (id: TodoId) => link(() => StaffRoute.Todo.href({ params: { id } }));
export const staffProjectPage = (id: ProjectId) => link(() => StaffRoute.Project.href({ params: { id } }));
export const staffCustomerPage = (id: CustomerId) => link(() => StaffRoute.Customer.href({ params: { id } }));
export const staffFilesPage = (id: CustomerId) => link(() => StaffRoute.CustomerFiles.href({ params: { id } }));
export const staffNotesPage = (id: CustomerId) => link(() => StaffRoute.CustomerNotes.href({ params: { id } }));
export const staffFindingsPage = link(() => StaffRoute.DomainFindings.href());
export const staffFailurePage = (id: FailureId) => link(() => StaffRoute.Failure.href({ params: { id } }));
export const staffDisputePage = (id: DisputeId) => link(() => StaffRoute.Dispute.href({ params: { id } }));
export const staffTransactionPage = (id: TransactionId) => link(() => StaffRoute.Transaction.href({ params: { id } }));
export const staffInvoicePage = (id: InvoiceId) => link(() => StaffRoute.Invoice.href({ params: { id } }));
export const staffMailPage = (id: EmailLogId) => link(() => StaffRoute.LogEntry.href({ params: { id } }));
export const staffCampaignPage = (id: CampaignId) => link(() => StaffRoute.Campaign.href({ params: { id } }));
export const staffReportPage = (name: ReportName, span: Span | null) =>
  link(() => StaffRoute.Report.href({ params: { name }, ...(span === null ? {} : { search: span }) }));
export const staffExportPage = (id: ExportId) => link(() => StaffRoute.Export.href({ params: { id } }));
export const staffServersPage = link(() => StaffRoute.Servers.href());
export const staffBlocksPage = link(() => StaffRoute.Blocks.href());

const tokenPages = {
  invite: "Invitation",
  keep: "KeepSecondStep",
  reset: "ChoosePassword",
  restore: "RestoreEmail",
  verify: "VerifyEmail",
} as const;

/** Where someone is asked whether a program may learn of them what it wants. */
export const consentPage = (request: string) => link(() => CustomerRoute.Consent.href({ search: { request } }));

/** Where a service with which customers sign in sends them back to. */
export const signInReturnPage = (slug: Slug) => link(() => CustomerRoute.SignInWith.href({ params: { slug } }));

/** Where a link leads that lets a customer into an account, choose a password, or verify an address. */
export const tokenPage = (purpose: keyof typeof tokenPages, token: Redacted.Redacted) =>
  link(() => CustomerRoute[tokenPages[purpose]].href({ params: { token: Redacted.value(token) } }));

/** Where an administrator replaces a key of their own. */
export const ownKeyPage = (id: ApiKeyId) => link(() => StaffRoute.OwnKey.href({ params: { id } }));

/** Where one of the staff accepts their account, or chooses a new password. */
export const staffPasswordPage = (token: Redacted.Redacted) =>
  link(() => StaffRoute.ChoosePassword.href({ params: { token: Redacted.value(token) } }));

/** Where somebody says whether mail of a customer may be forwarded to them. */
export const forwardConsentPage = (token: Redacted.Redacted) =>
  link(() => CustomerRoute.ForwardConsent.href({ params: { token: Redacted.value(token) } }));

/** Where somebody gets into the control panel of a website who has a pass for it. */
export const passPage = (token: Redacted.Redacted) =>
  link(() => CustomerRoute.GuestPanel.href({ params: { token: Redacted.value(token) } }));

/** Where a customer sees the new password of a service once. */
export const servicePasswordPage = (token: Redacted.Redacted) =>
  link(() => CustomerRoute.ServicePassword.href({ params: { token: Redacted.value(token) } }));

/** Where whoever runs the server sets up a new installation. */
export const installationPage = (token: Redacted.Redacted) =>
  link(() => StaffRoute.Installation.href({ params: { token: Redacted.value(token) } }));

/** Where a link leads that signs someone in, and the page to which it leads them then. */
export const entryPage = (token: Redacted.Redacted, page: CustomerRoute) =>
  Effect.map(
    link(() =>
      CustomerRoute.Enter.href({
        params: { token: Redacted.value(token) },
        search: { next: CustomerRoute.print(page) },
      }),
    ),
    ({ href }) => Redacted.make(href),
  );

/** The page for customers that has an address below that of the installation, such as `/invoices`. */
export const pageBelow = (path: string) =>
  Effect.map(Site, ({ url }) => pageAt(String.replace(/^\/+/, "./")(path), url));
