/** All that a customer has and had in one list, as staff see it, with what the customer pays for it. */
import { Array, Effect, Order, Predicate, Struct } from "effect";

import * as Amount from "#domain/Amount";
import {
  type CustomerProduct,
  type CustomerProductFilter,
  type CustomerProductKind,
  type CustomerProductSelection,
  type CustomerProductSummary,
  type ProductPlace,
  termOf,
} from "#domain/CustomerProducts";
import { Cycle, isRecurring, monthsOf } from "#domain/Cycle";
import type { CustomerId } from "#domain/Ids";
import type { Term } from "#domain/Reports";

import { Database } from "./database/Database.ts";
import * as Domains from "./Domains.ts";
import * as Held from "./Held.ts";
import { asked, Office } from "./Operation.ts";
import { ofPayer, payerFrom } from "./Reference.ts";
import * as ServiceList from "./ServiceList.ts";
import * as Taxes from "./Taxes.ts";

const kindOf = (held: Held.Held): CustomerProductKind => {
  if (held._tag === "Domain") return "domain";
  return held.parentId === null ? "service" : "addon";
};

const placeOf = (held: Held.Held): ProductPlace | null =>
  held._tag === "Domain" ? held.registrar : (held.server?.id ?? null);

const termIn = (held: Held.Held): Term => (held._tag === "Domain" ? termOf(held.years) : held.cycle);

/** For how many months one pays at once. Nothing for what is paid once or never. */
const monthsIn = (term: Term): number | null => {
  if (typeof term === "number") return term * 12;
  return isRecurring(term) ? monthsOf(term) : null;
};

const all = Effect.fnUntraced(function* (customerId: CustomerId, search?: string) {
  return Array.sort(
    [...(yield* Held.services(customerId, search)), ...(yield* Held.domains(customerId, search))],
    Held.inOrder,
  );
});

const isMeant =
  ({ at, cycle, kind }: CustomerProductSelection) =>
  (held: Held.Held): boolean =>
    (kind === undefined || kindOf(held) === kind) &&
    (at === undefined || placeOf(held) === at) &&
    (cycle === undefined || termIn(held) === cycle);

/** Whoever pays for the products. Nobody else has any. */
const payerOf = Effect.fnUntraced(function* (id: CustomerId) {
  const { read } = yield* Database;
  const { money, due } = payerFrom(
    yield* asked(read.query.customers.findFirst({ where: { id }, ...ofPayer })),
    yield* Taxes.now,
  );
  return { money, due };
});

/** Reads what the list tells of each. */
const told = Effect.fnUntraced(function* (part: ReadonlyArray<Held.Held>) {
  const services = yield* ServiceList.those(Array.flatMap(part, (held) => (held._tag === "Service" ? [held.id] : [])));
  const domains = yield* Domains.staffThose(Array.flatMap(part, (held) => (held._tag === "Domain" ? [held.id] : [])));
  return Array.flatMap(part, (held): ReadonlyArray<CustomerProduct> => {
    const days = Struct.pick(held, ["startedOn", "endedOn"]);
    return held._tag === "Service"
      ? Array.map(
          Array.filter(services, ({ id }) => id === held.id),
          (service) => ({
            _tag: "Service",
            ...Struct.omit(service, ["customer"]),
            ...days,
            autoRenew: held.due?.isAutomatic ?? null,
          }),
        )
      : Array.map(
          Array.filter(domains, ({ id }) => id === held.id),
          (domain) => ({ _tag: "Domain", ...Struct.omit(domain, ["customer"]), ...days }),
        );
  });
});

/** The products that match: what goes on before what has ended, and the newest first. */
export const list = Effect.fn("CustomerProducts.list")(function* (
  customerId: CustomerId,
  { before, part, search, ...selection }: CustomerProductFilter,
) {
  yield* payerOf(customerId);
  const isIn = ({ isOver }: Held.Held) => part === undefined || isOver === (part === "ended");
  const found = Array.filter(yield* all(customerId, search), (held) => isIn(held) && isMeant(selection)(held));
  const { entries, isLast } = Held.partAfter(found, before);
  return { entries: yield* told(entries), isLast };
});

/** What a customer pays for all that goes on, how many products match, and what the list can be narrowed down to. */
export const summary = Effect.fn("CustomerProducts.summary")(function* (
  customerId: CustomerId,
  selection: CustomerProductSelection,
) {
  const { settings } = yield* Office;
  const { due, money } = yield* payerOf(customerId);
  const held = yield* all(customerId);
  const { search } = selection;
  const matching = Array.filter(search === undefined ? held : yield* all(customerId, search), isMeant(selection));
  const ended = Array.countBy(matching, Struct.get("isOver"));

  const paid = Array.flatMap(held, (each) => {
    const term = termIn(each);
    const months = monthsIn(term);
    const taxable = each._tag === "Domain" ? settings.taxDomains : each.taxable;
    return each.due?.isAutomatic === true && months !== null && each.recurringAmount > 0
      ? [{ term, months, amount: due(each.recurringAmount, { taxable }).amount }]
      : [];
  });
  const terms = Array.dedupe(Array.map(Array.sortWith(paid, Struct.get("months"), Order.Number), Struct.get("term")));
  const cycles = new Set(Array.map(held, termIn));

  return {
    counts: { all: matching.length, used: matching.length - ended, ended },
    servers: Array.sortWith(
      Array.dedupeWith(
        Array.flatMap(held, (each) => (each._tag === "Service" && each.server !== null ? [each.server] : [])),
        (one, other) => one.id === other.id,
      ),
      Struct.get("name"),
      Order.String,
    ),
    registrars: Array.sort(
      Array.dedupe(
        Array.filter(
          Array.map(held, (each) => (each._tag === "Domain" ? each.registrar : null)),
          Predicate.isNotNull,
        ),
      ),
      Order.String,
    ),
    cycles: Array.filter(Cycle.literals, (cycle) => cycles.has(cycle)),
    recurring: Array.map(terms, (term) => ({
      term,
      amount: money(Amount.sumAll(Array.flatMap(paid, (each) => (each.term === term ? [each.amount] : [])))),
    })),
    yearly: money(Amount.sumAll(Array.map(paid, ({ amount, months }) => Amount.scale(amount, 12, months)))),
  } satisfies CustomerProductSummary;
});
