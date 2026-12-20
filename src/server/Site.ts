/** Where people reach this installation, and the addresses that go out in mails and to payment processors. */
import { Array, Config, Context, Effect, Layer, Redacted, Schema, SchemaTransformation, String } from "effect";

import { CustomerRoute } from "#customer/routes";
import type { CalendarDate } from "#domain/CalendarDate";
import type { Event } from "#domain/Hooks";
import type {
  CustomerId,
  DomainId,
  InvoiceId,
  MailAccountId,
  OrderId,
  QuoteId,
  ServiceId,
  TicketId,
  TodoId,
} from "#domain/Ids";
import { consentPath } from "#domain/MailAccounts";
import type { GatewayName } from "#domain/Modules";
import { addressIn } from "#domain/Site";
import type { TicketNumber } from "#domain/Support";
import { StaffRoute } from "#staff/routes";

import packageJson from "../../package.json" with { type: "json" };

/** Where the source of an unchanged wsctl is. */
const source = new URL(String.replace(/^git\+(.*)\.git$/, "$1")(packageJson.repository.url));

const ownMachine = ["localhost", "127.0.0.1", "[::1]"];

/** Passwords and cookies cross the network, so nobody may read along. */
const Address = Schema.URLFromString.pipe(
  Schema.check(
    Schema.makeFilter(
      ({ hostname, protocol }) =>
        protocol === "https:" || (protocol === "http:" && Array.contains(ownMachine, hostname)) || "an https address",
    ),
    Schema.makeFilter(
      ({ hash, pathname, search }) =>
        (/^(?:\/[\w.~-]+)*\/?$/.test(pathname) && search === "" && hash === "") ||
        "an address that ends with its path, which has only letters, digits, and the signs . _ ~ -",
    ),
  ),
  // The path is a directory, in which everything else has its name.
  Schema.decode(
    SchemaTransformation.transform<URL, URL>({
      decode: (url) => new URL(`${String.replace(/\/$/, "")(url.href)}/`),
      encode: (url) => url,
    }),
  ),
);

/** From now on, the links to all pages begin with the path of the installation. */
const lead = ({ pathname }: URL) =>
  Effect.sync(() => {
    CustomerRoute.setBase(pathname);
    StaffRoute.setBase(pathname);
  });

export class Site extends Context.Service<Site, { readonly url: URL; readonly source: URL }>()("wsctl/server/Site") {
  /**
   * `WSCTL_URL` is the address, such as `https://my.example.com` or `https://example.com/billing`.
   * Who runs a changed wsctl says with `WSCTL_SOURCE_URL` where its source is.
   */
  static readonly layer = Layer.effect(
    this,
    Effect.map(
      Effect.all({
        url: Config.schema(Address, "WSCTL_URL"),
        source: Config.URL("WSCTL_SOURCE_URL").pipe(Config.withDefault(source)),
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

export const invoicePage = (id: InvoiceId) => link(() => CustomerRoute.Invoice.href({ params: { id } }));

/** Where a customer comes back to from the page of a payment processor, which is told of what came of it. */
export const returnPage = (id: InvoiceId, gateway: GatewayName) => call(`/api/invoices/${id}/return/${gateway}`);

/** Where customers sign in. */
export const signInPage = link(() => CustomerRoute.SignIn.href());

export const servicePage = (id: ServiceId) => link(() => CustomerRoute.Service.href({ params: { id } }));
export const domainPage = (id: DomainId) => link(() => CustomerRoute.Domain.href({ params: { id } }));
export const quotePage = (id: QuoteId) => link(() => CustomerRoute.Quote.href({ params: { id } }));

/** What customers say about themselves. */
export const profilePage = link(() => CustomerRoute.Account.href());

/** What affiliates give to others. */
export const affiliateLink = (code: string) => link(() => CustomerRoute.Referral.href({ params: { code } }));

/** Customers sign in to read a ticket. A guest needs its key. */
export const ticketPage = (number: TicketNumber, key: string | null) =>
  link(() => CustomerRoute.Ticket.href({ params: { number }, search: key === null ? {} : { key } }));

/** Where someone who gets news and offers ends that, and where the program does it with which they read mail. */
export const unsubscribePage = (token: string) => link(() => CustomerRoute.Unsubscribe.href({ params: { token } }));
export const unsubscribeCall = (token: string) => call(`/api/unsubscribe/${token}`);

/** Where an administrator comes back to who has let wsctl into a mailbox, and the pages to go on from there. */
export const consentReturn = call(consentPath);
export const mailAccountPage = (id: MailAccountId) => link(() => StaffRoute.MailAccount.href({ params: { id } }));
export const mailAccountsPage = link(() => StaffRoute.MailAccounts.href());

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

export const staffCustomerPage = (id: CustomerId) => link(() => StaffRoute.Customer.href({ params: { id } }));
export const staffServicePage = (id: ServiceId) => link(() => StaffRoute.Service.href({ params: { id } }));
export const staffDailyDayPage = (day: CalendarDate) =>
  link(() => StaffRoute.DailyWork.href({ search: { open: day } }));
export const staffTodoPage = (id: TodoId) => link(() => StaffRoute.Todos.href({ search: { edit: id } }));
export const staffFailuresPage = link(() => StaffRoute.Failures.href());

/** Where a link leads that lets someone choose a password, or verify an address. */
export const tokenPage = (purpose: "reset" | "verify", token: Redacted.Redacted) =>
  link(() =>
    CustomerRoute[purpose === "reset" ? "ChoosePassword" : "VerifyEmail"].href({
      params: { token: Redacted.value(token) },
    }),
  );
