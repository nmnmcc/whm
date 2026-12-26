/**
 * The hooks of the installation. Their destinations are sealed and never come
 * out again, except for the part that tells them apart. Whoever handles one
 * must be allowed to see all that it sends, for they could have it sent to
 * themselves.
 */
import { and, eq, ne, notInArray, or, sql } from "drizzle-orm";
import { Array, DateTime, Effect, Iterable, Option, Order, pipe, Predicate, Redacted, Schema, Struct } from "effect";
import { SecureRandom } from "effect/crypto";
import { Base64 } from "effect/encoding";

import {
  type DeliveryFilter,
  Destination,
  EventName,
  type HookChoices,
  type HookInput,
  type HookView,
  needsOfHook,
  type NewHook,
  placeOf,
} from "#domain/Hooks";
import type { HookDeliveryId, HookId, SecretId } from "#domain/Ids";
import { pageOf, size } from "#domain/Page";
import type { Replacement } from "#domain/Secrets";

import { standard } from "../Currencies.ts";
import { beyond } from "../database/Changes.ts";
import { Database, Writer } from "../database/Database.ts";
import * as tables from "../database/schema/index.ts";
import { after, given } from "../database/Search.ts";
import { nextTries, tellNow } from "../Jobs.ts";
import { refuse } from "../Ledger.ts";
import { secretPrefix } from "../modules/Channels.ts";
import { asked, audit, first, known } from "../Operation.ts";
import * as Secrets from "../Secrets.ts";
import { Reach } from "../security/Reach.ts";
import { Vault } from "../security/Vault.ts";
import { requireOwn } from "../Staff.ts";
import * as TicketStatuses from "../TicketStatuses.ts";
import { counts } from "./Counts.ts";

const { hookDeliveries, hooks } = tables;

const Sealed = Schema.fromJsonString(Schema.toCodecJson(Destination));
const encode = Schema.encodeEffect(Sealed);
const decode = Schema.decodeEffect(Sealed);

/** Where a hook leads, with all its secrets. */
export const destinationOf = ({ destination }: Pick<typeof hooks.$inferSelect, "destination">) =>
  Vault.use((vault) => vault.open("hook", destination)).pipe(
    Effect.flatMap((text) => Effect.orDie(decode(Redacted.value(text)))),
  );

const isEncrypted = (destination: Destination): boolean => {
  if (!("url" in destination)) return true;
  const { url } = destination;
  return URL.parse(Redacted.isRedacted(url) ? Redacted.value(url) : url)?.protocol === "https:";
};

/** An address without encryption is only for the network of the operator, if hooks may lead there at all. */
const seal = Effect.fnUntraced(function* (destination: Destination) {
  const { isWider } = yield* Reach;
  if (!isWider && !isEncrypted(destination)) return yield* refuse("hook_not_encrypted");
  const text = yield* Effect.orDie(encode(destination));
  return yield* Vault.use((vault) => vault.seal("hook", Redacted.make(text)));
});

const secretLength = 32;

/** A new secret, and the same sealed. */
const newSecret = Effect.gen(function* () {
  const random = yield* SecureRandom.SecureRandom;
  const secret = Redacted.make(`${secretPrefix}${Base64.encode(yield* random.randomBytes(secretLength))}`);
  return { secret, sealed: yield* Vault.use((vault) => vault.seal("hook", secret)) };
}).pipe(Effect.orDie);

/** The secrets with which events are signed, the present one first. */
export const secretsOf = Effect.fnUntraced(function* (hookId: HookId) {
  const vault = yield* Vault;
  return yield* Effect.forEach(yield* Secrets.keptFor({ hookId }), ({ kept }) => vault.open("hook", kept));
});

const viewOf = Effect.fnUntraced(function* (hook: typeof hooks.$inferSelect) {
  return {
    ...Struct.omit(hook, ["destination"]),
    place: placeOf(yield* destinationOf(hook)),
    secrets: yield* Secrets.list({ hookId: hook.id }),
  } satisfies HookView;
});

export const list = Effect.gen(function* () {
  const { read } = yield* Database;
  return yield* Effect.forEach(yield* read.query.hooks.findMany({ orderBy: { name: "asc" } }), viewOf);
}).pipe(Effect.withSpan("Hooks.list"));

export const view = Effect.fn("Hooks.view")(function* (id: HookId) {
  const { read } = yield* Database;
  return yield* viewOf(yield* asked(read.query.hooks.findFirst({ where: { id } })));
});

export const choices = Effect.gen(function* () {
  const { read } = yield* Database;
  const columns = { id: true, name: true } as const;
  const { code, decimals } = yield* standard;
  return {
    groups: yield* read.query.customerGroups.findMany({ columns, orderBy: { name: "asc" } }),
    departments: yield* read.query.departments.findMany({ columns, orderBy: { position: "asc", id: "asc" } }),
    products: yield* read.query.products.findMany({ columns, orderBy: { position: "asc", id: "asc" } }),
    ticketStatuses: yield* TicketStatuses.list,
    currency: { code, decimals },
    counts: yield* counts,
  } satisfies HookChoices;
}).pipe(Effect.withSpan("Hooks.choices"));

const saved = (name: string) => audit({ _tag: "RecordSaved", record: "hook", name });

/** Makes a hook. The secret of one that leads to a program is never shown again. */
export const add = Effect.fn("Hooks.add")(function* ({ destination, ...input }: NewHook) {
  const writer = yield* Writer;
  yield* requireOwn(needsOfHook(input));
  const { sealed, secret } = yield* newSecret;
  const { id } = yield* known(
    first(
      writer
        .insert(hooks)
        .values({ ...input, destination: yield* seal(destination) })
        .returning({ id: hooks.id }),
    ),
  );
  yield* Secrets.keep({ hookId: id }, sealed);
  yield* saved(input.name);
  return { id, secret: destination._tag === "Program" ? secret : null };
});

/** A hook that the one who acts may handle. */
const handled = Effect.fnUntraced(function* (id: HookId) {
  const writer = yield* Writer;
  const hook = yield* asked(first(writer.select().from(hooks).where(eq(hooks.id, id)).for("update")));
  yield* requireOwn(needsOfHook(hook));
  return hook;
});

const change = Effect.fnUntraced(function* (id: HookId, values: Partial<typeof hooks.$inferInsert>) {
  const writer = yield* Writer;
  const { name } = yield* handled(id);
  yield* writer.update(hooks).set(values).where(eq(hooks.id, id));
  yield* saved(values.name ?? name);
});

/**
 * Changes what a hook tells. What it does not tell any more is not kept
 * either, so whoever may handle it may see everything that is there.
 */
export const edit = Effect.fn("Hooks.edit")(function* (id: HookId, input: HookInput) {
  const writer = yield* Writer;
  yield* requireOwn(needsOfHook(input));
  yield* change(id, input);
  const { event, hookId } = hookDeliveries;
  const isLeftOut = notInArray(sql`${event} #>> '{activity,_tag}'`, [...input.events, "HookTested"]);
  const hasContact = input.withContact ? undefined : sql`${event} #> '{customer,contact}' is not null`;
  yield* writer.delete(hookDeliveries).where(and(eq(hookId, id), or(isLeftOut, hasContact)));
});

/** Has a hook tell of some events from now on, and of others not any more. Of two that say the same the last one counts. */
export const turn = Effect.fn("Hooks.turn")(function* (
  id: HookId,
  turns: ReadonlyArray<{ readonly event: EventName; readonly isTold: boolean }>,
) {
  const { conditions, enabled, events, language, name, withContact } = yield* handled(id);
  const isTold = (event: EventName) =>
    Option.match(
      Array.findLast(turns, (one) => one.event === event),
      { onNone: () => Array.contains(events, event), onSome: (one) => one.isTold },
    );
  const told = Array.filter(EventName.literals, isTold);
  yield* edit(id, { conditions, enabled, events: told, language, name, withContact });
});

/** Has a hook lead elsewhere. What has not arrived yet goes there as well. */
export const redirect = Effect.fn("Hooks.redirect")(function* (id: HookId, destination: Destination) {
  yield* change(id, { destination: yield* seal(destination), failingSince: null });
});

export const remove = Effect.fn("Hooks.remove")(function* (id: HookId) {
  const writer = yield* Writer;
  const { name } = yield* handled(id);
  yield* writer.delete(hooks).where(eq(hooks.id, id));
  yield* audit({ _tag: "RecordDeleted", record: "hook", name });
});

/** The name of a copy: that of the original with the first number that no other hook has. */
const nameForCopy = Effect.fnUntraced(function* (original: string) {
  const { read } = yield* Database;
  const taken = Array.map(yield* read.query.hooks.findMany({ columns: { name: true } }), ({ name }) => name);
  const isFree = (number: number) => !Array.contains(taken, `${original} ${number}`);
  return `${original} ${pipe(
    Iterable.range(2),
    Iterable.findFirst(isFree),
    Option.getOrElse(() => 2),
  )}`;
});

/** Makes a copy of a hook, which tells nothing until staff have changed what shall differ. */
export const copy = Effect.fn("Hooks.copy")(function* (id: HookId) {
  const writer = yield* Writer;
  const { id: _, ...original } = yield* handled(id);
  const { sealed } = yield* newSecret;
  const name = yield* nameForCopy(original.name);
  const made = yield* known(
    first(
      writer
        .insert(hooks)
        .values({ ...original, name, enabled: false, failingSince: null })
        .returning({ id: hooks.id }),
    ),
  );
  yield* Secrets.keep({ hookId: made.id }, sealed);
  yield* saved(name);
  return made.id;
});

/** Gives a hook another secret. Events are signed with the former one too until it ends, so that none is refused. */
export const replaceSecret = Effect.fn("Hooks.replaceSecret")(function* (id: HookId, replacement: Replacement) {
  const { name } = yield* handled(id);
  const { sealed, secret } = yield* newSecret;
  yield* Secrets.replace({ hookId: id }, sealed, replacement);
  yield* saved(name);
  return { secret };
});

export const endSecret = Effect.fn("Hooks.endSecret")(function* (id: HookId, secret: SecretId) {
  const { name } = yield* handled(id);
  yield* Secrets.end({ hookId: id }, secret);
  yield* saved(name);
});

/** Sends something through a hook, whatever it waits for and even if it is off. */
export const test = Effect.fn("Hooks.test")(function* (id: HookId) {
  const { name } = yield* handled(id);
  yield* audit({ _tag: "HookTested", hook: name }, null, id);
});

/** What has not arrived through a hook. */
export const undelivered = Effect.fn("Hooks.undelivered")(function* (hookId: HookId) {
  const { read } = yield* Database;
  const found = yield* read.query.hookDeliveries.findMany({
    where: { hookId, status: { ne: "delivered" } },
    columns: { id: true, status: true },
  });
  const waiting = Array.flatMap(found, ({ id, status }) => (status === "waiting" ? [id] : []));
  const next = yield* nextTries(waiting);
  const moments = Array.filter(Array.map(waiting, next), Predicate.isNotNull);
  return {
    waiting: waiting.length,
    failed: found.length - waiting.length,
    nextAt: Array.isReadonlyArrayNonEmpty(moments) ? Array.min(moments, DateTime.Order) : null,
  };
});

/** What went through a hook, the latest first. */
export const deliveryList = Effect.fn("Hooks.deliveryList")(function* (
  hookId: HookId,
  { before, status }: DeliveryFilter,
) {
  const { read } = yield* Database;
  yield* requireOwn(
    needsOfHook(
      yield* asked(read.query.hooks.findFirst({ where: { id: hookId }, columns: { events: true, withContact: true } })),
    ),
  );
  const found = yield* read.query.hookDeliveries.findMany({
    where: { hookId, id: after(before), status: status === "undelivered" ? { ne: "delivered" } : given(status) },
    columns: { id: true, event: true, status: true, createdAt: true, attempts: true },
    orderBy: { id: "desc" },
    limit: size + 1,
  });
  // The queue goes on without the database noticing.
  yield* beyond;
  const next = yield* nextTries(Array.map(found, ({ id }) => id));
  return pageOf(
    Array.map(found, ({ attempts, event: { activity, customer }, ...delivery }) => ({
      ...delivery,
      attempts: attempts.length,
      nextAt: next(delivery.id),
      event: activity,
      customer: customer === null ? null : { id: customer.id, name: customer.name },
    })),
  );
});

/** A delivery with all that was sent and answered. */
export const deliveryView = Effect.fn("Hooks.deliveryView")(function* (id: HookDeliveryId) {
  const { read } = yield* Database;
  const { hook, ...delivery } = yield* asked(
    read.query.hookDeliveries.findFirst({
      where: { id },
      columns: { id: true, status: true, createdAt: true, attempts: true, event: true },
      with: { hook: true },
    }),
  );
  yield* requireOwn(needsOfHook(hook));
  yield* beyond;
  const next = yield* nextTries([id]);
  return {
    ...delivery,
    hook: { ...Struct.pick(hook, ["id", "name"]), place: placeOf(yield* destinationOf(hook)) },
    nextAt: next(id),
  };
});

/** Sends an event again, whether or not it has arrived before. */
export const sendAgain = Effect.fn("Hooks.sendAgain")(function* (id: HookDeliveryId) {
  const writer = yield* Writer;
  const { hookId } = yield* asked(
    first(
      writer
        .update(hookDeliveries)
        .set({ status: "waiting" })
        .where(eq(hookDeliveries.id, id))
        .returning({ hookId: hookDeliveries.hookId }),
    ),
  );
  yield* handled(hookId);
  yield* tellNow([id]);
});

/** Sends everything now that has not arrived. Their IDs have the order in which it happened. */
export const sendUndelivered = Effect.fn("Hooks.sendUndelivered")(function* (id: HookId) {
  const writer = yield* Writer;
  yield* handled(id);
  const found = yield* writer
    .update(hookDeliveries)
    .set({ status: "waiting" })
    .where(and(eq(hookDeliveries.hookId, id), ne(hookDeliveries.status, "delivered")))
    .returning({ id: hookDeliveries.id });
  yield* tellNow(
    Array.sort(
      Array.map(found, (delivery) => delivery.id),
      Order.String,
    ),
  );
});
