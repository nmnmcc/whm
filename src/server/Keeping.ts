/** For how long records are kept by the rules, of which one that is stricter than before does not hold at once. */
import { gte, lte, max, sql } from "drizzle-orm";
import { Array, DateTime, Duration, Effect, Order, Schema, Struct } from "effect";

import { KeepingRule, regret } from "#domain/Retention";
import { Settings } from "#domain/Settings";

import { Database } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import { Office } from "./Operation.ts";

const Told = Settings.mapFields(Struct.pick(KeepingRule.literals));
/** Numbers of days, or of months for accounts. Without one, records are kept for ever. */
export type Times = typeof Told.Type;

const byLength = Order.mapInput(Order.Number, (time: number | null) => time ?? globalThis.Number.POSITIVE_INFINITY);

/**
 * What was published in the last 24 hours only holds as far as it keeps more than what held before. So whoever has made a
 * mistake can take it back before anything is gone.
 */
export const holding = Effect.gen(function* () {
  const { read } = yield* Database;
  const { now, settings } = yield* Office;
  const { settingVersions: versions } = tables;
  const before = DateTime.subtractDuration(now, Duration.hours(regret));
  const lately = yield* read
    .select({ value: versions.value })
    .from(versions)
    .where(
      gte(
        versions.number,
        sql`coalesce(${read
          .select({ number: max(versions.number) })
          .from(versions)
          .where(lte(versions.publishedAt, before))}, 0)`,
      ),
    );
  const held = yield* Effect.orDie(Effect.forEach(lately, ({ value }) => Schema.decodeUnknownEffect(Told)(value)));
  const longest = <Rule extends KeepingRule>(rule: Rule): Times[Rule] =>
    Array.max([settings[rule], ...Array.map(held, (times) => times[rule])], byLength);
  return {
    deleteActivitiesAfter: longest("deleteActivitiesAfter"),
    deleteMailsAfter: longest("deleteMailsAfter"),
    keepIncomingMails: longest("keepIncomingMails"),
    keepModuleLogs: longest("keepModuleLogs"),
    deleteAttachmentsAfter: longest("deleteAttachmentsAfter"),
    deleteTicketsAfter: longest("deleteTicketsAfter"),
    eraseAccountsAfter: longest("eraseAccountsAfter"),
  } satisfies Times;
}).pipe(Effect.withSpan("Keeping.holding"));
