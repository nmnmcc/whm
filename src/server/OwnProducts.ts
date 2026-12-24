/** All that an account has and had in one list: its services with their add-ons, and its domains. */
import { Array, Effect, Struct } from "effect";

import { type CustomerSession, mayAccess } from "#domain/Access";
import * as CalendarDate from "#domain/CalendarDate";
import {
  type OwnPlan,
  type OwnProduct,
  OwnProductColumn,
  type OwnProductFilter,
  type OwnProductPart,
  type OwnProductSelection,
  type OwnProductSummary,
  soonDays,
} from "#domain/OwnProducts";
import { size } from "#domain/Page";
import type { Cell } from "#domain/Reports";
import { DomainStatus, isLiveDomain, ServiceStatus } from "#domain/Vocabulary";

import * as Domains from "./Domains.ts";
import * as Held from "./Held.ts";
import { Account, Office } from "./Operation.ts";
import * as OwnFiles from "./OwnFiles.ts";
import * as OwnServices from "./OwnServices.ts";

/** In which part of the list something is. */
const partOf = (held: Held.Held): OwnProductPart => {
  if (held.isOver) return "ended";
  if (held._tag === "Domain") return "domain";
  return OwnServices.isWebsite(held) ? "website" : "service";
};

/** All that the account has and had, as far as whoever asks may see it. */
const all = Effect.fnUntraced(function* (session: CustomerSession, search = "") {
  const { customer } = yield* Account;
  const services = mayAccess(session, "services") ? yield* Held.services(customer.id, search) : [];
  return Array.sort(
    [
      // An add-on is shown with the service that it is for.
      ...Array.filter(services, ({ parentId }) => parentId === null),
      ...(mayAccess(session, "domains") ? yield* Held.domains(customer.id, search) : []),
    ],
    Held.inOrder,
  );
});

const planOf = (held: Held.Held): OwnPlan | null =>
  held._tag === "Domain" ? held.extension : (held.product?.id ?? null);

const select = Effect.fnUntraced(function* (
  session: CustomerSession,
  { part, plan, renewal, search, status }: OwnProductSelection,
) {
  const { today } = yield* Office;
  const soon = CalendarDate.addDays(today, soonDays);
  const isRenewed = ({ due }: Held.Held) =>
    renewal === undefined ||
    (due !== null && (renewal === "soon" ? due.day <= soon : due.isAutomatic === (renewal === "automatic")));
  return Array.filter(
    yield* all(session, search),
    (held) =>
      (part === undefined || partOf(held) === part) &&
      (plan === undefined || planOf(held) === plan) &&
      (status === undefined || held.status === status) &&
      isRenewed(held),
  );
});

/** Reads what the list tells of each. */
const told = Effect.fnUntraced(function* (part: ReadonlyArray<Held.Held>) {
  const ofServices = yield* OwnServices.those(
    Array.flatMap(part, (held) => (held._tag === "Service" ? [held.id] : [])),
  );
  const ofDomains = yield* Domains.those(Array.flatMap(part, (held) => (held._tag === "Domain" ? [held.id] : [])));
  return Array.flatMap(part, (held): ReadonlyArray<OwnProduct> =>
    held._tag === "Service"
      ? Array.map(
          Array.filter(ofServices, ({ id }) => id === held.id),
          (service) => ({ _tag: "Service", ...service, endedOn: held.endedOn }),
        )
      : Array.map(
          Array.filter(ofDomains, ({ id }) => id === held.id),
          (domain) => ({ _tag: "Domain", ...domain, extension: held.extension, endedOn: held.endedOn }),
        ),
  );
});

export const list = Effect.fn("OwnProducts.list")(function* (
  session: CustomerSession,
  { before, ...selection }: OwnProductFilter,
) {
  const { entries, isLast } = Held.partAfter(yield* select(session, selection), before);
  return { entries: yield* told(entries), isLast };
});

/** Nobody is asked to look for what they were suspected of. */
const statuses = Array.filter(
  Array.dedupe([...ServiceStatus.literals, ...DomainStatus.literals]),
  (status) => status !== "fraud",
);

export const summary = Effect.fn("OwnProducts.summary")(function* (session: CustomerSession) {
  const found = yield* all(session);
  const count = (part: OwnProductPart) => Array.countBy(found, (held) => partOf(held) === part);
  return {
    all: found.length,
    parts: {
      website: count("website"),
      domain: count("domain"),
      service: count("service"),
      ended: count("ended"),
    },
    products: Array.dedupeWith(
      Array.flatMap(found, (held) =>
        held._tag === "Service" && held.product !== null ? [Struct.pick(held.product, ["id", "name"])] : [],
      ),
      (one, other) => one.id === other.id,
    ),
    extensions: Array.dedupe(Array.flatMap(found, (held) => (held._tag === "Domain" ? [held.extension] : []))),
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
  const entries = yield* Effect.forEach(Array.chunksOf(yield* select(session, selection), size), told);
  return yield* OwnFiles.table(session, "products", OwnProductColumn.literals, () =>
    Array.flatMap(Array.flatten(entries), rowsOf),
  );
});
