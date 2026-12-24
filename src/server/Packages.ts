/** The packages that an operator has set up at the panel of a server, and the products that they become. */
import { Array, Effect, Option, pipe, Predicate, Schema, Struct } from "effect";

import type { ServerId } from "#domain/Ids";
import { type PanelName, planNamed } from "#domain/Modules";
import type { PackageChoice, PackageImport, Packages, PackageView } from "#domain/Packages";

import { Database } from "./database/Database.ts";
import { refuse } from "./Ledger.ts";
import { asked, inquiry, Office, operation } from "./Operation.ts";
import { panelOf } from "./plugins/Registry.ts";
import * as Products from "./Products.ts";
import * as Provisioning from "./Provisioning.ts";
import { ofProduct } from "./Reference.ts";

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

const serverFor = (id: ServerId) => Database.use(({ read }) => asked(read.query.servers.findFirst({ where: { id } })));

/** The products of a panel, each with the package that it names. */
const productsOf = Effect.fnUntraced(function* (module: PanelName) {
  const { read } = yield* Database;
  const { plan } = (yield* panelOf(module)).nature;
  const products = yield* read.query.products.findMany({
    where: { module },
    columns: { ...ofProduct.columns, moduleSettings: true },
    orderBy: { position: "asc", id: "asc" },
  });
  return Array.map(products, ({ moduleSettings, ...product }) => ({
    product,
    name: packageOf(plan, moduleSettings),
  }));
});

/** The packages of a server, with how many accounts have each and the products that are set up with it. */
export const view = Effect.fn("Packages.view")(function* (id: ServerId) {
  const server = yield* inquiry(Effect.map(serverFor(id), Struct.pick(["name", "module", "hostname"])));
  return yield* Effect.all([Provisioning.packages(id), Provisioning.packagesInUse(id)], { concurrency: 2 }).pipe(
    Effect.flatMap(([packages, used]) =>
      Effect.map(inquiry(productsOf(server.module)), (products): Packages => ({
        _tag: "Packages",
        server,
        packages: Array.map(packages, ({ limits, name }): PackageView => ({
          name,
          limits,
          accounts: Option.getOrNull(
            Option.map(used, (names) => Array.filter(names, (other) => other === name).length),
          ),
          products: Array.flatMap(products, (one) => (one.name === name ? [one.product] : [])),
        })),
      })),
    ),
    Effect.catchTag("ModuleError", (failure) =>
      Effect.succeed<Packages>({ _tag: "Unanswered", server, trouble: Provisioning.troubleOf(failure) }),
    ),
  );
});

const pricesOf = ({ annually, monthly }: PackageChoice) => [
  ...(monthly === null ? [] : [{ cycle: "monthly", price: monthly } as const]),
  ...(annually === null ? [] : [{ cycle: "annually", price: annually } as const]),
];

/**
 * Makes a draft of a product of each of some packages, for the servers of the
 * same group. The server is asked again, so that no product names a package
 * that is gone.
 */
export const take = Effect.fn("Packages.take")(function* (id: ServerId, { currency, packages, place }: PackageImport) {
  const there = yield* Provisioning.packages(id);
  if (!Array.every(packages, (one) => Array.some(there, ({ name }) => name === one.package))) {
    return yield* refuse("reference_missing");
  }
  return yield* operation(
    Effect.gen(function* () {
      const { read } = yield* Database;
      const { settings } = yield* Office;
      const { groupName, module } = yield* serverFor(id);
      const { fields, name: panel, nature } = yield* panelOf(module);
      const own = yield* asked(read.query.currencies.findFirst({ where: { code: currency } }));
      const groupId = yield* Products.shelfOf(place);
      return yield* Effect.forEach(packages, (one) =>
        Effect.gen(function* () {
          const plan = planNamed({ fields, name: panel, plan: nature.plan }, one.package);
          if (plan === null) return yield* refuse("module_unavailable");
          return yield* Products.addPlain({
            groupId,
            name: { [settings.language]: one.name },
            kind: "hosting",
            delivery: { _tag: "Account", plan, serverGroup: groupName },
            requireDomain: true,
            status: "draft",
            payment: yield* Products.recurringIn(own, pricesOf(one)),
          });
        }),
      );
    }),
  );
});
