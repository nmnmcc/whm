/** Looks every minute how the servers are, so that whoever opens the page about the network asks none of them. */
import { and, eq, sql } from "drizzle-orm";
import { Array, DateTime, Duration, Effect, Predicate } from "effect";

import type { Vitals } from "#domain/Servers";
import type { ServerCheck } from "#domain/Vocabulary";

import { Actor, system } from "./Actor.ts";
import { Database, Writer } from "./database/Database.ts";
import { serverChecks, servers, serverVitals } from "./database/schema/index.ts";
import { mailStaff } from "./Jobs.ts";
import { Probe } from "./modules/Probe.ts";
import { audit, first, inquiry, Office, onItsOwn, operation } from "./Operation.ts";

/** Where each can be asked. Mail is there where programs fetch it, as a server takes mail for others at any time. */
const ports = { web: 443, mail: 993, ftp: 21 } as const satisfies Record<ServerCheck, number>;

const watched = Effect.flatMap(Database, ({ read }) =>
  read.query.servers.findMany({
    columns: { id: true, name: true, hostname: true, statusUrl: true, verified: true, fingerprint: true },
    with: { answers: { orderBy: { check: "asc" } }, vitals: true },
  }),
);
type Watched = Effect.Success<typeof watched>[number];

/** The uptime of a server is rounded, so that its begin moves by a moment each time. */
const isSame = (before: Vitals | null, now: Vitals | null): boolean =>
  Predicate.isNull(before) || Predicate.isNull(now)
    ? before === now
    : before.load === now.load &&
      Duration.isLessThan(Duration.abs(DateTime.distance(before.startedAt, now.startedAt)), Duration.minutes(1));

const noteVitals = Effect.fnUntraced(function* ({ id: serverId, statusUrl }: Watched, vitals: Vitals | null) {
  const writer = yield* Writer;
  if (Predicate.isNull(vitals)) {
    yield* writer.delete(serverVitals).where(eq(serverVitals.serverId, serverId));
    return;
  }
  // Somebody may have changed the server while it was asked.
  const server = yield* first(
    writer.select({ statusUrl: servers.statusUrl }).from(servers).where(eq(servers.id, serverId)).for("key share"),
  );
  if (server?.statusUrl?.href !== statusUrl?.href) return;
  yield* writer
    .insert(serverVitals)
    .values({ serverId, ...vitals })
    .onConflictDoUpdate({ target: serverVitals.serverId, set: vitals });
});

interface Change {
  readonly check: ServerCheck;
  readonly before: boolean | null;
  readonly isAnswering: boolean;
}

const tell = Effect.fnUntraced(function* (
  server: Pick<Watched, "id" | "name">,
  changes: ReadonlyArray<Change>,
  isAnswering: boolean,
) {
  const checks = Array.map(changes, ({ check }) => check);
  if (!Array.isReadonlyArrayNonEmpty(checks)) return;
  const told = { serverId: server.id, name: server.name, checks };
  yield* audit({ _tag: isAnswering ? "ServerAnswering" : "ServerSilent", ...told });
  yield* mailStaff({ _tag: "StaffServer", ...told, isAnswering });
});

/** Notes what has changed, and tells the staff of it. That a server answers which nobody has asked before is no news. */
const noteChanges = Effect.fnUntraced(function* (server: Watched, changes: ReadonlyArray<Change>) {
  const writer = yield* Writer;
  const { now } = yield* Office;
  // Another process may have found the same a moment ago, or somebody no longer wants to know it.
  const noted = yield* Effect.filter(changes, ({ check, isAnswering }) =>
    writer
      .update(serverChecks)
      .set({ isAnswering, since: now })
      .where(
        and(
          eq(serverChecks.serverId, server.id),
          eq(serverChecks.check, check),
          sql`${serverChecks.isAnswering} is distinct from ${isAnswering}`,
        ),
      )
      .returning({ check: serverChecks.check })
      .pipe(Effect.map(Array.isReadonlyArrayNonEmpty)),
  );
  yield* tell(
    server,
    Array.filter(noted, ({ isAnswering }) => !isAnswering),
    false,
  );
  yield* tell(
    server,
    Array.filter(noted, ({ before, isAnswering }) => isAnswering && before !== null),
    true,
  );
});

const look = Effect.fnUntraced(function* (server: Watched) {
  const probe = yield* Probe;
  const { answers, hostname, statusUrl } = server;
  const [found, vitals] = yield* Effect.all(
    [
      Effect.forEach(
        answers,
        ({ check, isAnswering: before }) =>
          Effect.map(probe.isAnswering(hostname, ports[check]), (isAnswering) => ({ before, check, isAnswering })),
        { concurrency: "unbounded" },
      ),
      Predicate.isNull(statusUrl)
        ? Effect.succeed(null)
        : Effect.orElseSucceed(probe.vitals(statusUrl, server), () => null),
    ],
    { concurrency: "unbounded" },
  );
  const changed = Array.filter(found, ({ before, isAnswering }) => before !== isAnswering);
  const isSameVitals = isSame(server.vitals, vitals);
  // Nothing is written as long as nothing has changed, so that the pages that were made from it can be given again.
  if (Array.isReadonlyArrayEmpty(changed) && isSameVitals) return;
  yield* operation(
    Effect.gen(function* () {
      yield* noteChanges(server, changed);
      if (!isSameVitals) yield* noteVitals(server, vitals);
    }),
  );
});

/** No server is asked while the operator does not want it. */
const wanted = Effect.flatMap(Office, ({ settings }) => (settings.watchServers ? watched : Effect.succeed([])));

/** Asks all servers once. One that cannot be asked keeps no other from it. */
export const run = Effect.flatMap(
  inquiry(wanted),
  Effect.forEach((server) => onItsOwn(look(server), "The state of a server was not written down"), {
    concurrency: 16,
    discard: true,
  }),
).pipe(
  (looking) => onItsOwn(looking, "The servers were not looked at"),
  Effect.provideService(Actor, system),
  Effect.withSpan("Watching.run"),
);
