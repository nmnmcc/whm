/** The servers on which services are set up. Their secrets are sealed and never come out again. */
import { and, eq, inArray, isNotNull, ne, notInArray, sql } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import { Array, Effect, Predicate, Result, Struct } from "effect";

import type { ServerId } from "#domain/Ids";
import type {
  Filling,
  Fingerprint,
  ServerEdit,
  ServerGroup,
  ServerHealth,
  ServerInput,
  ServerView,
  Vitals,
} from "#domain/Servers";
import { OpenServiceStatus, type ServerCheck, type ServiceStatus } from "#domain/Vocabulary";

import { Database, Writer } from "./database/Database.ts";
import { productTrials, serverChecks, serverGroups, servers, services } from "./database/schema/index.ts";
import { refuse } from "./Ledger.ts";
import { panelInUse } from "./Modules.ts";
import type { PanelModule } from "./modules/Panel.ts";
import { asked, audit, first, known } from "./Operation.ts";
import { panelOf } from "./plugins/Registry.ts";
import { changedSecret } from "./security/Kept.ts";
import { Vault } from "./security/Vault.ts";

/** How a server is, as far as that is known. */
export const health = {
  answers: { columns: { serverId: false }, orderBy: { check: "asc" } },
  vitals: { columns: { serverId: false } },
} as const;

type Answer = Pick<typeof serverChecks.$inferSelect, "check" | "isAnswering" | "since">;

/** What is asked but not known yet is not among them. */
const answersOf = (answers: ReadonlyArray<Answer>): ServerHealth["answers"] =>
  Array.filterMap(answers, ({ check, isAnswering, since }) =>
    Predicate.isNull(isAnswering) || Predicate.isNull(since)
      ? Result.failVoid
      : Result.succeed({ check, isAnswering, since }),
  );

/** The same for customers and visitors, whom the storage of a server does not concern. */
export const healthOf = ({
  answers,
  vitals,
}: {
  readonly answers: ReadonlyArray<Answer>;
  readonly vitals: Vitals | null;
}): ServerHealth => ({
  answers: answersOf(answers),
  vitals: vitals === null ? null : Struct.pick(vitals, ["load", "startedAt"]),
});

const views = Effect.fnUntraced(function* (where: { readonly id?: ServerId }) {
  const { read } = yield* Database;
  const countOf = (id: AnyPgColumn, statuses: ReadonlyArray<ServiceStatus>) =>
    read.$count(services, and(eq(services.serverId, id), inArray(services.status, [...statuses])));
  const found = yield* read.query.servers.findMany({
    where,
    columns: { createdAt: false, secret: false },
    extras: {
      accounts: ({ id }) => countOf(id, OpenServiceStatus.literals),
      suspended: ({ id }) => countOf(id, ["suspended"]),
      pending: ({ id }) => countOf(id, ["pending"]),
    },
    with: { ...health, comparison: { columns: { serverId: false } } },
    orderBy: { groupName: "asc", name: "asc", id: "asc" },
  });
  return Array.map(found, (server): ServerView => ({
    ...server,
    answers: answersOf(server.answers),
    checks: Array.map(server.answers, Struct.get("check")),
  }));
});

/** All servers with how full they are, those of a group together. */
export const list = views({}).pipe(Effect.withSpan("Servers.list"));

export const view = Effect.fn("Servers.view")((id: ServerId) => asked(first(views({ id }))));

/** Says what is asked of a server. What is known of the rest stays. */
const saveChecks = Effect.fnUntraced(function* (serverId: ServerId, checks: ReadonlyArray<ServerCheck>) {
  const writer = yield* Writer;
  yield* writer
    .delete(serverChecks)
    .where(and(eq(serverChecks.serverId, serverId), notInArray(serverChecks.check, [...checks])));
  if (!Array.isReadonlyArrayNonEmpty(checks)) return;
  yield* writer
    .insert(serverChecks)
    .values(Array.map(checks, (check) => ({ serverId, check })))
    .onConflictDoNothing();
});

/** Only a panel that takes a key by itself can do without a user name. */
export const admits = ({ access }: PanelModule["nature"], username: string) =>
  username !== "" || access.key !== null ? Effect.void : refuse("servers_username");

export const add = Effect.fn("Servers.add")(function* ({ checks, fingerprint, secret, ...input }: ServerInput) {
  yield* admits((yield* panelInUse(input.module)).nature, input.username);
  const writer = yield* Writer;
  const sealed = yield* Vault.use((vault) => vault.seal("server", secret));
  const trusted = input.verified ? null : (fingerprint ?? null);
  const { id } = yield* known(
    first(
      writer
        .insert(servers)
        // A certificate that has to be valid needs no trust.
        .values({ ...input, secret: sealed, fingerprint: trusted })
        .returning({ id: servers.id }),
    ),
  );
  yield* saveChecks(id, checks);
  yield* audit({ _tag: "RecordSaved", record: "server", name: input.name });
  if (trusted !== null) yield* audit({ _tag: "CertificateTrusted", name: input.name, fingerprint: trusted });
  return id;
});

export const edit = Effect.fn("Servers.edit")(function* (id: ServerId, { checks, secret, ...input }: ServerEdit) {
  const writer = yield* Writer;
  const before = yield* asked(
    first(
      writer
        .select({ hostname: servers.hostname, module: servers.module, port: servers.port })
        .from(servers)
        .where(eq(servers.id, id))
        .for("update"),
    ),
  );
  yield* admits((yield* panelOf(before.module)).nature, input.username);
  const isSamePlace = before.hostname === input.hostname && before.port === input.port;
  const changed = yield* changedSecret("server", secret, isSamePlace);
  yield* known(
    first(
      writer
        .update(servers)
        // A certificate that has to be valid needs no trust, and none stays trusted from before.
        .set({ ...input, ...changed, ...(input.verified ? { fingerprint: null } : {}) })
        .where(eq(servers.id, id))
        .returning({ id: servers.id }),
    ),
  );
  yield* saveChecks(id, checks);
  yield* audit({ _tag: "RecordSaved", record: "server", name: input.name });
});

/** Takes the certificate as that of the server, where its validity is not checked, and no other from now on. */
export const trust = Effect.fn("Servers.trust")(function* (id: ServerId, certificate: Fingerprint) {
  const writer = yield* Writer;
  const { name, verified } = yield* asked(
    first(
      writer
        .select({ name: servers.name, verified: servers.verified })
        .from(servers)
        .where(eq(servers.id, id))
        .for("update"),
    ),
  );
  if (verified) return yield* refuse("certificate_checked");
  yield* writer.update(servers).set({ fingerprint: certificate }).where(eq(servers.id, id));
  return yield* audit({ _tag: "CertificateTrusted", name, fingerprint: certificate });
});

/** The groups that servers name, and how each of them fills. */
export const groups = Database.use(({ read }) =>
  read
    .selectDistinct({ name: servers.groupName, filling: sql<Filling>`coalesce(${serverGroups.filling}, 'emptiest')` })
    .from(servers)
    .leftJoin(serverGroups, eq(serverGroups.name, servers.groupName))
    .where(ne(servers.groupName, ""))
    .orderBy(servers.groupName),
).pipe(Effect.withSpan("Servers.groups"));

/** Says how a group fills. */
export const saveGroup = Effect.fn("Servers.saveGroup")(function* ({ filling: chosen, name }: ServerGroup) {
  const writer = yield* Writer;
  yield* writer
    .insert(serverGroups)
    .values({ name, filling: chosen })
    .onConflictDoUpdate({ target: serverGroups.name, set: { filling: chosen } });
  yield* audit({ _tag: "RecordSaved", record: "serverGroup", name });
});

/** Deletes a server on which nothing is set up any more. */
export const remove = Effect.fn("Servers.remove")(function* (id: ServerId) {
  const writer = yield* Writer;
  // Services that have ended stay in the records, and have nothing on the server any more.
  yield* writer
    .update(services)
    .set({ serverId: null })
    .where(and(eq(services.serverId, id), notInArray(services.status, [...OpenServiceStatus.literals])));
  yield* writer.delete(productTrials).where(and(eq(productTrials.serverId, id), isNotNull(productTrials.goneAt)));
  const { name } = yield* asked(
    first(writer.delete(servers).where(eq(servers.id, id)).returning({ name: servers.name })),
  );
  yield* audit({ _tag: "RecordDeleted", record: "server", name });
});
