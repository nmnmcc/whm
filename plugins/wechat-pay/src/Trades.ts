/**
 * The trades of this plugin: one for each checkout, under a number of its own
 * at WeChat Pay, kept before WeChat Pay hears of it. A payable may have
 * several. Those that may still be paid are open, so that a new checkout
 * closes them and coming back asks about each.
 */
import { type Gateway, Tables } from "@nmnmcc/wsctl/plugin";
import { and, asc, eq } from "drizzle-orm";
import { Array, Effect } from "effect";
import { SecureRandom } from "effect/crypto";
import { Hex } from "effect/encoding";

import { trades } from "./Tables.ts";

/** What a trade is to WeChat Pay. */
const columns = {
  number: trades.number,
  payableId: trades.payableId,
  amount: trades.amount,
  currency: trades.currency,
  notifyUrl: trades.notifyUrl,
};

export type Trade = Pick<typeof trades.$inferSelect, keyof typeof columns>;

/** The trades of a module, apart from those of the other. */
export const make = Effect.fnUntraced(function* (module: string) {
  const { read, transaction } = yield* Tables.Database;
  const random = yield* SecureRandom.SecureRandom;

  const ofModule = eq(trades.module, module);

  const write = <A, E>(change: Effect.Effect<A, E, Tables.Writer>) => Effect.asVoid(Effect.orDie(transaction(change)));

  /** A number that WeChat Pay has never seen: 32 hexadecimal digits, as many as it takes. */
  const fresh = Effect.map(random.uuidV7({ format: "bytes" }), Hex.encode);

  return {
    fresh,
    begin: (trade: Omit<Trade, "number">) =>
      Effect.gen(function* () {
        const begun = { ...trade, number: yield* fresh };
        yield* write(Tables.Writer.use((writer) => writer.insert(trades).values({ ...begun, module })));
        return begun;
      }),
    find: (number: string) =>
      Effect.map(
        Effect.orDie(
          read
            .select(columns)
            .from(trades)
            .where(and(ofModule, eq(trades.number, number))),
        ),
        Array.head,
      ),
    /** Those of a payable that may still be paid, the oldest first. */
    open: (payableId: Gateway.PayableId) =>
      Effect.orDie(
        read
          .select(columns)
          .from(trades)
          .where(and(ofModule, eq(trades.payableId, payableId), eq(trades.open, true)))
          .orderBy(asc(trades.createdAt)),
      ),
    /** It is paid. It is kept for its refunds and for notifications that come again, but no longer asked about. */
    settle: (trade: Trade) =>
      write(
        Tables.Writer.use((writer) =>
          writer.update(trades).set({ open: false }).where(eq(trades.number, trade.number)),
        ),
      ),
    /** It is closed, or WeChat Pay never heard of it. */
    drop: (trade: Trade) =>
      write(Tables.Writer.use((writer) => writer.delete(trades).where(eq(trades.number, trade.number)))),
  };
});

export type Trades = Effect.Success<ReturnType<typeof make>>;
