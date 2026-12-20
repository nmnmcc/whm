/** Limits how often strangers may try something. The counts live in the memory of each process. */
import { Array, type Duration, Effect, Option, Result } from "effect";
import { IpNetwork, NetAddress } from "effect/net";
import { RateLimiter } from "effect/persistence";

import type { Refused } from "#domain/Errors";
import type { CustomerId } from "#domain/Ids";

import { beyond } from "./database/Changes.ts";
import { refuse } from "./Ledger.ts";

/**
 * What counts as one visitor: an address or, as everyone has a whole network
 * of them in IPv6, the smallest network that providers give to a customer.
 */
export const visitorOf = (ip: string): string =>
  Option.match(Result.getSuccess(NetAddress.ipFromString(ip)), {
    onNone: () => ip,
    onSome: (address) =>
      NetAddress.isIpv6Address(address)
        ? Result.match(IpNetwork.fromAddress(address, 64), { onFailure: () => ip, onSuccess: IpNetwork.format })
        : ip,
  });

export interface Limit {
  readonly limit: number;
  readonly window: Duration.Input;
}

/**
 * Counts a try for a key, which is refused if there were too many. Tries come
 * back one by one as time passes. What counts does more than to answer.
 */
export const allow = (key: ReadonlyArray<string>, { limit, window }: Limit) =>
  Effect.andThen(beyond, RateLimiter.RateLimiter).pipe(
    Effect.flatMap((limiter) =>
      limiter.consume({ algorithm: "token-bucket", key: Array.join(key, " "), limit, window }),
    ),
    Effect.catch((error): Effect.Effect<never, Refused> =>
      error.reason._tag === "RateLimitExceeded" ? refuse("too_many_attempts") : Effect.die(error),
    ),
    Effect.asVoid,
  );

/** Counts an order of a customer. Each raises an invoice, sends mail and may have a panel set something up. */
export const allowOrder = (customerId: CustomerId) => allow(["order", customerId], { limit: 30, window: "1 hour" });

/** Counts a try for a key, and answers whether there were not too many, for what nobody has to be told of. */
export const isWithin = (key: ReadonlyArray<string>, limit: Limit) =>
  allow(key, limit).pipe(
    Effect.as(true),
    Effect.catchTag("Refused", () => Effect.succeed(false)),
  );

/** Whether a key comes for the first time in a while, for what is counted once only. */
export const isFirst = (key: ReadonlyArray<string>, window: Duration.Input) => isWithin(key, { limit: 1, window });
