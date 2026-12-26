/**
 * Whoever waits for a product that is sold out. Once there is some of it, it is
 * kept for those who have waited longest, and they are told. What nobody has
 * ordered after a day goes to the next of them. The database takes what is kept
 * off the stock, and puts it back when nobody waits for it any more.
 */
import { and, asc, eq, inArray, isNotNull, isNull, lt, lte, or, type SQL, sql } from "drizzle-orm";
import { Array, DateTime, Effect, Option, Redacted, Result, Schema, Struct } from "effect";
import { Base64Url } from "effect/encoding";

import { ProductId, type StockWaitId } from "#domain/Ids";
import { type Awaited, type KeptStock, keptHours, OwnWait, StrangerWait, type WaitPlace } from "#domain/StockWaits";
import { OpenCustomerStatus, SoldProductStatus } from "#domain/Vocabulary";

import { Actor, columns, system } from "./Actor.ts";
import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { mail } from "./Jobs.ts";
import { refuse } from "./Ledger.ts";
import * as Limits from "./Limits.ts";
import { requireProvenActor } from "./Logins.ts";
import { Account, asked, audit, auditAccount, first, inquiry, Office, officeWording, operation } from "./Operation.ts";
import * as Pricing from "./Pricing.ts";
import { Vault } from "./security/Vault.ts";
import { confirmWaitPage } from "./Site.ts";
import * as Stock from "./Stock.ts";

const { customers, products, stockWaits } = tables;

type Wait = typeof stockWaits.$inferSelect;

/** A wait that nothing is kept for yet, and that asks for something else than it did. */
const isAnother = sql`${stockWaits.keptUntil} is null
  and (${stockWaits.quantity}, ${stockWaits.choices}) is distinct from (excluded.quantity, excluded.choices)`;

/** A product that somebody can wait for. */
const awaitable = Effect.fnUntraced(function* (id: ProductId, { quantity }: Awaited) {
  const { read } = yield* Database;
  const product = yield* asked(
    read.query.products.findFirst({
      columns: { id: true, name: true, quantities: true, slug: true },
      where: { id, status: { in: [...SoldProductStatus.literals] } },
      with: { group: { columns: { slug: true } } },
    }),
  );
  yield* Pricing.split(product, quantity);
  return product;
});

/** How many wait for a product, up to one of them. */
const placeOf = Effect.fnUntraced(function* ({ id, productId, since }: Pick<Wait, "id" | "productId" | "since">) {
  const { read } = yield* Database;
  return yield* read.$count(
    stockWaits,
    and(
      eq(stockWaits.productId, productId),
      isNull(stockWaits.keptUntil),
      or(lt(stockWaits.since, since), and(eq(stockWaits.since, since), lte(stockWaits.id, id))),
    ),
  );
});

/** How many wait for a product, and for how many something is kept. */
export const countsFor = Effect.fnUntraced(function* (productId: ProductId) {
  const { read } = yield* Database;
  const count = (state: SQL) => read.$count(stockWaits, and(eq(stockWaits.productId, productId), state));
  return {
    waiting: yield* count(isNull(stockWaits.keptUntil)),
    kept: yield* count(isNotNull(stockWaits.keptUntil)),
  };
});

const keptOf = ({ choices, id, keptUntil: until, productId, quantity }: Wait): KeptStock | null =>
  until === null ? null : { id, productId, quantity, choices, until };

/** What the account waits for, or what is kept for it. */
export const own = Effect.fn("StockWaits.own")(function* (productId: ProductId) {
  const { read } = yield* Database;
  const { customer } = yield* Account;
  const wait = yield* read.query.stockWaits.findFirst({ where: { productId, customerId: customer.id } });
  if (wait === undefined) return null;
  const isKept = keptOf(wait);
  return isKept === null
    ? OwnWait.cases.Waiting.make({ quantity: wait.quantity, place: yield* placeOf(wait) })
    : OwnWait.cases.Kept.make(isKept);
});

/** Has the account wait for a product. Whoever does already keeps the place. */
export const wait = Effect.fn("StockWaits.wait")(function* (productId: ProductId, wanted: Awaited) {
  yield* requireProvenActor;
  const writer = yield* Writer;
  const { now } = yield* Office;
  const { customer } = yield* Account;
  const { name } = yield* awaitable(productId, wanted);
  const changed = yield* writer
    .insert(stockWaits)
    .values({ productId, customerId: customer.id, ...wanted, since: now })
    .onConflictDoUpdate({
      target: [stockWaits.productId, stockWaits.customerId],
      set: wanted,
      setWhere: isAnother,
    })
    .returning({ id: stockWaits.id });
  if (Array.isReadonlyArrayEmpty(changed)) return;
  const { translate } = yield* officeWording;
  yield* auditAccount({ _tag: "StockAwaited", name: translate(name), quantity: wanted.quantity });
});

/** Has the account wait no longer. What was kept for it is there for others. */
export const leave = Effect.fn("StockWaits.leave")(function* (productId: ProductId) {
  const writer = yield* Writer;
  const { customer } = yield* Account;
  const { name } = yield* asked(writer.query.products.findFirst({ columns: { name: true }, where: { id: productId } }));
  yield* Stock.lock([productId]);
  const isOwn = and(eq(stockWaits.productId, productId), eq(stockWaits.customerId, customer.id));
  yield* asked(first(writer.delete(stockWaits).where(isOwn).returning()));
  const { translate } = yield* officeWording;
  yield* auditAccount({ _tag: "StockForgone", name: translate(name) });
});

const requests: Limits.Limit = { limit: 3, window: "1 day" };
const visits: Limits.Limit = { limit: 20, window: "1 hour" };

/** What the link in the mail to an address says. */
const Invitation = Schema.fromJsonString(
  Schema.Struct({ ...StrangerWait.fields, productId: ProductId, validUntil: Schema.DateTimeUtcFromString }),
);

/** Asks an address whether somebody there wants to wait for a product. Until then nothing is kept of it. */
export const invite = Effect.fn("StockWaits.invite")(function* (productId: ProductId, wanted: StrangerWait) {
  const { email, language } = wanted;
  const { ip } = columns(yield* Actor);
  yield* Limits.allow(["stockWaits", Limits.visitorOf(ip)], visits);
  yield* Limits.allow(["stockWaits", email], requests);
  return yield* operation(
    Effect.gen(function* () {
      const { now } = yield* Office;
      yield* awaitable(productId, wanted);
      const validUntil = DateTime.add(now, { days: 1 });
      const text = yield* Effect.orDie(Schema.encodeEffect(Invitation)({ ...wanted, productId, validUntil }));
      const sealed = yield* Vault.use((vault) => vault.seal("stockWait", Redacted.make(text)));
      const { href } = yield* confirmWaitPage(Base64Url.encode(sealed));
      yield* mail(
        { _tag: "Newcomer", email, language },
        { _tag: "StockWaitInvited", productId, validUntil, link: Redacted.make(href) },
      );
    }),
  );
});

/** Has the address wait to which the link was sent, and answers its place. */
export const confirm = Effect.fn("StockWaits.confirm")(function* (token: Redacted.Redacted) {
  const sealed = Result.getSuccess(Base64Url.decode(Redacted.value(token)));
  const opened = Option.isNone(sealed)
    ? Option.none()
    : yield* Vault.use((vault) => vault.tryOpen("stockWait", sealed.value));
  const invitation = Option.flatMap(opened, (text) => Schema.decodeOption(Invitation)(Redacted.value(text)));
  return yield* operation(
    Effect.gen(function* () {
      const { now } = yield* Office;
      const writer = yield* Writer;
      if (Option.isNone(invitation) || DateTime.isLessThan(invitation.value.validUntil, now)) {
        return yield* refuse("link_expired");
      }
      const { email, language, productId, validUntil: _, ...wanted } = invitation.value;
      const { group, name, slug } = yield* awaitable(productId, wanted);
      if (group === null || slug === null) return yield* refuse("product_not_available");
      // The log says what has changed. The same link posted again changes nothing.
      const changed = yield* writer
        .insert(stockWaits)
        .values({ productId, email, language, ...wanted, since: now })
        .onConflictDoUpdate({
          target: [stockWaits.productId, stockWaits.email],
          set: { ...wanted, language },
          // The language of the mail to them may be all that is new.
          setWhere: sql`${stockWaits.keptUntil} is null and
            (${stockWaits.quantity}, ${stockWaits.choices}, ${stockWaits.language})
              is distinct from (excluded.quantity, excluded.choices, excluded.language)`,
        })
        .returning({ id: stockWaits.id });
      if (Array.isReadonlyArrayNonEmpty(changed)) {
        const { translate } = yield* officeWording;
        yield* audit({ _tag: "StockAwaited", name: translate(name), quantity: wanted.quantity });
      }
      const theirs = yield* asked(writer.query.stockWaits.findFirst({ where: { productId, email } }));
      return {
        group: group.slug,
        product: slug,
        place: theirs.keptUntil === null ? yield* placeOf(theirs) : 0,
      } satisfies WaitPlace;
    }),
  );
});

/** What is kept for whoever has the link to it, as long as it is. */
export const kept = Effect.fn("StockWaits.kept")(function* (id: StockWaitId) {
  const { read } = yield* Database;
  const found = yield* read.query.stockWaits.findFirst({ where: { id } });
  return found === undefined ? null : keptOf(found);
});

/** Who is told of what has arrived: the people of an account, or whoever has left an address. */
const recipientOf = ({ customerId, email, language }: Pick<Wait, "customerId" | "email" | "language">) => {
  if (customerId !== null) return { _tag: "Customer", id: customerId } as const;
  return email === null || language === null ? null : ({ _tag: "Newcomer", email, language } as const);
};

/** Those who wait for a product, as long as their account is open. */
const isServed = and(
  isNull(stockWaits.keptUntil),
  or(isNull(stockWaits.customerId), inArray(customers.status, OpenCustomerStatus.literals)),
);

/** Gives back what was kept for too long, and keeps what there is for those who have waited longest. */
const proceed = Effect.fnUntraced(function* (productId: ProductId) {
  const writer = yield* Writer;
  const { now } = yield* Office;
  yield* Stock.lock([productId]);
  const late = yield* writer
    .delete(stockWaits)
    .where(and(eq(stockWaits.productId, productId), lte(stockWaits.keptUntil, now)))
    .returning({ quantity: stockWaits.quantity });
  const { name, status, stock } = yield* asked(writer.query.products.findFirst({ where: { id: productId } }));
  const { translate } = yield* officeWording;
  yield* Effect.forEach(late, ({ quantity }) => audit({ _tag: "StockReleased", name: translate(name), quantity }), {
    discard: true,
  });
  if (!Array.contains<string>(SoldProductStatus.literals, status)) return;
  const waiting = yield* writer
    .select({ ...Struct.pick(stockWaits, ["id", "customerId", "email", "language", "quantity"]) })
    .from(stockWaits)
    .leftJoin(customers, eq(customers.id, stockWaits.customerId))
    .where(and(eq(stockWaits.productId, productId), isServed))
    .orderBy(asc(stockWaits.since), asc(stockWaits.id));
  // Whoever wants more than there is waits on, and does not keep the others from what they want.
  const { served } = Array.reduce(
    waiting,
    { left: stock ?? Number.POSITIVE_INFINITY, served: Array.empty<(typeof waiting)[number]>() },
    ({ left, served: before }, one) =>
      one.quantity <= left
        ? { left: left - one.quantity, served: Array.append(before, one) }
        : { left, served: before },
  );
  const keptUntil = DateTime.add(now, { hours: keptHours });
  yield* Effect.forEach(
    served,
    Effect.fnUntraced(function* ({ id, quantity, ...who }) {
      yield* writer.update(stockWaits).set({ keptUntil }).where(eq(stockWaits.id, id));
      const recipient = recipientOf(who);
      if (recipient !== null) yield* mail(recipient, { _tag: "StockArrived", waitId: id });
      yield* audit({ _tag: "StockKept", name: translate(name), quantity, until: keptUntil });
    }),
    { discard: true },
  );
});

/** Goes on with the products of which something was kept for too long, or is there for somebody who waits. */
export const run = Effect.gen(function* () {
  const due = yield* inquiry(
    Effect.gen(function* () {
      const { read } = yield* Database;
      const { now } = yield* Office;
      return yield* read
        .selectDistinct({ productId: stockWaits.productId })
        .from(stockWaits)
        .innerJoin(products, eq(products.id, stockWaits.productId))
        .leftJoin(customers, eq(customers.id, stockWaits.customerId))
        .where(
          or(
            lte(stockWaits.keptUntil, now),
            and(
              isServed,
              inArray(products.status, SoldProductStatus.literals),
              or(isNull(products.stock), lte(stockWaits.quantity, products.stock)),
            ),
          ),
        );
    }),
  );
  yield* Effect.forEach(due, ({ productId }) => operation(proceed(productId)), { discard: true });
}).pipe(Effect.provideService(Actor, system), Effect.withSpan("StockWaits.run"));
