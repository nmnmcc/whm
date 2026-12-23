/** The services of an account in the list that its customer sees: each with its add-ons and with how it does. */
import { Array, Effect, HashSet, Predicate, Struct } from "effect";

import * as Amount from "#domain/Amount";
import { isRecurring, Recurring } from "#domain/Cycle";
import type { ServiceId } from "#domain/Ids";
import { pageOf, size } from "#domain/Page";
import type { OwnServiceEntry, ServiceEntry, ServiceFilter } from "#domain/Services";
import { OpenServiceStatus } from "#domain/Vocabulary";

import { Database } from "./database/Database.ts";
import { after, given, matching, searchable } from "./database/Search.ts";
import { Account } from "./Operation.ts";
import * as Provisioning from "./Provisioning.ts";
import { ofPayer, ofProduct, payerFrom } from "./Reference.ts";
import * as Services from "./Services.ts";
import * as Taxes from "./Taxes.ts";

interface Wanted extends ServiceFilter {
  /** Only these, whichever part of the list they are in. */
  readonly ids?: ReadonlyArray<ServiceId>;
}

const find = Effect.fnUntraced(function* ({ before, ids, search, status }: Wanted) {
  const { read } = yield* Database;
  const { customer } = yield* Account;
  return yield* read.query.services.findMany({
    where: {
      id: ids === undefined ? after(before) : { in: [...ids] },
      customerId: customer.id,
      // An add-on is shown with the service that it is for.
      parentId: { isNull: true },
      status: given(status),
      RAW: (service) => given(matching(search, searchable.service(service))),
    },
    columns: { ...Services.ofEntry.columns, customerId: true, productId: true, serverId: true, firstAmount: true },
    with: {
      product: { columns: { ...ofProduct.columns, taxable: true, kind: true } },
      customer: ofPayer,
      addons: {
        ...Services.ofEntry,
        where: { status: { in: [...OpenServiceStatus.literals] } },
        orderBy: { id: "asc" },
      },
      cancelRequests: { where: { done: false }, columns: { kind: true } },
      usageDays: { where: { metric: "disk" }, orderBy: { day: "desc" }, limit: 1 },
      look: {
        columns: { domain: true },
        with: { look: { columns: { certificate: true, certificateState: true } } },
      },
    },
    orderBy: { id: "desc" },
    limit: size + 1,
  });
});
type Found = Effect.Success<ReturnType<typeof find>>[number];

/** What is paid again and again for some services, together where they are paid in the same cycle. */
const pricesOf = (services: ReadonlyArray<ServiceEntry>): OwnServiceEntry["prices"] =>
  Array.flatMap(Recurring.literals, (cycle) => {
    const [first, ...others] = Array.filter(services, (service) => service.cycle === cycle);
    if (first === undefined) return [];
    const { currency } = first.recurring;
    const amount = Amount.sumAll(Array.map([first, ...others], ({ recurring }) => recurring.amount));
    return [{ cycle, price: { amount, currency } }];
  });

/** Whether a service is a website for its customer: hosting that has a domain. */
export const isWebsite = ({
  domain,
  product,
}: {
  readonly domain: Found["domain"];
  readonly product: Pick<NonNullable<Found["product"]>, "kind"> | null;
}): boolean => Predicate.isNotNull(domain) && (product?.kind === "hosting" || product?.kind === "reseller");

/** The certificate of the website, if the domain that was looked at is still its own. */
const certificateOf = ({ domain, look }: Pick<Found, "domain" | "look">): OwnServiceEntry["certificate"] => {
  if (look === null || look.domain !== domain) return null;
  const { certificate, certificateState: state } = look.look;
  return { state, validUntil: certificate._tag === "Missing" ? null : certificate.validUntil };
};

const spaceOf = ({ usageDays: [last] }: Pick<Found, "usageDays">): OwnServiceEntry["space"] =>
  last === undefined ? null : { day: last.day, usedMegabytes: last.amount, limitMegabytes: last.quota };

const entriesOf = Effect.fnUntraced(function* (found: ReadonlyArray<Found>) {
  const taxation = yield* Taxes.now;
  const opened = yield* Provisioning.openTo(found);
  return Array.map(found, (service): OwnServiceEntry => {
    const { money, ...paying } = payerFrom(service.customer, taxation);
    const own = Services.entryOf(service, paying);
    const addons = Array.map(service.addons, (addon) => Services.entryOf(addon, paying));
    return {
      ...own,
      isWebsite: isWebsite(service),
      addons: Array.map(addons, Struct.get("product")),
      prices: pricesOf(Array.filter([own, ...addons], ({ cycle }) => isRecurring(cycle))),
      paidOnce: service.cycle === "onetime" ? money(service.firstAmount) : null,
      space: spaceOf(service),
      certificate: certificateOf(service),
      cancellation: service.cancelRequests[0]?.kind ?? null,
      signsIn: HashSet.has(opened, service.id),
    };
  });
});

/** The services of the account, the newest first. */
export const list = Effect.fn("OwnServices.list")(function* (filter: ServiceFilter) {
  const { entries, isLast } = pageOf(yield* find(filter));
  return { entries: yield* entriesOf(entries), isLast };
});

/** Some services of the account, not more than fit into a part of a list. */
export const those = Effect.fn("OwnServices.those")(function* (ids: ReadonlyArray<ServiceId>) {
  return Array.isReadonlyArrayEmpty(ids) ? [] : yield* entriesOf(yield* find({ ids }));
});
