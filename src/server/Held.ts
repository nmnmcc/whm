/** All that a customer has and had, with no more of each than decides about its place in a list. */
import { and, sql } from "drizzle-orm";
import { Array, Effect, Order, String, Struct } from "effect";

import type { CustomerId, DomainId, ServiceId } from "#domain/Ids";
import { pageOf } from "#domain/Page";
import { isLiveDomain, isOpenDomain, isOpenService } from "#domain/Vocabulary";

import { Database } from "./database/Database.ts";
import { given, inAnyLanguage, matching, searchable } from "./database/Search.ts";
import * as Reach from "./Reach.ts";
import { itemTaxable, ofProduct } from "./Reference.ts";
import * as Services from "./Services.ts";

/** The services of a customer with their add-ons, found by what they are called as well. */
export const services = Effect.fn("Held.services")(function* (customerId: CustomerId, search = "") {
  const { read } = yield* Database;
  const isReached = yield* Reach.ofServices;
  const found = yield* read.query.services.findMany({
    where: {
      customerId,
      RAW: (service) => given(isReached(service)),
      ...(String.isEmpty(search)
        ? {}
        : {
            OR: [
              { RAW: (service) => given(matching(search, searchable.service(service))) },
              { RAW: ({ custom }) => given(matching(search, inAnyLanguage(sql`${custom} -> 'name'`))) },
              { product: { RAW: ({ name }) => given(matching(search, inAnyLanguage(name))) } },
            ],
          }),
    },
    columns: {
      id: true,
      parentId: true,
      domain: true,
      custom: true,
      status: true,
      cycle: true,
      recurringAmount: true,
      registeredOn: true,
      nextDue: true,
      completesOn: true,
      endsOn: true,
      terminatedOn: true,
    },
    with: {
      product: { columns: { ...ofProduct.columns, kind: true, taxable: true } },
      server: { columns: { id: true, name: true } },
      cancelRequests: { where: { done: false }, columns: { id: true } },
    },
  });
  return Array.map(found, ({ cancelRequests, registeredOn, terminatedOn, ...service }) => {
    const day = Services.nextPayment(service);
    return {
      _tag: "Service" as const,
      ...Struct.pick(service, ["id", "parentId", "domain", "status", "cycle", "recurringAmount", "product", "server"]),
      taxable: itemTaxable(service).taxable,
      /** Whether it has ended, or was given up before it began. */
      isOver: !isOpenService(service.status),
      /** The first day that is not paid for, unless it is never due again. */
      due: day === null ? null : { day, isAutomatic: Array.isReadonlyArrayEmpty(cancelRequests) },
      startedOn: registeredOn,
      endedOn: terminatedOn,
    };
  });
});
export type HeldService = Effect.Success<ReturnType<typeof services>>[number];

/** The same of domains. */
export const domains = Effect.fn("Held.domains")(function* (customerId: CustomerId, search = "") {
  const { read } = yield* Database;
  const isReached = yield* Reach.ofDomains;
  const found = yield* read.query.domains.findMany({
    where: {
      customerId,
      RAW: (domain) => given(and(isReached(domain), matching(search, searchable.domain(domain)))),
    },
    columns: {
      id: true,
      extension: true,
      status: true,
      years: true,
      recurringAmount: true,
      registrar: true,
      registeredOn: true,
      nextDue: true,
      autoRenew: true,
      endedOn: true,
    },
  });
  return Array.map(found, ({ autoRenew, nextDue, registeredOn, status, ...domain }) => ({
    _tag: "Domain" as const,
    ...domain,
    status,
    isOver: !isOpenDomain(status),
    // Nobody gets a domain back from redemption without saying so, as that costs much more.
    due: isLiveDomain(status) ? { day: nextDue, isAutomatic: autoRenew && status !== "redemption" } : null,
    startedOn: registeredOn,
  }));
});
export type HeldDomain = Effect.Success<ReturnType<typeof domains>>[number];

export type Held = HeldDomain | HeldService;

/** What goes on stands before what is over, and the newest is the first of both. */
export const inOrder = Order.combine(
  Order.mapInput(Order.Boolean, ({ isOver }: Held) => isOver),
  Order.flip(Order.mapInput(Order.String, ({ id }: Held) => id)),
);

/** The part of a list that comes after one of its entries, or the first one. */
export const partAfter = (list: ReadonlyArray<Held>, before: DomainId | ServiceId | undefined) =>
  pageOf(
    before === undefined
      ? list
      : Array.drop(
          Array.dropWhile(list, ({ id }) => id !== before),
          1,
        ),
  );
