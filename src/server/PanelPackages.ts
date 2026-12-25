/** What the packages hold that products are set up with, as the panels of the servers last told. */
import { and, eq, inArray, type SQLWrapper } from "drizzle-orm";
import { Array, Effect, Option, pipe, Predicate, Record, Schema, Struct } from "effect";

import type { ProductGroupId, ProductId, ServerId } from "#domain/Ids";
import { leastOf, type PackageLimits, type PackageServer, type PanelPackage } from "#domain/Packages";
import { OpenServiceStatus } from "#domain/Vocabulary";

import { Database, Writer } from "./database/Database.ts";
import { serverPackages, services } from "./database/schema/index.ts";
import { askAccounts } from "./Jobs.ts";
import * as Modules from "./Modules.ts";
import { panelOf } from "./plugins/Registry.ts";

const Stored = Schema.Record(Schema.String, Schema.Unknown);

/** The package that a product names, if its panel has packages. */
export const packageOf = (setting: string | null, settings: unknown): string =>
  pipe(
    Option.fromNullishOr(setting),
    Option.flatMap((key) =>
      Option.flatMap(Schema.decodeUnknownOption(Stored)(settings), (stored) => Option.fromNullishOr(stored[key])),
    ),
    Option.filter(Predicate.isString),
    Option.getOrElse(() => ""),
  );

/** Keeps what the panel of a server tells of its packages, and forgets those that it has no more. */
export const keep = Effect.fn("PanelPackages.keep")(function* (
  serverId: ServerId,
  packages: ReadonlyArray<PanelPackage>,
) {
  const writer = yield* Writer;
  yield* writer.delete(serverPackages).where(eq(serverPackages.serverId, serverId));
  if (packages.length > 0) {
    yield* writer.insert(serverPackages).values(Array.map(packages, (one) => ({ serverId, ...one })));
  }
});

/** How many services a server has, of which each takes some of its room. */
export const accountsAt = (read: Database["Service"]["read"], serverId: SQLWrapper) =>
  read.$count(services, and(eq(services.serverId, serverId), inArray(services.status, OpenServiceStatus.literals)));

/** The servers on which something can be set up, each with how full it is and what it last told of its packages. */
export const all = Effect.gen(function* () {
  const { read } = yield* Database;
  const panels = Array.filter(yield* Modules.panelList, Struct.get("enabled"));
  const found = yield* read.query.servers.findMany({
    where: { module: { in: Array.map(panels, Struct.get("name")) }, disabled: false },
    columns: { id: true, name: true, module: true, groupName: true, maxAccounts: true },
    extras: {
      accounts: ({ id }) => accountsAt(read, id),
    },
    with: { packages: { columns: { name: true, limits: true }, orderBy: { name: "asc" } } },
    orderBy: { name: "asc", id: "asc" },
  });
  return found satisfies ReadonlyArray<PackageServer>;
}).pipe(Effect.withSpan("PanelPackages.all"));

/** The products of some sections that are set up with a package, each with its name and the servers that can have it. */
const setUp = Effect.fnUntraced(function* (groupIds: ReadonlyArray<ProductGroupId>) {
  const { read } = yield* Database;
  const products = yield* read.query.products.findMany({
    where: { groupId: { in: [...groupIds] }, module: { isNotNull: true } },
    columns: { id: true, module: true, moduleSettings: true, serverGroup: true },
  });
  const modules = Array.dedupe(Array.filter(Array.map(products, Struct.get("module")), Predicate.isNotNull));
  const settings = new Map(
    yield* Effect.forEach(modules, (module) =>
      Effect.map(panelOf(module), ({ nature }) => [module, nature.plan] as const),
    ),
  );
  const servers = yield* read.query.servers.findMany({
    where: { module: { in: modules }, disabled: false },
    columns: { id: true, module: true, groupName: true },
    orderBy: { id: "asc" },
  });
  return Array.flatMap(products, ({ id, module, moduleSettings, serverGroup }) => {
    const name = module === null ? "" : packageOf(settings.get(module) ?? null, moduleSettings);
    return name === ""
      ? []
      : [
          {
            id,
            name,
            servers: Array.map(
              Array.filter(
                servers,
                (server) => server.module === module && (serverGroup === "" || server.groupName === serverGroup),
              ),
              Struct.get("id"),
            ),
          },
        ];
  });
});

/**
 * What the packages of the products of some sections hold, as far as it is known. Where servers have different packages of
 * one name, it is the least that a customer can get.
 */
export const inGroups = Effect.fn("PanelPackages.inGroups")(function* (groupIds: ReadonlyArray<ProductGroupId>) {
  const { read } = yield* Database;
  const products = yield* setUp(groupIds);
  const told = yield* read.query.serverPackages.findMany({
    where: { name: { in: Array.map(products, Struct.get("name")) } },
  });
  return Record.fromEntries(
    Array.flatMap(products, ({ id, name, servers }) => {
      const limits = pipe(
        told,
        Array.filter((one) => one.name === name && Array.contains(servers, one.serverId)),
        Array.map(Struct.get("limits")),
      );
      return Array.isReadonlyArrayNonEmpty(limits) ? [[id, leastOf(limits)] as const] : [];
    }),
  ) satisfies Record<ProductId, PackageLimits>;
});

/** Has the servers asked that did not tell yet what the packages of a section hold. */
export const ask = Effect.fn("PanelPackages.ask")(function* (groupId: ProductGroupId) {
  const known = yield* inGroups([groupId]);
  const unknown = Array.filter(yield* setUp([groupId]), ({ id }) => !Record.has(known, id));
  yield* Effect.forEach(Array.dedupe(Array.flatMap(unknown, Struct.get("servers"))), askAccounts, { discard: true });
});
