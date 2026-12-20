/** The servers on which services are set up. Their secrets are sealed and never come out again. */
import { and, count, eq, getColumns, inArray, ne, type SQL, sql } from "drizzle-orm";
import { Effect, Struct } from "effect";

import type { ServerId } from "#domain/Ids";
import type { Filling, ServerEdit, ServerGroup, ServerInput } from "#domain/Servers";
import { OpenServiceStatus } from "#domain/Vocabulary";

import { Database, Writer } from "./database/Database.ts";
import { serverGroups, servers, services } from "./database/schema/index.ts";
import { asked, audit, first, known } from "./Operation.ts";
import { Vault } from "./security/Vault.ts";

const shown = Struct.omit(getColumns(servers), ["createdAt", "secret"]);

const views = (filter?: SQL) =>
  Database.use(({ read }) =>
    read
      .select({ ...shown, accounts: count(services.id) })
      .from(servers)
      .leftJoin(
        services,
        and(eq(services.serverId, servers.id), inArray(services.status, [...OpenServiceStatus.literals])),
      )
      .where(filter)
      .groupBy(servers.id)
      .orderBy(servers.groupName, servers.name, servers.id),
  );

/** All servers with how full they are, those of a group together. */
export const list = views().pipe(Effect.withSpan("Servers.list"));

export const view = Effect.fn("Servers.view")((id: ServerId) => asked(first(views(eq(servers.id, id)))));

export const add = Effect.fn("Servers.add")(function* ({ secret, ...input }: ServerInput) {
  const writer = yield* Writer;
  const sealed = yield* Vault.use((vault) => vault.seal("server", secret));
  const { id } = yield* known(
    first(
      writer
        .insert(servers)
        .values({ ...input, secret: sealed })
        .returning({ id: servers.id }),
    ),
  );
  yield* audit({ _tag: "RecordSaved", record: "server", name: input.name });
  return id;
});

export const edit = Effect.fn("Servers.edit")(function* (id: ServerId, { secret, ...input }: ServerEdit) {
  const writer = yield* Writer;
  const changed = secret === undefined ? {} : { secret: yield* Vault.use((vault) => vault.seal("server", secret)) };
  yield* asked(
    first(
      writer
        .update(servers)
        .set({ ...input, ...changed })
        .where(eq(servers.id, id))
        .returning({ id: servers.id }),
    ),
  );
  yield* audit({ _tag: "RecordSaved", record: "server", name: input.name });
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

/** Deletes a server that no service was ever set up on. */
export const remove = Effect.fn("Servers.remove")(function* (id: ServerId) {
  const writer = yield* Writer;
  const { name } = yield* asked(
    first(writer.delete(servers).where(eq(servers.id, id)).returning({ name: servers.name })),
  );
  yield* audit({ _tag: "RecordDeleted", record: "server", name });
});
