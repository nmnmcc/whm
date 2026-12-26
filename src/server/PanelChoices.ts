/** What the account of a service is to be like at its panel: what its customer chose, and what staff chose instead. */
import { Array, Effect, HashSet, pipe, Predicate, Record, String, Struct } from "effect";

import type { AccountChoices } from "#domain/Services";

import { Database } from "./database/Database.ts";
import type * as tables from "./database/schema/index.ts";
import { packageOf } from "./PanelPackages.ts";
import { panelOf, Registry } from "./plugins/Registry.ts";

type Service = Pick<typeof tables.services.$inferSelect, "choices" | "language" | "packageName">;
type Product = Pick<typeof tables.products.$inferSelect, "module" | "moduleSettings">;

/** What was chosen, by the names under which the operator gives it to the module. */
const optionsOf = Effect.fnUntraced(function* ({ choices }: Pick<Service, "choices">) {
  const { read } = yield* Database;
  const chosen = yield* read.query.optionValues.findMany({
    where: { id: { in: Array.map(choices, Struct.get("value")) } },
    with: { option: true },
  });
  return Record.fromEntries(
    Array.flatMap(choices, ({ value, quantity }) =>
      pipe(
        chosen,
        Array.filter(({ id, option }) => id === value && String.isNonEmpty(option.moduleKey)),
        Array.map(
          ({ moduleValue, option }) =>
            [option.moduleKey, option.kind === "quantity" ? `${quantity}` : moduleValue] as const,
        ),
      ),
    ),
  );
});

/** The package that a service has at a panel with packages: what staff chose goes before what the customer did, and that before the product. */
export const packageFor = (
  setting: string | null,
  { packageName }: Pick<Service, "packageName">,
  chosen: string | undefined,
  product: Pick<Product, "moduleSettings"> | null,
): string => packageName ?? (chosen || (product === null ? "" : packageOf(setting, product.moduleSettings)));

/** What the options of a service say to its panel. A package that staff chose goes before one that the customer did. */
export const options = Effect.fn("PanelChoices.options")(function* (service: Service, product: Product | null) {
  const chosen = yield* optionsOf(service);
  const module = product?.module ?? null;
  if (Predicate.isNull(module) || Predicate.isNull(service.packageName)) return chosen;
  const { plan } = (yield* panelOf(module)).nature;
  return Predicate.isNull(plan) ? chosen : { ...chosen, [plan]: service.packageName };
});

/** Whether whoever orders a product can say which SSH key gets in. What staff set up by hand can have one as well. */
export const takesKey = ({
  kind,
  module,
  moduleSettings,
}: Product & Pick<typeof tables.products.$inferSelect, "kind">) =>
  Registry.useSync(
    ({ panel }) =>
      kind === "server" && (module === null || (panel.get(module)?.nature.takesKey(moduleSettings) ?? false)),
  );

/** The settings of the panel of a product that say which operating system a machine gets. */
export const systemsOf = (
  product: Pick<Product, "module"> | null,
): Effect.Effect<ReadonlyArray<string>, never, Registry> =>
  Registry.useSync(({ panel }) => (product?.module == null ? [] : (panel.get(product.module)?.nature.systems ?? [])));

/** Which of some choices say that. */
export const systemsAmong = Effect.fn("PanelChoices.systemsAmong")(function* (
  choices: Service["choices"],
  product: Pick<Product, "module"> | null,
) {
  const { read } = yield* Database;
  const keys = yield* systemsOf(product);
  const values = yield* read.query.optionValues.findMany({
    where: { id: { in: Array.map(choices, Struct.get("value")) }, option: { moduleKey: { in: [...keys] } } },
    columns: { id: true },
  });
  return HashSet.fromIterable(Array.map(values, Struct.get("id")));
});

/** Whether an account of a product gets an address of its own, which nobody knows before it is made. */
export const hasOwnAddress = ({ module, moduleSettings }: Product) =>
  Registry.useSync(
    ({ panel }) => module !== null && (panel.get(module)?.nature.hasOwnAddress(moduleSettings) ?? false),
  );

/**
 * The server of a service, if whoever wants to get to the service goes there. A machine has an address of its own, and
 * what it runs on leads nobody to it.
 */
export const wayIn = <Server>({
  product,
  server,
}: {
  readonly product: Product | null;
  readonly server: Server | null;
}): Effect.Effect<Server | null, never, Registry> =>
  Predicate.isNull(product)
    ? Effect.succeed(server)
    : Effect.map(hasOwnAddress(product), (isApart) => (isApart ? null : server));

/** What can be chosen of the account of a service, and what was. Without a panel there is nothing. */
export const view = Effect.fn("PanelChoices.view")(function* (service: Service, product: Product | null) {
  const module = product?.module ?? null;
  if (Predicate.isNull(module)) return null;
  const { languages, plan } = (yield* panelOf(module)).nature;
  const { language, packageName } = service;
  return {
    usualPackage: Predicate.isNull(plan)
      ? null
      : packageFor(plan, { packageName: null }, (yield* optionsOf(service))[plan], product),
    packageName,
    languages,
    language,
  } satisfies AccountChoices;
});
