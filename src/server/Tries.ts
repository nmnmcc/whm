/**
 * Counts tries in the database, so that a limit is one for all processes of an
 * installation, and still holds after a restart.
 *
 * It has connections of its own. So a try counts even if the operation that it
 * belongs to is undone, and none waits for a connection that others have who
 * wait for one as well.
 */
import { PgClient } from "@effect/sql-pg";
import { Config, Duration, Effect, Layer } from "effect";
import { RateLimiter } from "effect/persistence";
import { SqlClient } from "effect/sql";

import { first, known } from "./Operation.ts";
import * as Variables from "./Variables.ts";

/** How many connections it opens at most. Each try needs one for a moment only. */
const most = 2;

const client = PgClient.layerConfig({
  url: Variables.databaseUrl.config,
  maxConnections: Config.succeed(most),
  applicationName: Config.succeed("wsctl"),
});

const unused = () => Effect.die("wsctl counts tries in buckets of tokens only");

/**
 * Tries come back one after the other. So the moment when none is missing any
 * more says how many are, and each try puts it off by the time that one takes
 * to come back. It is refused if that would be later than if all were missing.
 * The clock is that of the database, as those of several machines differ.
 */
export const make = Effect.map(SqlClient.SqlClient, (sql) =>
  RateLimiter.RateLimiterStore.of({
    tokenBucket: ({ allowOverflow, key, limit, refillRate, tokens }) => {
      const each = Duration.toMillis(refillRate);
      return sql<{ readonly isCounted: boolean; readonly missing: number }>`
        INSERT INTO tries AS known (subject, back_at)
        VALUES (sha256(convert_to(${key}, 'UTF8')), now() + ${tokens * each}::float8 * interval '1 ms')
        ON CONFLICT (subject) DO UPDATE SET back_at = CASE
          WHEN greatest(known.back_at, now()) + (excluded.back_at - now())
            <= now() + ${allowOverflow ? Infinity : limit * each}::float8 * interval '1 ms'
          THEN greatest(known.back_at, now()) + (excluded.back_at - now())
          ELSE known.back_at END
        RETURNING old.back_at IS DISTINCT FROM new.back_at AS "isCounted",
          (extract(epoch FROM new.back_at - now()) * 1000 / ${each}::float8)::float8 AS "missing"
      `.pipe(
        first,
        known,
        Effect.map(({ isCounted, missing }) => {
          const whole = Math.ceil(missing);
          return [limit - whole - (isCounted ? 0 : tokens), (whole - missing) * each] as const;
        }),
        Effect.orDie,
      );
    },
    fixedWindow: unused,
    adaptiveConsume: unused,
    adaptiveFeedback: unused,
  }),
);

export const layer = Layer.effect(RateLimiter.RateLimiterStore, make).pipe(Layer.provide(client));
