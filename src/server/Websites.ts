/** The own websites of the operator, with how often their pages asked the store lately. */
import { inArray, max, sum } from "drizzle-orm";
import { Array, Effect, Option } from "effect";

import type { WebsiteView } from "#domain/Websites";

import { Database } from "./database/Database.ts";
import { websiteDays } from "./database/schema/index.ts";
import { Office } from "./Operation.ts";
import * as Settings from "./Settings.ts";

/** Those that may ask, and those that wait in the draft. */
export const list = Effect.gen(function* () {
  const { read } = yield* Database;
  const { settings } = yield* Office;
  const { websites: wanted } = yield* Settings.proposed;
  const known = Array.dedupeWith([...settings.websites, ...wanted], (one, other) => one.href === other.href);
  const origins = Array.map(known, ({ origin }) => origin);
  const counted = yield* read
    .select({
      website: websiteDays.website,
      hits: sum(websiteDays.hits).mapWith(Number),
      lastAt: max(websiteDays.lastAt),
    })
    .from(websiteDays)
    .where(inArray(websiteDays.website, origins))
    .groupBy(websiteDays.website);
  return Array.map(known, ({ href, origin }): WebsiteView => {
    const found = Array.findFirst(counted, ({ website }) => website === origin);
    return {
      url: href,
      isAllowed: Array.some(settings.websites, (one) => one.href === href),
      hits: Option.match(found, { onNone: () => 0, onSome: ({ hits }) => hits ?? 0 }),
      lastAt: Option.match(found, { onNone: () => null, onSome: ({ lastAt }) => lastAt }),
    };
  });
}).pipe(Effect.withSpan("Websites.list"));
