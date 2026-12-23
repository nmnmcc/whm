/** All that an account has and had in one list: its services with their add-ons, and its domains. */
import { sql, type SQLWrapper } from "drizzle-orm";
import { Array, Effect, Order, Stream, String, Struct } from "effect";

import { type CustomerSession, mayAccess } from "#domain/Access";
import * as CalendarDate from "#domain/CalendarDate";
import type { DomainId, ServiceId } from "#domain/Ids";
import {
  type OwnPlan,
  type OwnProduct,
  OwnProductColumn,
  type OwnProductFilter,
  type OwnProductPart,
  type OwnProductSelection,
  type OwnProductStatus,
  type OwnProductSummary,
  soonDays,
} from "#domain/OwnProducts";
import { pageOf, size } from "#domain/Page";
import type { Cell } from "#domain/Reports";
import type { Extension } from "#domain/Text";
import { DomainStatus, isLiveDomain, isOpenDomain, isOpenService, ServiceStatus } from "#domain/Vocabulary";

import { encode } from "./Csv.ts";
import { Database } from "./database/Database.ts";
import { folded, given, matching, searchable } from "./database/Search.ts";
import * as Domains from "./Domains.ts";
import * as Modules from "./Modules.ts";
import { Account, Office } from "./Operation.ts";
import * as OwnServices from "./OwnServices.ts";
import { ofProduct } from "./Reference.ts";
import * as Services from "./Services.ts";
import { wordingFor } from "./Wording.ts";

/** What decides about the place of something in the list, and whether it is in it at all. */
interface Held {
  readonly what:
    | { readonly _tag: "Service"; readonly id: ServiceId }
    | { readonly _tag: "Domain"; readonly id: DomainId; readonly extension: Extension };
  readonly part: OwnProductPart;
  readonly product: OwnProductSummary["products"][number] | null;
  readonly status: OwnProductStatus;
  /** The first day that is not paid for, unless it is never due again. */
  readonly due: { readonly day: CalendarDate.CalendarDate; readonly isAutomatic: boolean } | null;
  readonly endedOn: CalendarDate.CalendarDate | null;
}

/** The names that something has in every language. */
const names = (translated: SQLWrapper) => folded(sql`jsonb_path_query_array(${translated}, '$.*')::text`);

const services = Effect.fnUntraced(function* (search: string) {
  const { read } = yield* Database;
  const { customer } = yield* Account;
  const found = yield* read.query.services.findMany({
    where: {
      customerId: customer.id,
      // An add-on is shown with the service that it is for.
      parentId: { isNull: true },
      ...(String.isEmpty(search)
        ? {}
        : {
            OR: [
              { RAW: (service) => given(matching(search, searchable.service(service))) },
              { RAW: ({ custom }) => given(matching(search, names(sql`${custom} -> 'name'`))) },
              { product: { RAW: ({ name }) => given(matching(search, names(name))) } },
            ],
          }),
    },
    columns: {
      id: true,
      domain: true,
      status: true,
      nextDue: true,
      completesOn: true,
      endsOn: true,
      terminatedOn: true,
    },
    with: {
      product: { columns: { ...ofProduct.columns, kind: true } },
      cancelRequests: { where: { done: false }, columns: { id: true } },
    },
  });
  return Array.map(found, ({ cancelRequests, id, product, terminatedOn, ...service }): Held => {
    const day = Services.nextPayment(service);
    return {
      what: { _tag: "Service", id },
      part: !isOpenService(service.status)
        ? "ended"
        : OwnServices.isWebsite({ domain: service.domain, product })
          ? "website"
          : "service",
      product: product === null ? null : Struct.pick(product, ["id", "name"]),
      status: service.status,
      due: day === null ? null : { day, isAutomatic: Array.isReadonlyArrayEmpty(cancelRequests) },
      endedOn: terminatedOn,
    };
  });
});

const domains = Effect.fnUntraced(function* (search: string) {
  const { read } = yield* Database;
  const { customer } = yield* Account;
  const found = yield* read.query.domains.findMany({
    where: { customerId: customer.id, RAW: (domain) => given(matching(search, searchable.domain(domain))) },
    columns: { id: true, extension: true, status: true, nextDue: true, autoRenew: true, endedOn: true },
  });
  return Array.map(found, ({ autoRenew, endedOn, extension, id, nextDue, status }): Held => ({
    what: { _tag: "Domain", id, extension },
    part: isOpenDomain(status) ? "domain" : "ended",
    product: null,
    status,
    // Nobody gets a domain back from redemption without saying so, as that costs much more.
    due: isLiveDomain(status) ? { day: nextDue, isAutomatic: autoRenew && status !== "redemption" } : null,
    endedOn,
  }));
});

/** What goes on stands before what has ended, and the newest is the first of both. */
const inOrder = Order.combine(
  Order.mapInput(Order.Boolean, ({ part }: Held) => part === "ended"),
  Order.flip(Order.mapInput(Order.String, ({ what }: Held) => what.id)),
);

/** All that the account has and had, as far as whoever asks may see it. */
const all = Effect.fnUntraced(function* (session: CustomerSession, search = "") {
  return Array.sort(
    [
      ...(mayAccess(session, "services") ? yield* services(search) : []),
      ...(mayAccess(session, "domains") ? yield* domains(search) : []),
    ],
    inOrder,
  );
});

const planOf = ({ product, what }: Held): OwnPlan | null =>
  what._tag === "Domain" ? what.extension : (product?.id ?? null);

const select = Effect.fnUntraced(function* (
  session: CustomerSession,
  { part, plan, renewal, search, status }: OwnProductSelection,
) {
  const { today } = yield* Office;
  const soon = CalendarDate.addDays(today, soonDays);
  const isRenewed = ({ due }: Held) =>
    renewal === undefined ||
    (due !== null && (renewal === "soon" ? due.day <= soon : due.isAutomatic === (renewal === "automatic")));
  return Array.filter(
    yield* all(session, search),
    (held) =>
      (part === undefined || held.part === part) &&
      (plan === undefined || planOf(held) === plan) &&
      (status === undefined || held.status === status) &&
      isRenewed(held),
  );
});

/** Reads what the list tells of each. */
const told = Effect.fnUntraced(function* (part: ReadonlyArray<Held>) {
  const ids = Array.map(part, Struct.get("what"));
  const ofServices = yield* OwnServices.those(Array.flatMap(ids, (what) => (what._tag === "Service" ? [what.id] : [])));
  const ofDomains = yield* Domains.those(Array.flatMap(ids, (what) => (what._tag === "Domain" ? [what.id] : [])));
  return Array.flatMap(part, ({ endedOn, what }): ReadonlyArray<OwnProduct> =>
    what._tag === "Service"
      ? Array.map(
          Array.filter(ofServices, ({ id }) => id === what.id),
          (service) => ({ _tag: "Service", ...service, endedOn }),
        )
      : Array.map(
          Array.filter(ofDomains, ({ id }) => id === what.id),
          (domain) => ({ _tag: "Domain", ...domain, extension: what.extension, endedOn }),
        ),
  );
});

export const list = Effect.fn("OwnProducts.list")(function* (
  session: CustomerSession,
  { before, ...selection }: OwnProductFilter,
) {
  const found = yield* select(session, selection);
  const rest =
    before === undefined
      ? found
      : Array.drop(
          Array.dropWhile(found, ({ what }) => what.id !== before),
          1,
        );
  const { entries, isLast } = pageOf(rest);
  return { entries: yield* told(entries), isLast };
});

/** Nobody is asked to look for what they were suspected of. */
const statuses = Array.filter(
  Array.dedupe([...ServiceStatus.literals, ...DomainStatus.literals]),
  (status) => status !== "fraud",
);

export const summary = Effect.fn("OwnProducts.summary")(function* (session: CustomerSession) {
  const found = yield* all(session);
  const count = (part: OwnProductPart) => Array.countBy(found, (held) => held.part === part);
  return {
    all: found.length,
    parts: {
      website: count("website"),
      domain: count("domain"),
      service: count("service"),
      ended: count("ended"),
    },
    products: Array.dedupeWith(
      Array.flatMap(found, ({ product }) => (product === null ? [] : [product])),
      (one, other) => one.id === other.id,
    ),
    extensions: Array.dedupe(Array.flatMap(found, ({ what }) => (what._tag === "Domain" ? [what.extension] : []))),
    statuses: Array.filter(statuses, (each) => Array.some(found, ({ status }) => status === each)),
  } satisfies OwnProductSummary;
});

const nothing: Cell = { _tag: "Nothing" };
const dayOf = (value: CalendarDate.CalendarDate | null): Cell => (value === null ? nothing : { _tag: "Day", value });

/** What is paid in several cycles has a row for each, so that a sum of the amounts is right. */
const rowsOf = (entry: OwnProduct): ReadonlyArray<Readonly<Record<OwnProductColumn, Cell>>> => {
  if (entry._tag === "Domain") {
    const { autoRenew, endedOn, name, nextDue, recurring, status, years } = entry;
    const isLive = isLiveDomain(status);
    return [
      {
        source: { _tag: "Source", value: "domain" },
        product: nothing,
        domain: { _tag: "Domain", value: name },
        disk: nothing,
        nextDue: dayOf(isLive ? nextDue : null),
        autoRenew: isLive ? { _tag: "Answer", value: autoRenew } : nothing,
        status: { _tag: "DomainStatus", value: status },
        endedOn: dayOf(endedOn),
        cycle: { _tag: "Term", value: years },
        amount: { _tag: "Money", value: recurring },
      },
    ];
  }
  const { cancellation, cycle, domain, endedOn, nextDue, paidOnce, prices, product, space, status } = entry;
  const paid = Array.isReadonlyArrayNonEmpty(prices) ? prices : [{ cycle, price: paidOnce }];
  return Array.map(paid, ({ cycle: each, price }, index) => ({
    source: { _tag: "Source", value: "product" },
    product: { _tag: "Text", value: product },
    domain: domain === null ? nothing : { _tag: "Domain", value: domain },
    disk: space === null || index > 0 ? nothing : { _tag: "Count", value: space.usedMegabytes },
    nextDue: dayOf(nextDue),
    autoRenew: nextDue === null ? nothing : { _tag: "Answer", value: cancellation === null },
    status: { _tag: "ServiceStatus", value: status },
    endedOn: dayOf(endedOn),
    cycle: { _tag: "Term", value: each },
    amount: price === null ? nothing : { _tag: "Money", value: price },
  }));
};

/** The list as a file for a spreadsheet, all of it at once. */
export const file = Effect.fn("OwnProducts.file")(function* (session: CustomerSession, selection: OwnProductSelection) {
  const { settings, today } = yield* Office;
  const wording = wordingFor(session, settings);
  const titles = OwnProductColumn.literals;
  const entries = yield* Effect.forEach(Array.chunksOf(yield* select(session, selection), size), told);
  const rows = Array.flatMap(Array.flatten(entries), (entry) =>
    Array.map(rowsOf(entry), (cells) => Array.map(titles, (title) => cells[title])),
  );
  return {
    name: `products-${today}.csv`,
    type: "text/csv; charset=utf-8",
    content: encode(
      Array.map(titles, (title) => wording.messages.report.column[title]),
      Stream.fromIterable(rows),
      wording,
      yield* Modules.named,
    ),
  };
});
