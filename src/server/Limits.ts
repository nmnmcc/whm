/** Limits how often strangers may try something. */
import { Array, DateTime, Duration, Effect, Option } from "effect";
import { IpNetwork } from "effect/net";
import { RateLimiter } from "effect/persistence";

import { TooMany } from "#domain/Errors";
import type { CustomerId } from "#domain/Ids";
import { networkOfStranger, networkOfVisitor } from "#domain/Network";

import { beyond } from "./database/Changes.ts";

const named = (ip: string, network: Option.Option<IpNetwork.IpNetwork>) =>
  Option.match(network, { onNone: () => ip, onSome: IpNetwork.format });

/** What counts as one visitor. */
export const visitorOf = (ip: string): string => named(ip, networkOfVisitor(ip));

/** What counts as one stranger, for what a single one must not use up. */
export const strangerOf = (ip: string): string => named(ip, networkOfStranger(ip));

export interface Limit {
  readonly limit: number;
  readonly window: Duration.Input;
}

/** What is counted, beginning with the name of the limit. */
type Key = Array.NonEmptyReadonlyArray<string>;

/**
 * Counts a try for a key, and says when there is another one if there were
 * too many. Tries come back one by one as time passes. What counts does more
 * than to answer.
 */
export const allow = (key: Key, { limit, window }: Limit) =>
  Effect.andThen(beyond, RateLimiter.RateLimiter).pipe(
    Effect.flatMap((limiter) =>
      limiter.consume({ algorithm: "token-bucket", key: Array.join(key, " "), limit, window }),
    ),
    Effect.catch((error) =>
      Effect.gen(function* () {
        if (error.reason._tag !== "RateLimitExceeded") return yield* Effect.die(error);
        const until = DateTime.addDuration(yield* DateTime.now, error.reason.retryAfter);
        return yield* new TooMany({ policy: key[0], limit, seconds: Duration.toSeconds(window), until });
      }),
    ),
    Effect.asVoid,
  );

/** How often something may be done for somebody, by each who asks for it and by all of them together. */
interface Shares {
  readonly each: Limit;
  readonly all: Limit;
}

/**
 * Counts what anybody can have done for somebody else, such as a mail to their address. Each who asks has a share that is
 * smaller than what there is for all, so that nobody alone can use it up and keep the one whom it is about from it. Who
 * is known to be that one, and has no name here, does not count among the others.
 */
export const allowShared = (name: string, about: string, who: string | null, { all, each }: Shares) =>
  who === null
    ? allow([name, "known", about], all)
    : Effect.andThen(allow([name, who, about], each), allow([name, about], all));

/** Mails to an address, which need not be that of whoever asks for them. */
export const mailsToAddress: Shares = { each: { limit: 10, window: "1 day" }, all: { limit: 20, window: "1 day" } };

/** Counts an order of a customer. Each raises an invoice, sends mail and may have a panel set something up. */
export const allowOrder = (customerId: CustomerId) => allow(["order", customerId], { limit: 30, window: "1 hour" });

/** Counts a try for a key, and answers whether there were not too many, for what nobody has to be told of. */
export const isWithin = (key: Key, limit: Limit) =>
  allow(key, limit).pipe(
    Effect.as(true),
    Effect.catchTag("TooMany", () => Effect.succeed(false)),
  );

/** Whether a key comes for the first time in a while, for what is counted once only. */
export const isFirst = (key: Key, window: Duration.Input) => isWithin(key, { limit: 1, window });
