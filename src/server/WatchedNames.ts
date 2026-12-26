/**
 * Names that somebody else has, and that customers want once they are free.
 * Whoever sells them is asked for each once a day. Its customers are told of
 * the first day on which it is free, and the name is not watched any more.
 */
import { and, eq, inArray } from "drizzle-orm";
import { Array, Effect, Option, Struct } from "effect";

import type { CustomerId } from "#domain/Ids";
import { extensionOf, type HostName } from "#domain/Text";
import { OpenCustomerStatus } from "#domain/Vocabulary";
import { mostWatched } from "#domain/Whois";

import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { Jobs, mailCustomer } from "./Jobs.ts";
import { refuse } from "./Ledger.ts";
import { requireProvenActor } from "./Logins.ts";
import { Account, asked, auditAccount, first, inquiry, Office, operation, withAccount } from "./Operation.ts";
import * as Registration from "./Registration.ts";

const { customers, watchedNames } = tables;

/** Those of the account, in the order of the alphabet. */
export const view = Effect.gen(function* () {
  const { read } = yield* Database;
  const { customer } = yield* Account;
  return yield* read.query.watchedNames.findMany({
    columns: { name: true, since: true },
    where: { customerId: customer.id },
    orderBy: { name: "asc" },
  });
}).pipe(Effect.withSpan("WatchedNames.view"));

const isIt = (customerId: CustomerId, name: HostName) =>
  and(eq(watchedNames.customerId, customerId), eq(watchedNames.name, name));

/** Has a name watched for the account. It may be free already, which the next look tells. */
export const watch = Effect.fn("WatchedNames.watch")(function* (name: HostName) {
  yield* requireProvenActor;
  const writer = yield* Writer;
  const { now } = yield* Office;
  const { customer } = yield* Account;
  const tld = yield* asked(Effect.succeed(Option.getOrUndefined(extensionOf(name))));
  yield* asked(writer.query.tlds.findFirst({ columns: { tld: true }, where: { tld } }));
  const own = yield* writer.query.watchedNames.findMany({
    columns: { name: true },
    where: { customerId: customer.id },
  });
  if (Array.some(own, (one) => one.name === name)) return undefined;
  if (own.length >= mostWatched) return yield* refuse("watched_too_many");
  yield* writer.insert(watchedNames).values({ customerId: customer.id, name, since: now });
  return yield* auditAccount({ _tag: "NameWatched", domain: name });
});

/** Leaves a name alone again. */
export const forget = Effect.fn("WatchedNames.forget")(function* (name: HostName) {
  const writer = yield* Writer;
  const { customer } = yield* Account;
  yield* asked(first(writer.delete(watchedNames).where(isIt(customer.id, name)).returning()));
  yield* auditAccount({ _tag: "NameUnwatched", domain: name });
});

/** Each of them that can be asked about, once for every customer who wants it. */
export const due = Effect.gen(function* () {
  const { read } = yield* Database;
  return yield* read
    .select({ customerId: watchedNames.customerId, name: watchedNames.name })
    .from(watchedNames)
    .innerJoin(customers, eq(customers.id, watchedNames.customerId))
    .where(inArray(customers.status, OpenCustomerStatus.literals))
    .orderBy(watchedNames.name, watchedNames.customerId);
});

/** How many names a job asks about. A job that fails is tried again with no more than these. */
const group = 20;

/** Has all of them asked about, and answers how many it is. */
export const daily = Effect.gen(function* () {
  const jobs = yield* Jobs;
  const names = Array.dedupe(Array.map(yield* due, Struct.get("name")));
  yield* Effect.forEach(Array.chunksOf(names, group), (some) => jobs.offer({ _tag: "WatchedNames", names: some }), {
    discard: true,
  });
  return names.length;
}).pipe(Effect.withSpan("WatchedNames.daily"));

/** Tells a customer that a name is free, unless that was done or they do not want to know any more. */
const tell = Effect.fnUntraced(function* (name: HostName) {
  const writer = yield* Writer;
  const { customer } = yield* Account;
  const found = yield* first(writer.delete(watchedNames).where(isIt(customer.id, name)).returning());
  if (found === undefined) return;
  yield* mailCustomer(customer.id, { _tag: "DomainFree", name });
  yield* auditAccount({ _tag: "WatchedNameFree", domain: name });
});

/** Asks about some names, and tells whoever wants one that is free. */
export const look = Effect.fn("WatchedNames.look")(function* (names: ReadonlyArray<HostName>) {
  const answers = yield* Registration.check(names);
  const free = Array.flatMap(answers, ({ name, status }) => (status === "available" ? [name] : []));
  const waiting = Array.filter(yield* inquiry(due), ({ name }) => Array.contains(free, name));
  yield* Effect.forEach(waiting, ({ customerId, name }) => operation(withAccount(customerId)(tell(name))), {
    discard: true,
  });
});
