/** What the packages hold that products are set up with, as the panels of the servers last told. */
import { eq } from "drizzle-orm";
import { Array, Effect, Option, pipe, Predicate, Record, Schema, Struct } from "effect";

import type { ProductGroupId, ProductId, ServerId } from "#domain/Ids";
import type { PackageLimits, PanelPackage } from "#domain/Packages";

import { Database, Writer } from "./database/Database.ts";
import { serverPackages } from "./database/schema/index.ts";
import { askAccounts } from "./Jobs.ts";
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

/** Nothing is known of one limit, and null is none. */
type Most = number | null | undefined;

const smaller = (one: Most, other: Most): Most =>
  one === undefined || other === undefined
    ? undefined
    : one === null
      ? other
      : other === null
        ? one
        : Math.min(one, other);

const least = (one: PackageLimits, other: PackageLimits): PackageLimits => ({
  disk: smaller(one.disk, other.disk),
  traffic: smaller(one.traffic, other.traffic),
  websites: smaller(one.websites, other.websites),
  mailboxes: smaller(one.mailboxes, other.mailboxes),
  databases: smaller(one.databases, other.databases),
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
      return Array.isReadonlyArrayNonEmpty(limits)
        ? [[id, Array.reduce(Array.tailNonEmpty(limits), limits[0], least)] as const]
        : [];
    }),
  ) satisfies Record<ProductId, PackageLimits>;
});

/** Has the servers asked that did not tell yet what the packages of a section hold. */
export const ask = Effect.fn("PanelPackages.ask")(function* (groupId: ProductGroupId) {
  const known = yield* inGroups([groupId]);
  const unknown = Array.filter(yield* setUp([groupId]), ({ id }) => !Record.has(known, id));
  yield* Effect.forEach(Array.dedupe(Array.flatMap(unknown, Struct.get("servers"))), askAccounts, { discard: true });
});
