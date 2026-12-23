/**
 * Services and domains that another customer takes over. Their time goes
 * along: what was paid for stays paid. Invoices stay with whom they were
 * written for, but renewals that are unpaid are taken off them, and the new
 * customer is billed for that time.
 */
import { eq, inArray, or } from "drizzle-orm";
import { Array, Effect, Predicate } from "effect";

import type { Activity } from "#domain/Activity";
import type { CustomerId, DomainId, ServiceId } from "#domain/Ids";
import { isLiveDomain, isLiveService } from "#domain/Vocabulary";

import { Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import * as Domains from "./Domains.ts";
import type { Item } from "./Invoices.ts";
import { refuse } from "./Ledger.ts";
import { Account, asked, audit, withAccount } from "./Operation.ts";
import * as Services from "./Services.ts";

const { customers, services, tickets } = tables;

/** Who takes something over from the customer of the account. Amounts are agreed in one currency, so both must have it. */
const recipient = Effect.fnUntraced(function* (id: CustomerId) {
  const writer = yield* Writer;
  const { customer } = yield* Account;
  const next = yield* asked(writer.query.customers.findFirst({ where: { id } }));
  if (next.id === customer.id) return yield* refuse("handover_to_owner");
  if (next.status === "closed") return yield* refuse("account_closed");
  return next.currency === customer.currency ? next : yield* refuse("handover_other_currency");
});

/** Runs an effect on the account of a customer who gives something to another one. Both are locked, in the order of all. */
const between =
  (from: CustomerId, to: CustomerId) =>
  <E, R>(give: Effect.Effect<(names: { readonly from: string; readonly to: string }) => Activity, E, R>) =>
    Effect.gen(function* () {
      const writer = yield* Writer;
      yield* writer
        .select({ id: customers.id })
        .from(customers)
        .where(inArray(customers.id, [from, to]))
        .orderBy(customers.id)
        .for("update");
      yield* withAccount(from)(
        Effect.gen(function* () {
          const { customer } = yield* Account;
          const next = yield* recipient(to);
          const activity = (yield* give)({ from: customer.name, to: next.name });
          yield* Effect.forEach([from, to], (id) => audit(activity, id), { discard: true });
        }),
      );
    });

/** What nobody has paid for yet that was ordered: its first period, and what it costs to set up. */
const isFirstPayment = ({ kind, periodStart }: Item, { registeredOn }: Pick<Services.Service, "registeredOn">) =>
  kind === "setup" || (kind === "service" && (Predicate.isNull(periodStart) || periodStart <= registeredOn));

/** Gives a service with its add-ons to another customer. */
export const giveService = Effect.fn("Holdings.giveService")(function* (id: ServiceId, to: CustomerId) {
  const { customerId: from } = yield* Services.subjectOf(id);
  yield* between(
    from,
    to,
  )(
    Effect.gen(function* () {
      const writer = yield* Writer;
      const service = yield* Services.serviceOf(id);
      if (Predicate.isNotNull(service.parentId)) return yield* refuse("handover_addon");
      if (!isLiveService(service.status)) return yield* refuse("service_not_active");
      const all = [service, ...(yield* Services.addonsOf(id))];
      const unpaid = yield* Effect.forEach(all, (one) =>
        Effect.map(
          Services.unpaidLines(one.id),
          Array.some((line) => isFirstPayment(line, one) || line.kind === "usage" || Services.isMade(line)),
        ),
      );
      if (Array.some(unpaid, (isUnpaid) => isUnpaid)) return yield* refuse("handover_unpaid");
      yield* Effect.forEach(all, Services.unbill, { discard: true });
      const own = or(eq(services.id, id), eq(services.parentId, id));
      const ids = writer.select({ id: services.id }).from(services).where(own);
      yield* writer.update(tickets).set({ serviceId: null }).where(inArray(tickets.serviceId, ids));
      yield* writer.update(services).set({ orderId: null, gateway: null }).where(own);
      // Its add-ons follow.
      yield* Services.update(id, { customerId: to });
      const reference = yield* Services.reference(service);
      return (names) => ({ _tag: "ServiceHandedOver", ...reference, ...names });
    }),
  );
});

/** Gives a domain to another customer. Who holds it at the registrar is another matter, and stays. */
export const giveDomain = Effect.fn("Holdings.giveDomain")(function* (id: DomainId, to: CustomerId) {
  const { customerId: from } = yield* Domains.subjectOf(id);
  yield* between(
    from,
    to,
  )(
    Effect.gen(function* () {
      const domain = yield* Domains.domainOf(id);
      if (!isLiveDomain(domain.status)) return yield* refuse("domain_not_in_state");
      const unpaid = yield* Domains.unpaidLines(id);
      if (Array.some(unpaid, ({ kind }) => kind !== "domain_renew")) return yield* refuse("handover_unpaid");
      yield* Domains.unbill(domain, "any");
      yield* Domains.update(id, { customerId: to, orderId: null, gateway: null });
      return (names) => ({ _tag: "DomainHandedOver", ...Domains.reference(domain), ...names });
    }),
  );
});
