/** The domain extensions on sale: what staff see and change of them. */
import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import { Array, Effect, Struct } from "effect";

import type { ExtensionEdit, ExtensionInput } from "#domain/Extensions";
import type { Extension } from "#domain/Text";

import { last, placeIn } from "./Catalog.ts";
import { standard } from "./Currencies.ts";
import { Database, Writer } from "./database/Database.ts";
import { tldFees, tldPrices, tlds } from "./database/schema/index.ts";
import { asked, audit, first } from "./Operation.ts";

/** All extensions in the order of the store, with what a year costs in the default currency. */
export const list = Effect.gen(function* () {
  const { read } = yield* Database;
  const { code } = yield* standard;
  return yield* read
    .select({
      extension: tlds.tld,
      registrar: tlds.registrar,
      register: tldPrices.register,
      transfer: tldPrices.transfer,
      renew: tldPrices.renew,
    })
    .from(tlds)
    .leftJoin(
      tldPrices,
      and(eq(tldPrices.tld, tlds.tld), eq(tldPrices.years, 1), eq(tldPrices.currency, code), isNull(tldPrices.groupId)),
    )
    .orderBy(asc(tlds.position), asc(tlds.tld));
}).pipe(Effect.withSpan("Extensions.list"));

/** An extension with everything that staff edit of it. */
export const view = Effect.fn("Extensions.view")(function* (extension: Extension) {
  const { read } = yield* Database;
  const {
    tld,
    position: _,
    fees,
    prices,
    ...columns
  } = yield* asked(
    read.query.tlds.findFirst({
      where: { tld: extension },
      with: {
        prices: { orderBy: { currency: "asc", groupId: "asc", years: "asc" } },
        fees: { orderBy: { currency: "asc", groupId: "asc" } },
      },
    }),
  );
  return {
    ...columns,
    extension: tld,
    prices: Array.map(prices, Struct.pick(["currency", "groupId", "years", "register", "transfer", "renew"])),
    fees: Array.map(fees, Struct.omit(["id", "tld"])),
  } satisfies ExtensionInput;
});

const finish = Effect.fnUntraced(function* (tld: Extension, { fees, prices }: ExtensionEdit) {
  const writer = yield* Writer;
  yield* writer.delete(tldPrices).where(eq(tldPrices.tld, tld));
  if (prices.length > 0) yield* writer.insert(tldPrices).values(Array.map(prices, (price) => ({ ...price, tld })));
  yield* writer.delete(tldFees).where(eq(tldFees.tld, tld));
  if (fees.length > 0) yield* writer.insert(tldFees).values(Array.map(fees, (fee) => ({ ...fee, tld })));
  yield* audit({ _tag: "RecordSaved", record: "tld", name: tld });
});

export const add = Effect.fn("Extensions.add")(function* ({ extension, ...input }: ExtensionInput) {
  const writer = yield* Writer;
  const columns = Struct.omit(input, ["fees", "prices"]);
  yield* writer.insert(tlds).values({ ...columns, tld: extension, position: last(tlds.position) });
  yield* finish(extension, input);
});

export const edit = Effect.fn("Extensions.edit")(function* (extension: Extension, input: ExtensionEdit) {
  const writer = yield* Writer;
  const columns = Struct.omit(input, ["fees", "prices"]);
  yield* asked(first(writer.update(tlds).set(columns).where(eq(tlds.tld, extension)).returning({ tld: tlds.tld })));
  yield* finish(extension, input);
});

/** Deletes an extension that nobody has a domain with. One without prices is not sold any more. */
export const remove = Effect.fn("Extensions.remove")(function* (extension: Extension) {
  const writer = yield* Writer;
  yield* asked(first(writer.delete(tlds).where(eq(tlds.tld, extension)).returning({ tld: tlds.tld })));
  yield* audit({ _tag: "RecordDeleted", record: "tld", name: extension });
});

export const arrange = Effect.fn("Extensions.arrange")(function* (extensions: ReadonlyArray<Extension>) {
  const writer = yield* Writer;
  yield* writer
    .update(tlds)
    .set({ position: placeIn(extensions, tlds.tld) })
    .where(inArray(tlds.tld, [...extensions]));
  yield* audit({ _tag: "RecordsArranged", record: "tld" });
});
