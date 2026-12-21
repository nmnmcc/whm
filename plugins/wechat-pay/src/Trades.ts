/**
 * The trades of this plugin: one for each checkout, under a number of its own
 * at WeChat Pay, kept before WeChat Pay hears of it. A payable may have
 * several, and those that may still be paid are listed with it, so that a new
 * checkout closes them and coming back asks about each. Two checkouts at the
 * same moment may lose one of them from the list; it is then neither closed
 * nor asked about, but still booked when WeChat Pay tells of its payment.
 */
import { Domain, Gateway, Money, Records } from "@nmnmcc/wsctl/plugin";
import { Array, Effect, Option, Schema } from "effect";
import { SecureRandom } from "effect/crypto";
import { Hex } from "effect/encoding";

const Trade = Schema.Struct({
  number: Schema.String,
  payableId: Gateway.PayableId,
  /** In the smallest unit of the currency, as WeChat Pay counts. */
  amount: Money.Amount.Amount,
  currency: Domain.CurrencyCode,
  /** Where WeChat Pay tells of it, and of its refunds. */
  notifyUrl: Schema.String,
});

export type Trade = typeof Trade.Type;

const without = (number: string) => (numbers: ReadonlyArray<string>) =>
  Array.filter(numbers, (other) => other !== number);

/** The trades of a module, whose records are apart from those of the other. */
export const make = Effect.fnUntraced(function* (module: string) {
  const trades = yield* Records.typed(Trade);
  const lists = yield* Records.typed(Schema.Array(Schema.String));
  const random = yield* SecureRandom.SecureRandom;

  const tradeAt = (number: string) => `${module}/trades/${number}`;
  const listAt = (payableId: string) => `${module}/open/${payableId}`;

  const listed = (payableId: string) =>
    Effect.map(
      Effect.orDie(lists.get(listAt(payableId))),
      Option.getOrElse((): ReadonlyArray<string> => []),
    );

  const relist = (payableId: string, change: (numbers: ReadonlyArray<string>) => ReadonlyArray<string>) =>
    Effect.flatMap(listed(payableId), (numbers) => Effect.orDie(lists.set(listAt(payableId), change(numbers))));

  /** A number that WeChat Pay has never seen: 32 hexadecimal digits, as many as it takes. */
  const fresh = Effect.map(random.uuidV7({ format: "bytes" }), Hex.encode);

  return {
    fresh,
    begin: (trade: Omit<Trade, "number">) =>
      Effect.gen(function* () {
        const begun = { ...trade, number: yield* fresh };
        yield* Effect.orDie(trades.set(tradeAt(begun.number), begun));
        yield* relist(trade.payableId, (numbers) => Array.append(numbers, begun.number));
        return begun;
      }),
    find: (number: string) => Effect.orDie(trades.get(tradeAt(number))),
    /** Those of a payable that may still be paid. */
    open: (payableId: string) =>
      Effect.flatMap(listed(payableId), (numbers) =>
        Effect.map(
          Effect.forEach(numbers, (number) => Effect.orDie(trades.get(tradeAt(number)))),
          Array.getSomes,
        ),
      ),
    /** It is paid. It is kept for its refunds and for notifications that come again, but no longer asked about. */
    settle: (trade: Trade) => relist(trade.payableId, without(trade.number)),
    /** It is closed, or WeChat Pay never heard of it. */
    drop: (trade: Trade) =>
      Effect.andThen(
        relist(trade.payableId, without(trade.number)),
        Effect.orDie(trades.remove(tradeAt(trade.number))),
      ),
  };
});

export type Trades = Effect.Success<ReturnType<typeof make>>;
