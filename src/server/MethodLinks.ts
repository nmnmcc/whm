/**
 * Links with which somebody leaves a payment method for a customer without signing in, as staff have asked them for. What
 * was chosen when the link was made comes true with the method: invoices are charged to it, and it is the first one that
 * is charged from then on. Whoever has the link sees what that is, and gets at nothing else of the customer.
 */
import { and, eq, isNull } from "drizzle-orm";
import { Array, Effect, Redacted } from "effect";

import * as CalendarDate from "#domain/CalendarDate";
import { NotFound } from "#domain/Errors";
import type { PayMethodId } from "#domain/Ids";
import type { Addressee } from "#domain/Job";
import { type MethodLinkInput, type MethodLinkView, MethodRequest } from "#domain/MethodLinks";
import type { GatewayName } from "#domain/Modules";

import * as Charging from "./Charging.ts";
import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { mail } from "./Jobs.ts";
import * as Ledger from "./Ledger.ts";
import {
  Account,
  accountMoney,
  asked,
  auditAccount,
  first,
  inquiry,
  Office,
  ofAccount,
  operation,
  withAccount,
} from "./Operation.ts";
import * as Payables from "./Payables.ts";
import * as Payments from "./Payments.ts";
import * as Tokens from "./security/Tokens.ts";
import { methodLinkPage } from "./Site.ts";

const { methodLinks } = tables;

const over = MethodRequest.cases.Over.make({});

/** What staff choose from when they ask the customer of the account for a payment method. */
export const view = Effect.gen(function* () {
  const { read } = yield* Database;
  const { customer } = yield* Account;
  const { today } = yield* Office;
  const customerId = customer.id;
  const open = yield* read.query.methodLinks.findFirst({
    columns: { recipient: true, until: true },
    where: { customerId, until: { gte: today }, keptAt: { isNull: true } },
  });
  const unpaid = yield* read.query.invoices.findMany({
    where: { customerId, status: "unpaid" },
    orderBy: { dueOn: "asc", id: "asc" },
  });
  return {
    open: open ?? null,
    gateways: yield* Payments.keepersOfHolder,
    invoices: yield* Effect.forEach(Array.filter(unpaid, Payables.isOpen), (invoice) =>
      Effect.map(accountMoney(Ledger.balanceOf(invoice)), (balance) => ({
        id: invoice.id,
        number: Ledger.nameOf(invoice),
        balance,
      })),
    ),
    isAutomatic: !customer.chargeExempt,
  } satisfies MethodLinkView;
}).pipe(Effect.withSpan("MethodLinks.view"));

/** Somebody of the account, as they read their mails. */
const readerOf = Effect.fnUntraced(function* (to: Addressee) {
  const { read } = yield* Database;
  const { customer } = yield* Account;
  if (to._tag === "Owner") return { email: customer.email, language: customer.language };
  return yield* asked(
    read.query.contacts.findFirst({
      columns: { email: true, language: true },
      where: { id: to.id, customerId: customer.id },
    }),
  );
});

/** Asks somebody of the account for a payment method, in a mail with a link. The one from before is good no more. */
export const send = Effect.fn("MethodLinks.send")(function* ({ days, invoices, to, ...terms }: MethodLinkInput) {
  const writer = yield* Writer;
  const { customer } = yield* Account;
  const { now, today } = yield* Office;
  const customerId = customer.id;
  if (customer.status === "closed") return yield* Ledger.refuse("account_closed");
  const offered = yield* Payments.keepersOfHolder;
  if (!Array.every(terms.gateways, (gateway) => Array.contains(offered, gateway))) {
    return yield* Ledger.refuse("gateway_disabled");
  }
  const { email: recipient, language } = yield* readerOf(to);
  const jointPaymentId = Array.isReadonlyArrayEmpty(invoices) ? null : yield* Payables.join({ invoices });
  const { digest, token } = yield* Tokens.make;
  const until = CalendarDate.addDays(today, days);
  yield* writer.delete(methodLinks).where(eq(methodLinks.customerId, customerId));
  const { id } = yield* asked(
    first(
      writer
        .insert(methodLinks)
        .values({ ...terms, customerId, jointPaymentId, recipient, digest, until, createdAt: now })
        .returning({ id: methodLinks.id }),
    ),
  );
  const { href } = yield* methodLinkPage(token);
  // Nobody has to be able to sign in for it, so it goes to the address itself.
  yield* mail(
    { _tag: "Payer", customerId, to: recipient, language },
    { _tag: "MethodRequested", linkId: id, link: Redacted.make(href) },
  );
  return yield* auditAccount({ _tag: "MethodLinkSent", recipient, until });
});

/** Takes the link back that is good. */
export const withdraw = Effect.gen(function* () {
  const writer = yield* Writer;
  const { customer } = yield* Account;
  const { recipient } = yield* asked(
    first(
      writer
        .delete(methodLinks)
        .where(and(eq(methodLinks.customerId, customer.id), isNull(methodLinks.keptAt)))
        .returning({ recipient: methodLinks.recipient }),
    ),
  );
  return yield* auditAccount({ _tag: "MethodLinkWithdrawn", recipient });
}).pipe(Effect.withSpan("MethodLinks.withdraw"));

/** The link that a token is of, as long as it is good. */
const find = Effect.fnUntraced(function* (token: Redacted.Redacted) {
  const { read } = yield* Database;
  const { today } = yield* Office;
  const found = yield* read.query.methodLinks.findFirst({
    where: { digest: { eq: yield* Tokens.digestOf(token) }, until: { gte: today } },
    with: {
      customer: { columns: { status: true } },
      jointPayment: { with: { invoices: { orderBy: { dueOn: "asc", id: "asc" } } } },
    },
  });
  return found?.customer.status === "closed" ? undefined : found;
});

/** What somebody sees who has a link. */
export const look = Effect.fn("MethodLinks.look")(function* (token: Redacted.Redacted) {
  const link = yield* find(token);
  if (link === undefined) return over;
  const { gateways, isAutomatic, jointPayment, keptAt, until } = link;
  const all = jointPayment?.invoices ?? [];
  return yield* ofAccount(link.customerId)(
    Effect.gen(function* () {
      const { customer } = yield* Account;
      if (keptAt !== null) {
        return {
          _tag: "Kept",
          customer: customer.name,
          invoices: Array.map(all, (invoice) => ({
            number: Ledger.nameOf(invoice),
            isPaid: invoice.status === "paid",
          })),
        } satisfies MethodRequest;
      }
      const open = Array.filter(all, Payables.isOpen);
      return {
        _tag: "Open",
        customer: customer.name,
        until,
        gateways: Array.intersection(gateways, yield* Payments.keepersOfHolder),
        invoices: yield* Effect.forEach(open, (invoice) =>
          Effect.map(accountMoney(Ledger.balanceOf(invoice)), (balance) => ({
            number: Ledger.nameOf(invoice),
            balance,
          })),
        ),
        total: yield* accountMoney(Payables.balanceOf(open)),
        isAutomatic,
      } satisfies MethodRequest;
    }),
  );
});

/** The link with which a payment method can be left. */
const openLink = Effect.fnUntraced(function* (token: Redacted.Redacted) {
  const found = yield* find(token);
  return found === undefined || found.keptAt !== null ? yield* Ledger.refuse("link_expired") : found;
});

/** Begins to keep a payment method with a link, as `Payments.beginKeeping` does it for whoever is signed in. */
export const begin = Effect.fn("MethodLinks.begin")(function* (token: Redacted.Redacted, gateway: GatewayName) {
  const { customerId, gateways, isFirst } = yield* inquiry(openLink(token));
  if (!Array.contains(gateways, gateway)) return yield* Ledger.refuse("gateway_disabled");
  return yield* Payments.beginKeeping(customerId, gateway, {
    side: "customer",
    link: token,
    wishes: { name: "", address: null, position: isFirst ? 0 : null },
  });
});

/** Uses the link up for a payment method, so that what was asked with it happens once. Answers whether it was open. */
const useUp = Effect.fnUntraced(function* ({
  id,
  isAutomatic,
}: Pick<typeof methodLinks.$inferSelect, "id" | "isAutomatic">) {
  const writer = yield* Writer;
  const { now } = yield* Office;
  const used = yield* first(
    writer
      .update(methodLinks)
      .set({ keptAt: now })
      .where(and(eq(methodLinks.id, id), isNull(methodLinks.keptAt)))
      .returning({ id: methodLinks.id }),
  );
  if (used === undefined) return false;
  yield* Charging.setAutomatic(isAutomatic);
  return true;
});

/**
 * Finishes keeping a payment method when somebody comes back from the provider, and charges to it what was asked for. If
 * that is declined, the invoices stay to be paid, and the log of the customer says why.
 */
export const returned = Effect.fn("MethodLinks.returned")(function* (
  token: Redacted.Redacted,
  gateway: GatewayName,
  parameters: Readonly<Record<string, string>>,
  note: string | null,
) {
  const link = yield* inquiry(find(token));
  if (link === undefined) return yield* new NotFound();
  const { customerId, jointPaymentId } = link;
  const { methods, outcome } = yield* Payments.finishKeeping(customerId, gateway, parameters, note);
  const charge = (method: PayMethodId) =>
    jointPaymentId === null
      ? Effect.void
      : Payments.collect(jointPaymentId, method).pipe(
          Effect.catchTag(["ModuleError", "Refused", "NotFound"], () => Effect.void),
        );
  const [method] = methods;
  if (method !== undefined && (yield* operation(withAccount(customerId)(useUp(link))))) yield* charge(method);
  return outcome;
});
