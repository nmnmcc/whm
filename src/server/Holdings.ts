/**
 * Services and domains that another customer takes over. Their time goes
 * along: what was paid for stays paid. Invoices stay with whom they were
 * written for, but renewals that are unpaid are taken off them, and the new
 * customer is billed for that time.
 */
import { and, eq, inArray, or } from "drizzle-orm";
import { Array, Effect, Predicate, Struct } from "effect";

import type { Activity } from "#domain/Activity";
import { NotFound } from "#domain/Errors";
import type { Belongings, Handover } from "#domain/Holdings";
import type { CustomerId, DomainId, ServiceId } from "#domain/Ids";
import type { HostName } from "#domain/Text";
import { isLiveDomain, isLiveService, LiveDomainStatus, LiveServiceStatus } from "#domain/Vocabulary";

import { foreseen } from "./Consequences.ts";
import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import * as Domains from "./Domains.ts";
import * as Filing from "./Filing.ts";
import * as Invoices from "./Invoices.ts";
import { mailCustomer, provision } from "./Jobs.ts";
import { refuse } from "./Ledger.ts";
import {
  Account,
  accountWording,
  asked,
  audit,
  inquiry,
  known,
  lockAccounts,
  ofAccount,
  withAccount,
} from "./Operation.ts";
import * as Provisioning from "./Provisioning.ts";
import { itemName, ofCustomer, ofService, serviceName } from "./Reference.ts";
import * as Renewals from "./Renewals.ts";
import * as Services from "./Services.ts";
import { colleague, seenBy } from "./Support.ts";

const { domainOffers, passes, projects, services, tickets } = tables;

/** Who gave something, and to whom, as the log has it. */
interface Names {
  readonly from: string;
  readonly to: string;
}

/** Who takes something over from the customer of the account. Amounts are agreed in one currency, so both must have it. */
const recipient = Effect.fnUntraced(function* (id: CustomerId) {
  const writer = yield* Writer;
  const { customer } = yield* Account;
  const next = yield* asked(writer.query.customers.findFirst({ where: { id } }));
  if (next.id === customer.id) return yield* refuse("handover_to_owner");
  if (next.status === "closed") return yield* refuse("account_closed");
  return next.currency === customer.currency ? next : yield* refuse("handover_other_currency");
});

/** A service of the account with its add-ons, if they can go, and what is unpaid for their time. */
const leavingService = Effect.fnUntraced(function* (id: ServiceId) {
  const service = yield* Services.serviceOf(id);
  if (Predicate.isNotNull(service.parentId)) return yield* refuse("handover_addon");
  if (!isLiveService(service.status)) return yield* refuse("service_not_active");
  const all = [service, ...(yield* Services.addonsOf(id))];
  // Whoever gets the user of a customer gets into all that this customer has there.
  const shared = yield* Effect.forEach(all, Provisioning.hasOneUser);
  if (Array.some(shared, (isShared) => isShared)) return yield* refuse("handover_one_user");
  const unpaid = yield* Effect.forEach(all, (one) =>
    Effect.map(Services.unpaidLines(one.id), (lines) => ({ one, lines })),
  );
  const isOwed = Array.some(unpaid, ({ lines, one }) =>
    Array.some(lines, (line) => Services.isFirstPayment(line, one) || line.kind === "usage" || Services.isMade(line)),
  );
  return isOwed ? yield* refuse("first_invoice_unpaid") : { service, unpaid };
});

/** Gives a service with its add-ons to another customer, who is billed for it from where the old one is not any more. */
const giveService = Effect.fnUntraced(function* (
  { service, unpaid }: Effect.Success<ReturnType<typeof leavingService>>,
  to: CustomerId,
) {
  const writer = yield* Writer;
  const { id } = service;
  yield* Effect.forEach(
    unpaid,
    ({ lines, one }) =>
      Services.rebill(
        one,
        Array.filter(lines, ({ kind }) => kind === "service"),
      ),
    { discard: true },
  );
  const own = or(eq(services.id, id), eq(services.parentId, id));
  const ids = writer.select({ id: services.id }).from(services).where(own);
  yield* writer
    .update(tickets)
    .set({ serviceId: null })
    .where(and(inArray(tickets.serviceId, ids), eq(tickets.customerId, service.customerId)));
  yield* writer.update(projects).set({ serviceId: null }).where(inArray(projects.serviceId, ids));
  // Whom its customer has let into the panel is none of the next one's business.
  yield* writer.delete(passes).where(inArray(passes.serviceId, ids));
  yield* writer.update(services).set({ orderId: null, gateway: null }).where(own);
  // Its add-ons follow.
  yield* Services.update(id, { customerId: to });
  const reference = yield* Services.reference(service);
  return (names: Names): Activity => ({ _tag: "ServiceHandedOver", ...reference, ...names });
});

/** A domain of the account, if it can go, and its unpaid renewals. */
export const leavingDomain = Effect.fnUntraced(function* (id: DomainId) {
  const domain = yield* Domains.domainOf(id);
  if (!isLiveDomain(domain.status)) return yield* refuse("domain_not_in_state");
  const unpaid = yield* Domains.unpaidLines(id);
  if (Array.some(unpaid, ({ kind }) => kind !== "domain_renew")) return yield* refuse("first_invoice_unpaid");
  return { domain, lines: yield* Domains.unpaidRenewals(domain, "any") };
});

/** Gives a domain to another customer. Who holds it at the registrar is another matter, and stays. */
const giveDomain = Effect.fnUntraced(function* (
  { domain, lines }: Effect.Success<ReturnType<typeof leavingDomain>>,
  to: CustomerId,
) {
  const writer = yield* Writer;
  const { id } = domain;
  // Whom it was offered to before has nothing to accept any more.
  yield* writer.delete(domainOffers).where(eq(domainOffers.domainId, id));
  yield* Domains.rebill(
    domain,
    Array.filter(lines, ({ domainId }) => domainId === id),
  );
  yield* Domains.update(id, { customerId: to, orderId: null, gateway: null });
  return (names: Names): Activity => ({ _tag: "DomainHandedOver", ...Domains.reference(domain), ...names });
});

/** Whose the first of them is. All others have to be of the same customer. */
const giverOf = Effect.fnUntraced(function* ({ domains, services: chosen }: Pick<Handover, "domains" | "services">) {
  if (Array.isReadonlyArrayNonEmpty(chosen)) return (yield* Services.subjectOf(chosen[0])).customerId;
  if (Array.isReadonlyArrayNonEmpty(domains)) return (yield* Domains.subjectOf(domains[0])).customerId;
  return yield* new NotFound();
});

/** Whether the panel of a service can give it another password. */
const hasPassword = (service: Services.Service) =>
  Effect.map(Provisioning.abilitiesOf(service), ({ password }) => Predicate.isNotNull(password));

/** The services that go to a customer, each with its add-ons. */
const withAddons = Effect.fnUntraced(function* (ids: ReadonlyArray<ServiceId>) {
  const { read } = yield* Database;
  return yield* read.query.services.findMany({
    where: { OR: [{ id: { in: [...ids] } }, { parentId: { in: [...ids] } }] },
    orderBy: { id: "asc" },
  });
});

/** Gives services, domains and tickets of one customer to another one: all of them, or nothing. */
export const give = Effect.fn("Holdings.give")(function* ({
  customerId: to,
  domains,
  isMailed,
  isRekeyed,
  services: chosen,
  tickets: asking,
}: Handover) {
  const from = yield* giverOf({ domains, services: chosen });
  yield* lockAccounts([from, to]);
  const all = yield* withAddons(chosen);
  const named = yield* withAccount(from)(
    Effect.gen(function* () {
      const { read } = yield* Database;
      const { customer } = yield* Account;
      const next = yield* recipient(to);
      yield* Effect.forEach(
        asking,
        Effect.fnUntraced(function* (id) {
          yield* asked(read.query.tickets.findFirst({ where: { id, customerId: from }, columns: { id: true } }));
          yield* Filing.move(id, { customerId: to, contactId: null }, Array.map(all, Struct.get("id")));
        }),
        { discard: true },
      );
      // Whoever gives them away is told of them as they are now, also when that changes.
      const theirs = Array.map(
        yield* read.query.services.findMany({
          ...ofService,
          where: { id: { in: [...chosen] } },
          orderBy: { id: "asc" },
        }),
        (service) => ({ product: itemName(service), domain: service.domain }),
      );
      const leaving = {
        services: yield* Effect.forEach(chosen, leavingService),
        domains: yield* Effect.forEach(domains, leavingDomain),
      };
      // All at once, so that no invoice gets more than one credit note.
      const { messages } = yield* accountWording;
      yield* Invoices.unbill(
        [
          ...Array.flatMap(leaving.services, ({ unpaid }) => Array.flatMap(unpaid, Struct.get("lines"))),
          ...Array.flatMap(leaving.domains, Struct.get("lines")),
        ],
        messages.invoice.handedOver,
      );
      const given = [
        ...(yield* Effect.forEach(leaving.services, (service) => giveService(service, to))),
        ...(yield* Effect.forEach(leaving.domains, (domain) => giveDomain(domain, to))),
      ];
      const names = { from: customer.name, to: next.name };
      yield* Effect.forEach(given, (noted) => Effect.forEach([from, to], (id) => audit(noted(names), id)), {
        discard: true,
      });
      return theirs;
    }),
  );
  const holdings = { services: chosen, domains };
  if (isMailed) {
    yield* mailCustomer(from, { _tag: "HoldingsGiven", ...holdings, named });
    yield* mailCustomer(to, { _tag: "HoldingsTaken", ...holdings });
  }
  yield* withAccount(to)(Renewals.invoiceTaken(holdings, isMailed));
  if (!isRekeyed) return;
  const rekeyed = yield* Effect.filter(all, hasPassword);
  yield* Effect.forEach(rekeyed, ({ id }) => provision(id, "rekey"), { discard: true });
});

/** What a handover would bring with it. */
export const foresee = Effect.fn("Holdings.foresee")(function* (handover: Handover) {
  const from = yield* inquiry(giverOf(handover));
  return yield* foreseen([from, handover.customerId], give(handover));
});

/** What a customer has under a name, or what one begins with if that has none. */
const under = Effect.fnUntraced(function* (
  customerId: CustomerId,
  begin: Pick<Handover, "domains" | "services">,
  name: HostName | null,
  withTickets: boolean,
) {
  const { read } = yield* Database;
  const { money: currency, ...customer } = yield* known(
    read.query.customers.findFirst({ ...ofCustomer, where: { id: customerId } }),
  );
  const found = yield* read.query.services.findMany({
    where: {
      customerId,
      parentId: { isNull: true },
      status: { in: [...LiveServiceStatus.literals] },
      OR: [{ id: { in: [...begin.services] } }, ...(name === null ? [] : [{ domain: name }])],
    },
    with: { ...ofService.with, addons: { ...ofService, where: { status: { in: [...LiveServiceStatus.literals] } } } },
    orderBy: { id: "asc" },
  });
  const about = Array.flatMap(found, ({ addons, id }) => [id, ...Array.map(addons, Struct.get("id"))]);
  return {
    customer,
    currency,
    services: yield* Effect.forEach(found, ({ addons, product, ...service }) =>
      Effect.map(hasPassword(service), (hasOne) => ({
        service: serviceName({ ...service, product }),
        addons: Array.map(addons, serviceName),
        nextDue: service.nextDue,
        hasPassword: hasOne,
      })),
    ),
    domains: yield* read.query.domains.findMany({
      where: {
        customerId,
        status: { in: [...LiveDomainStatus.literals] },
        OR: [{ id: { in: [...begin.domains] } }, ...(name === null ? [] : [{ name }])],
      },
      columns: { id: true, name: true, nextDue: true },
      orderBy: { id: "asc" },
    }),
    tickets: withTickets
      ? yield* read.query.tickets.findMany({
          where: { customerId, serviceId: { in: about }, ...seenBy(yield* colleague) },
          columns: { id: true, number: true, subject: true },
          orderBy: { id: "desc" },
          limit: 50,
        })
      : [],
  } satisfies Belongings;
});

/** What goes together with a service. Tickets are only for staff who may move them. */
export const withService = Effect.fn("Holdings.withService")(function* (id: ServiceId, withTickets: boolean) {
  const { customerId } = yield* Services.subjectOf(id);
  const { domain } = yield* ofAccount(customerId)(Services.serviceOf(id));
  return yield* under(customerId, { services: [id], domains: [] }, domain, withTickets);
});

/** What goes together with a domain. */
export const withDomain = Effect.fn("Holdings.withDomain")(function* (id: DomainId, withTickets: boolean) {
  const { customerId } = yield* Domains.subjectOf(id);
  const { name } = yield* ofAccount(customerId)(Domains.domainOf(id));
  return yield* under(customerId, { services: [], domains: [id] }, name, withTickets);
});
