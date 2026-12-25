/** What staff look up about the past: who did what, and what other systems were asked. */
import { and, inArray, or, sql, type SQLWrapper } from "drizzle-orm";
import { Array, DateTime, Effect } from "effect";

import { EventName, isOf } from "#domain/Hooks";
import type { ActivityId, CustomerId } from "#domain/Ids";
import type {
  ActivityEntry,
  ActivityFilter,
  MistakeEntry,
  MistakeFilter,
  ModuleLogEntry,
  ModuleLogFilter,
} from "#domain/Logs";
import type { LogFilter, RecordId } from "#domain/Matter";
import { pageOf, size } from "#domain/Page";

import { Database } from "./database/Database.ts";
import { invoiceItems, orders } from "./database/schema/index.ts";
import { after, containing, given, isFrom, matching, searchable, within } from "./database/Search.ts";
import { Office } from "./Operation.ts";
import { ofName } from "./Reference.ts";

/** What each log says of an entry, whatever it is a log of. */
interface Kept {
  readonly createdAt: SQLWrapper;
  /** The IDs of the records that the entry is about. */
  readonly names: SQLWrapper;
  /** Whose account it is about, where the log knows it. */
  readonly customerId?: SQLWrapper;
}

/** Whether an entry names a record, or an invoice for it: what is done about that is done about what it is for. */
const namingAny = (names: SQLWrapper, about: RecordId) =>
  sql`${names} ?| array(select ${about}::text union all
    select ${orders.invoiceId}::text from ${orders} where ${orders.id} = ${about} union all
    select ${invoiceItems.invoiceId}::text from ${invoiceItems}
    where ${or(sql`${invoiceItems.serviceId} = ${about}`, sql`${invoiceItems.domainId} = ${about}`)})`;

/** Whether an entry is meant, as far as every log is asked alike. */
export const inLog = Effect.fnUntraced(function* (filter: LogFilter) {
  const { settings } = yield* Office;
  const zone = DateTime.zoneToString(settings.timeZone);
  const { about, from, until } = filter;
  return ({ createdAt, customerId, names }: Kept) =>
    and(
      about === undefined
        ? undefined
        : or(namingAny(names, about), customerId === undefined ? undefined : sql`${customerId} = ${about}`),
      from === undefined && until === undefined ? undefined : within(createdAt, { ...filter, zone }),
    );
});

/** Finds the one who did something, whichever of these it was. */
export const whoActed = {
  admin: { columns: { name: true } },
  user: { columns: { name: true } },
} as const;

type Named = { readonly name: string } | null;

/** The name of the administrator or the person who acted. */
export const nameOf = ({ admin, user }: { readonly admin: Named; readonly user: Named }): string | null =>
  (admin ?? user)?.name ?? null;

/** What an entry of the log is about. */
export const entry = {
  columns: { id: true, actor: true, activity: true, program: true, ip: true, createdAt: true },
  with: { ...whoActed, person: { columns: { id: true, name: true } }, customer: ofName },
  orderBy: { id: "desc" },
} as const;

type Found = Omit<ActivityEntry, "name"> & Record<"admin" | "user", Named>;

export const entryOf = ({ admin, user, ...shown }: Found): ActivityEntry => ({
  ...shown,
  name: nameOf({ admin, user }),
});

/** What was done, the latest first: anything, or only what is of some kinds. */
export const activities = Effect.fn("Logs.activities")(function* (
  filter: ActivityFilter,
  kinds?: ReadonlyArray<EventName>,
) {
  const { read } = yield* Database;
  const { actor, adminId, area, before, customerId, event, network, program, search, userId } = filter;
  const isMeant = yield* inLog(filter);
  const events = area === undefined ? undefined : Array.filter(EventName.literals, (name) => isOf(area, name));
  const found = yield* read.query.activities.findMany({
    ...entry,
    where: {
      id: after(before),
      customerId: given(customerId),
      userId: given(userId),
      program: given(program),
      actor: given(actor),
      ...(adminId === undefined ? {} : { actorId: adminId }),
      RAW: (logged) =>
        given(
          and(
            isMeant(logged),
            matching(search, searchable.activity(logged)),
            events === undefined ? undefined : inArray(sql`${logged.activity} ->> '_tag'`, events),
            kinds === undefined ? undefined : inArray(sql`${logged.activity} ->> '_tag'`, kinds),
            event === undefined ? undefined : sql`${logged.activity} ->> '_tag' = ${event}`,
            network === undefined ? undefined : isFrom(sql`nullif(${logged.ip}, '')::inet`, network),
          ),
        ),
    },
    limit: size + 1,
  });
  return pageOf(Array.map(found, entryOf));
});

/** Some entries by their IDs, the latest first. */
export const some = Effect.fn("Logs.some")(function* (ids: ReadonlyArray<ActivityId>) {
  const { read } = yield* Database;
  return Array.map(yield* read.query.activities.findMany({ ...entry, where: { id: { in: [...ids] } } }), entryOf);
});

/** When a customer has asked for news and offers and when they ended them, the latest first. */
export const consents = Effect.fn("Logs.consents")(function* (customerId: CustomerId) {
  const { read } = yield* Database;
  const found = yield* read.query.activities.findMany({
    ...entry,
    where: {
      customerId,
      RAW: ({ activity }) => sql`${activity} ->> '_tag' in ('ConsentGiven', 'ConsentWithdrawn')`,
    },
  });
  return Array.map(found, entryOf);
});

/** What panels, registrars and processors were asked, the latest first. */
export const calls = Effect.fn("Logs.calls")(function* (filter: ModuleLogFilter) {
  const { read } = yield* Database;
  const { before, module, only, search } = filter;
  const isMeant = yield* inLog(filter);
  const like = { ilike: containing(search ?? "") };
  const found = yield* read.query.moduleLogs.findMany({
    columns: { names: false },
    where: {
      id: after(before),
      module: given(module),
      failed: given(only === undefined ? undefined : true),
      RAW: (call) => given(isMeant(call)),
      ...(search === undefined || search === ""
        ? {}
        : { OR: [{ action: like }, { request: like }, { response: like }] }),
    },
    orderBy: { id: "desc" },
    limit: size + 1,
  });
  return pageOf<ModuleLogEntry>(found);
});

/** At what wsctl itself has failed, the latest first. */
export const mistakes = Effect.fn("Logs.mistakes")(function* ({ before, search }: MistakeFilter) {
  const { read } = yield* Database;
  const found = yield* read.query.mistakes.findMany({
    where: { id: after(before), RAW: (mistake) => given(matching(search, searchable.mistake(mistake))) },
    orderBy: { id: "desc" },
    limit: size + 1,
  });
  return pageOf<MistakeEntry>(found);
});
