/** Where people reach this installation, and the addresses that go out in mails and to payment processors. */
import { Array, Config, Context, Effect, Layer, Redacted, Schema } from "effect";

import { CustomerRoute } from "#customer/routes";
import type { DomainId, InvoiceId, OrderId, QuoteId, ServiceId, TicketId } from "#domain/Ids";
import type { GatewayName } from "#domain/Modules";
import type { TicketNumber } from "#domain/Support";
import { StaffRoute } from "#staff/routes";

import packageJson from "../../package.json" with { type: "json" };

const ownMachine = ["localhost", "127.0.0.1", "[::1]"];

/** Passwords and cookies cross the network, so nobody may read along. */
const Address = Schema.URLFromString.check(
  Schema.makeFilter(
    ({ hostname, protocol }) =>
      protocol === "https:" || (protocol === "http:" && Array.contains(ownMachine, hostname)) || "an https address",
  ),
  Schema.makeFilter(
    ({ hash, pathname, search }) => (pathname === "/" && search === "" && hash === "") || "an address without a path",
  ),
);

export class Site extends Context.Service<Site, { readonly url: URL; readonly source: URL }>()("whm/server/Site") {
  /**
   * `WHM_URL` is the address without a path, such as `https://my.example.com`.
   * Who runs a changed whm says with `WHM_SOURCE_URL` where its source is.
   */
  static readonly layer = Layer.effect(
    this,
    Effect.map(
      Effect.all({
        url: Config.schema(Address, "WHM_URL"),
        source: Config.URL("WHM_SOURCE_URL").pipe(Config.withDefault(new URL(packageJson.homepage))),
      }),
      Site.of,
    ),
  );
}

const link = (path: string) => Effect.map(Site, ({ url }) => new URL(path, url));

export const invoicePage = (id: InvoiceId) => link(CustomerRoute.Invoice.href({ params: { id } }));

/** Where a customer comes back to from the page of a payment processor, which is told of what came of it. */
export const returnPage = (id: InvoiceId, gateway: GatewayName) => link(`/api/invoices/${id}/return/${gateway}`);

/** Where customers sign in. */
export const signInPage = link(CustomerRoute.SignIn.href());

export const servicePage = (id: ServiceId) => link(CustomerRoute.Service.href({ params: { id } }));
export const domainPage = (id: DomainId) => link(CustomerRoute.Domain.href({ params: { id } }));
export const quotePage = (id: QuoteId) => link(CustomerRoute.Quote.href({ params: { id } }));

/** What affiliates give to others. */
export const affiliateLink = (code: string) => link(CustomerRoute.Referral.href({ params: { code } }));

/** Customers sign in to read a ticket. A guest needs its key. */
export const ticketPage = (number: TicketNumber, key: string | null) =>
  link(CustomerRoute.Ticket.href({ params: { number }, search: key === null ? {} : { key } }));

/** Where someone who gets news and offers ends that, and where the program does it with which they read mail. */
export const unsubscribePage = (token: string) => link(CustomerRoute.Unsubscribe.href({ params: { token } }));
export const unsubscribeCall = (token: string) => link(`/api/unsubscribe/${token}`);

export const staffOrderPage = (id: OrderId) => link(StaffRoute.Order.href({ params: { id } }));
export const staffTicketPage = (id: TicketId) => link(StaffRoute.Ticket.href({ params: { id } }));
export const staffFailuresPage = link(StaffRoute.Failures.href());

/** Where a link leads that lets someone choose a password, or verify an address. */
export const tokenPage = (purpose: "reset" | "verify", token: Redacted.Redacted) =>
  link(
    CustomerRoute[purpose === "reset" ? "ChoosePassword" : "VerifyEmail"].href({
      params: { token: Redacted.value(token) },
    }),
  );
