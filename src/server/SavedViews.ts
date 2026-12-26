/** Lists that staff have narrowed down and kept. What is in one, and how much, is what the one who asks sees. */
import { and, eq, isNull as isMissing, lte, or } from "drizzle-orm";
import { Array, DateTime, Duration, Effect, Equal, HashMap, HashSet, Number, Option, pipe, Struct } from "effect";

import type { AdminId, SavedViewId } from "#domain/Ids";
import type { Matter } from "#domain/Matter";
import { grants } from "#domain/Permission";
import type { Reader } from "#domain/Reader";
import {
  mostInView,
  needsOfView,
  type SavedViewEntry,
  type SavedViewInput,
  ViewConditions,
  type ViewedList,
} from "#domain/SavedViews";

import * as Accounts from "./Accounts.ts";
import { Actor, inPerson } from "./Actor.ts";
import * as BillableList from "./BillableList.ts";
import * as CorrectionList from "./CorrectionList.ts";
import { Database, Writer } from "./database/Database.ts";
import * as tables from "./database/schema/index.ts";
import * as InvoiceList from "./InvoiceList.ts";
import { mailAdmin } from "./Jobs.ts";
import { refuse } from "./Ledger.ts";
import { asked, audit, first, inquiry, known as certain, Office, onItsOwn, operation } from "./Operation.ts";
import * as OrderList from "./OrderList.ts";
import * as ProjectList from "./ProjectList.ts";
import * as ServiceList from "./ServiceList.ts";
import { self } from "./Staff.ts";
import * as Support from "./Support.ts";
import * as Transitions from "./Transitions.ts";
import * as Workbench from "./Workbench.ts";

const { admins, savedViews, viewWatches } = tables;

type Row = typeof savedViews.$inferSelect;

/** An entry of a view: what it is about, and what it is called if that says it better. */
interface Match {
  readonly id: string;
  readonly about: Matter | null;
  readonly title: string | null;
}

const being =
  <Kind extends "Billable" | "Customer" | "Invoice" | "Order" | "Project" | "Service" | "Ticket">(_tag: Kind) =>
  <Id extends string>(rows: ReadonlyArray<{ readonly id: Id }>) =>
    Array.map(rows, ({ id }) => ({ id, about: { _tag, id }, title: null }));

/** What a view has in it for the one who asks, that which was made last first. */
const matches = (conditions: ViewConditions, most: number) =>
  ViewConditions.match(conditions, {
    Queue: ({ filter }) => Workbench.matches(filter, most),
    Customers: ({ filter }) => Effect.map(Accounts.idsOf(filter, most), being("Customer")),
    Orders: ({ filter }) => Effect.map(OrderList.idsOf(filter, most), being("Order")),
    Services: ({ filter }) => Effect.map(ServiceList.idsOf(filter, most), being("Service")),
    Changes: ({ filter }) =>
      Effect.map(Transitions.idsOf(filter, most), (found) =>
        Array.map(found, ({ id, serviceId }) => ({
          id,
          about: { _tag: "Service" as const, id: serviceId },
          title: null,
        })),
      ),
    Invoices: ({ filter }) => Effect.map(InvoiceList.idsOf(filter, most), being("Invoice")),
    Billables: ({ filter }) => Effect.map(BillableList.newest(filter, most), being("Billable")),
    Corrections: ({ filter }) =>
      Effect.map(CorrectionList.newest(filter, most), (found) =>
        Array.map(found, ({ id, invoiceId, number }) => ({
          id,
          about: { _tag: "Invoice" as const, id: invoiceId },
          title: number,
        })),
      ),
    Tickets: ({ filter }) => Effect.map(Support.idsOf(filter, most), being("Ticket")),
    Projects: ({ filter }) => Effect.map(ProjectList.idsOf(filter, most), being("Project")),
    Tasks: ({ filter }) =>
      Effect.map(ProjectList.matchingTasks(filter, most), (found) =>
        Array.map(found, ({ id, projectId, title }) => ({
          id,
          about: { _tag: "Project" as const, id: projectId },
          title,
        })),
      ),
  });

/** How many entries the list shows that is asked this. What waits is gathered there, so it is counted as it is on its page. */
export const count = Effect.fn("SavedViews.count")(function* (conditions: ViewConditions) {
  if (conditions._tag !== "Queue") return (yield* matches(conditions, mostInView + 1)).length;
  const { kind, order: _, ...filter } = conditions.filter;
  const counts = yield* Workbench.counts(filter);
  return Number.sumAll(
    kind === undefined
      ? Array.map(counts, Struct.get("entries"))
      : Array.flatMap(counts, (each) => (each.kind === kind ? [each.count] : [])),
  );
});

const readerOf = ({ adminId, roleId }: Row): Reader => {
  if (adminId !== null) return { _tag: "Self" };
  return roleId === null ? { _tag: "Everyone" } : { _tag: "Role", roleId };
};

/**
 * The views that the one who asks may read: their own, and those for their role, of lists that they may see. Whoever
 * makes those for others sees all of these.
 */
const readable = Effect.gen(function* () {
  const { id, permissions, roleId } = yield* self;
  const { settings } = yield* Office;
  const mayShare = grants(permissions, "settings.change");
  const isNull = true as const;
  const ofRole = mayShare ? {} : { roleId: { OR: [{ isNull }, { eq: roleId }] } };
  return {
    id,
    mayShare,
    where: { OR: [{ adminId: id }, { adminId: { isNull }, ...ofRole }] },
    sees: ({ conditions: { _tag } }: Pick<Row, "conditions">) => {
      const needs = needsOfView[_tag];
      // What the operator has switched off is no list.
      return needs === "any" || (grants(permissions, needs) && (needs !== "projects" || settings.projects));
    },
  };
});

/** The views of a list, with how much is in each. */
export const all = Effect.fn("SavedViews.all")(function* (list: ViewedList) {
  const { read } = yield* Database;
  const { id: me, mayShare, sees, where } = yield* readable;
  const found = yield* read.query.savedViews.findMany({
    where,
    with: { watches: { where: { adminId: me }, columns: { adminId: true } } },
    orderBy: { name: "asc", id: "asc" },
  });
  return yield* Effect.forEach(
    Array.filter(found, (row) => row.conditions._tag === list && sees(row)),
    (row) =>
      Effect.map(count(row.conditions), (counted): SavedViewEntry => ({
        ...Struct.pick(row, ["id", "name", "conditions"]),
        reader: readerOf(row),
        isWatched: Array.isReadonlyArrayNonEmpty(row.watches),
        count: counted,
        mayChange: mayShare || row.adminId === me,
      })),
    { concurrency: 3 },
  );
});

/** A view that the one who asks may read. */
const known = Effect.fnUntraced(function* (id: SavedViewId) {
  const { read } = yield* Database;
  const { mayShare, sees, where } = yield* readable;
  const view = yield* asked(read.query.savedViews.findFirst({ where: { AND: [{ id }, where] } }));
  return { mayShare, view: yield* asked(Effect.succeed(sees(view) ? view : undefined)) };
});

/** A view that the one who acts may change. */
const own = Effect.fnUntraced(function* (id: SavedViewId) {
  const { mayShare, view } = yield* known(id);
  return view.adminId === null && !mayShare ? yield* refuse("view_for_others") : view;
});

/** What is kept of a view. The one who keeps it for others has to be allowed to. */
const columnsOf = Effect.fnUntraced(function* ({ conditions, name, reader }: SavedViewInput) {
  const { id, permissions } = yield* self;
  if (reader._tag !== "Self" && !grants(permissions, "settings.change")) return yield* refuse("view_for_others");
  return {
    name,
    conditions,
    adminId: reader._tag === "Self" ? id : null,
    roleId: reader._tag === "Role" ? reader.roleId : null,
  };
});

/** The log does not tell of what somebody keeps for themselves. */
const saved = ({ name, reader }: Pick<SavedViewInput, "name" | "reader">) =>
  reader._tag === "Self" ? Effect.void : audit({ _tag: "RecordSaved", record: "savedView", name });

const isWatchOf = (viewId: SavedViewId, adminId: AdminId) =>
  and(eq(viewWatches.viewId, viewId), eq(viewWatches.adminId, adminId));

/** Has the one who acts told of what comes into a view, or not any more. */
const watch = Effect.fnUntraced(function* (viewId: SavedViewId, isWatched: boolean) {
  const writer = yield* Writer;
  const { id: adminId } = yield* self;
  yield* isWatched
    ? writer.insert(viewWatches).values({ viewId, adminId }).onConflictDoNothing()
    : writer.delete(viewWatches).where(isWatchOf(viewId, adminId));
});

export const add = Effect.fn("SavedViews.add")(function* (input: SavedViewInput) {
  const writer = yield* Writer;
  const { id } = yield* certain(
    first(
      writer
        .insert(savedViews)
        .values(yield* columnsOf(input))
        .returning({ id: savedViews.id }),
    ),
  );
  yield* watch(id, input.isWatched);
  yield* saved(input);
  return id;
});

export const edit = Effect.fn("SavedViews.edit")(function* (id: SavedViewId, input: SavedViewInput) {
  const writer = yield* Writer;
  const { conditions } = yield* own(id);
  yield* writer
    .update(savedViews)
    .set(yield* columnsOf(input))
    .where(eq(savedViews.id, id));
  // What is in it from now on because it asks something else is no news to anybody.
  if (!Equal.equals(conditions, input.conditions)) {
    yield* writer.update(viewWatches).set({ seen: [], lookedAt: null }).where(eq(viewWatches.viewId, id));
  }
  yield* watch(id, input.isWatched);
  yield* saved(input);
});

export const remove = Effect.fn("SavedViews.remove")(function* (id: SavedViewId) {
  const writer = yield* Writer;
  const { adminId, name } = yield* own(id);
  yield* writer.delete(savedViews).where(eq(savedViews.id, id));
  if (adminId === null) yield* audit({ _tag: "RecordDeleted", record: "savedView", name });
});

/** So often somebody looks for whoever watches a view. */
const pause = Duration.hours(1);

const isDue = (now: DateTime.Utc) =>
  or(isMissing(viewWatches.lookedAt), lte(viewWatches.lookedAt, DateTime.subtractDuration(now, pause)));

/** So many entries that are new a mail has by their names. */
const mostNamed = 20;

const nameOf = Effect.fnUntraced(function* (found: ReadonlyArray<Match>) {
  const records = yield* Workbench.recordsOf(found);
  return Array.getSomes(
    yield* Effect.forEach(found, ({ about, title }) =>
      title === null
        ? Effect.transposeOption(
            Option.fromNullishOr(about).pipe(
              Option.flatMap(({ id }) => HashMap.get(records, id)),
              Option.map(Workbench.nameOf),
            ),
          )
        : Effect.succeedSome(title),
    ),
  );
});

/** Looks through a view for the one who acts, and tells them what has come into it since the last time. */
const look = Effect.fnUntraced(function* (viewId: SavedViewId) {
  const writer = yield* Writer;
  const { now } = yield* Office;
  const { id: adminId } = yield* self;
  const isIt = isWatchOf(viewId, adminId);
  const former = yield* first(
    writer
      .select(Struct.pick(viewWatches, ["lookedAt", "seen"]))
      .from(viewWatches)
      .where(and(isIt, isDue(now)))
      .for("update"),
  );
  if (former === undefined) return;
  const { view } = yield* known(viewId);
  const found: ReadonlyArray<Match> = yield* matches(view.conditions, mostInView);
  yield* writer
    .update(viewWatches)
    .set({ seen: Array.map(found, Struct.get("id")), lookedAt: now })
    .where(isIt);
  if (former.lookedAt === null) return;
  const seen = HashSet.fromIterable(former.seen);
  // Of a view with more in it than is looked through, what is older than the rest may have been there before.
  const oldest = former.seen.length < mostInView ? "" : (former.seen.at(-1) ?? "");
  const fresh = Array.filter(found, ({ id }) => id > oldest && !HashSet.has(seen, id));
  if (Array.isReadonlyArrayEmpty(fresh)) return;
  yield* mailAdmin(adminId, {
    _tag: "StaffView",
    viewId,
    count: fresh.length,
    names: yield* nameOf(Array.take(fresh, mostNamed)),
  });
});

/** Tells whoever watches a view what has come into it. */
export const tell = Effect.gen(function* () {
  const due = yield* inquiry(
    Effect.gen(function* () {
      const { now } = yield* Office;
      const { read } = yield* Database;
      return yield* read
        .select(Struct.pick(viewWatches, ["viewId", "adminId"]))
        .from(viewWatches)
        .innerJoin(admins, eq(admins.id, viewWatches.adminId))
        .where(and(eq(admins.disabled, false), isDue(now)));
    }),
  );
  yield* Effect.forEach(
    due,
    ({ adminId, viewId }) =>
      pipe(
        operation(look(viewId)),
        // Nobody is told of a view that they may not see any more.
        Effect.catchTag("NotFound", () => operation(watch(viewId, false))),
        Effect.provideService(Actor, inPerson(adminId)),
        (looking) => onItsOwn(looking, "A saved view was not looked through"),
      ),
    { discard: true },
  );
}).pipe(Effect.withSpan("SavedViews.tell"));
