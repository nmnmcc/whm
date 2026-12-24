/** The years on the clocks of the operator, by which lists are narrowed down. */
import { type SQLWrapper, sql } from "drizzle-orm";
import { DateTime, Effect, Order } from "effect";

import { Office } from "./Operation.ts";

/** The year of a moment. */
export const yearOf = Effect.map(
  Office,
  ({ settings }) =>
    (moment: SQLWrapper) =>
      sql<string>`to_char(${moment} at time zone ${DateTime.zoneToString(settings.timeZone)}, 'YYYY')`,
);

export const newestYear = Order.flip(Order.String);
