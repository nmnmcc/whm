/** Accepting orders, by staff or because they are paid, and setting up what waited for that. */
import { eq } from "drizzle-orm";
import { Array, Effect, Option, Struct } from "effect";

import type { OrderId } from "#domain/Ids";
import type { Acceptance, Awaited } from "#domain/Orders";
import { isOpenService, type Setup } from "#domain/Vocabulary";

import { Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import * as Domains from "./Domains.ts";
import { provision, registrar } from "./Jobs.ts";
import { refuse } from "./Ledger.ts";
import * as Newcomers from "./Newcomers.ts";
import { asked, auditAccount, known, Office } from "./Operation.ts";
import { find, type Found, isDomainDue, isDue, reference } from "./Orders.ts";
import * as Projects from "./Projects.ts";
import { Vault } from "./security/Vault.ts";
import * as Services from "./Services.ts";

const asUsual: Acceptance = { services: [], domains: [] };

/** What a product would have to say for a service to be set up at that time. */
const setups = { acceptance: "accept", payment: "payment", staff: "never" } as const satisfies Record<Awaited, Setup>;

/** Writes down what staff have chosen for a service that is not set up yet. */
const prepareService = Effect.fnUntraced(function* (
  order: Found,
  { id, password, waitsFor, ...chosen }: Acceptance["services"][number],
) {
  const vault = yield* Vault;
  const service = yield* asked(
    Effect.succeed(Option.getOrUndefined(Array.findFirst(order.services, (each) => each.id === id))),
  );
  if (service.status !== "pending") return yield* refuse("service_not_in_state");
  return yield* Services.update(id, {
    ...chosen,
    setup: setups[waitsFor],
    ...(password === undefined ? {} : { password: yield* vault.seal("service", password) }),
  });
});

const prepareDomain = Effect.fnUntraced(function* (
  order: Found,
  { id, registrar: chosen }: Acceptance["domains"][number],
) {
  const domain = yield* asked(
    Effect.succeed(Option.getOrUndefined(Array.findFirst(order.domains, (each) => each.id === id))),
  );
  if (domain.status !== "pending") return yield* refuse("domain_not_in_state");
  return yield* Domains.update(id, { registrar: chosen });
});

const activate = Effect.fnUntraced(function* (order: Found, domains: Acceptance["domains"] = []) {
  const writer = yield* Writer;
  const { now: acceptedAt } = yield* Office;
  yield* writer
    .update(tables.orders)
    .set({ status: "active", acceptedAt, labelId: null })
    .where(eq(tables.orders.id, order.id));
  yield* Effect.forEach(order.services, (service) =>
    isDue(order, service) ? provision(service.id, service.isWelcomed ? "create" : "createSilently") : Effect.void,
  );
  yield* Effect.forEach(order.domains, (domain) => {
    const isOrdered = Option.match(
      Array.findFirst(domains, ({ id }) => id === domain.id),
      { onNone: () => isDomainDue(order, domain), onSome: Struct.get("isOrdered") },
    );
    return isOrdered ? registrar(domain.id, domain.kind) : Effect.void;
  });
  yield* auditAccount({ _tag: "OrderAccepted", ...reference(order) });
  yield* Effect.forEach(
    Array.filter(order.services, ({ status }) => isOpenService(status)),
    ({ id }) => Projects.comeWith(id),
    { discard: true },
  );
});

/** Accepts an order that waits for staff. */
export const accept = Effect.fn("Acceptance.accept")(function* (id: OrderId, choices: Acceptance = asUsual) {
  const order = yield* asked(find(id));
  if (order.status !== "pending") return yield* refuse("order_not_pending");
  yield* Effect.forEach(choices.services, (chosen) => prepareService(order, chosen), { discard: true });
  yield* Effect.forEach(choices.domains, (chosen) => prepareDomain(order, chosen), { discard: true });
  return yield* activate(yield* known(find(id)), choices.domains);
});

/** Accepts an order that staff have placed themselves, unless that has happened already because it is paid. */
export const acceptOwn = Effect.fn("Acceptance.acceptOwn")(function* (id: OrderId) {
  const order = yield* known(find(id));
  if (order.status === "pending") yield* activate(order);
});

/** An order that only renews what there is leaves nothing to look at. */
const addsNothing = ({ domains, services }: Found): boolean =>
  Array.isReadonlyArrayEmpty(services) && Array.isReadonlyArrayEmpty(domains);

/** Whether a domain of the order is with a registry that wants staff to look at each order first. */
const waitsForStaff = ({ domains }: Found): boolean =>
  Array.some(domains, ({ status, tld }) => status === "pending" && tld.acceptanceRequired);

/** Accepts an order because it is paid, if the operator wants that and nothing of it has to wait for staff. */
export const paid = Effect.fn("Acceptance.paid")(function* (id: OrderId) {
  const { settings } = yield* Office;
  const order = yield* known(find(id));
  if (order.status !== "pending") return;
  const isLeftToStaff = waitsForStaff(order) || (yield* Newcomers.awaitsStaff(id));
  if (addsNothing(order) || (settings.acceptPaidOrders && !isLeftToStaff)) yield* activate(order);
});
