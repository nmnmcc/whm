/** The packages that an operator has set up at a panel, and the products that they become. */
import { Array, Schema, SchemaIssue } from "effect";

import { Price } from "./Amount.ts";
import { ServerId } from "./Ids.ts";
import { PanelName } from "./Modules.ts";
import { expects } from "./Problem.ts";
import { Shelf } from "./Products.ts";
import { ProductName } from "./Reference.ts";
import { ServerTrouble } from "./Servers.ts";
import { CurrencyCode, HostName, Line } from "./Text.ts";

/** Null is as much as one wants. */
const Most = Schema.optional(Schema.NullOr(Schema.Int.check(Schema.isGreaterThanOrEqualTo(0))));

/** What an account with a package may have. What the panel does not tell is left out. */
export const PackageLimits = Schema.Struct({
  /** In megabytes. */
  disk: Most,
  /** In megabytes a month. */
  traffic: Most,
  /** The first one among them. */
  websites: Most,
  mailboxes: Most,
  databases: Most,
});
export type PackageLimits = typeof PackageLimits.Type;

/** A package as its panel has it. */
export const PanelPackage = Schema.Struct({ name: Schema.NonEmptyString, limits: PackageLimits });
export type PanelPackage = typeof PanelPackage.Type;

export const PackageView = Schema.Struct({
  ...PanelPackage.fields,
  /** How many accounts of the server have it, if the panel tells that. */
  accounts: Schema.NullOr(Schema.Int),
  /** The products that are set up with it already. */
  products: Schema.Array(ProductName),
});
export type PackageView = typeof PackageView.Type;

/** A server whose panel tells which packages it has. */
export const PackageServer = Schema.Struct({ id: ServerId, name: Schema.String, module: PanelName });
export type PackageServer = typeof PackageServer.Type;

const server = Schema.Struct({ name: Schema.String, module: PanelName, hostname: HostName });

/** What a look at the packages of a server finds: these, or why the server did not tell. */
export const Packages = Schema.Union([
  Schema.TaggedStruct("Packages", { server, packages: Schema.Array(PackageView) }),
  Schema.TaggedStruct("Unanswered", { server, trouble: ServerTrouble }),
]);
export type Packages = typeof Packages.Type;

/** A package that becomes a product. */
export const PackageChoice = Schema.Struct({
  /** Its name at the panel. */
  package: Schema.NonEmptyString,
  /** What the product is called in the language of the operator. */
  name: Line,
  /** What it costs each month and each year. Without a price it is not offered in that cycle. */
  monthly: Schema.NullOr(Price),
  annually: Schema.NullOr(Price),
}).check(
  Schema.makeFilter(
    ({ annually, monthly }) =>
      monthly === null && annually === null
        ? { path: ["monthly"], issue: new SchemaIssue.MissingKey(undefined) }
        : undefined,
    { expected: "a price", problem: { _tag: "Missing" } },
  ),
);
export type PackageChoice = typeof PackageChoice.Type;

/** Makes a draft of a product of each of some packages. */
export const PackageImport = Schema.Struct({
  place: Shelf,
  /** The currency of the prices. In every other one a product costs as much by the exchange rate. */
  currency: CurrencyCode,
  packages: Schema.Array(PackageChoice).check(
    Schema.makeFilter(
      (packages: ReadonlyArray<{ readonly package: string }>) =>
        new Set(Array.map(packages, (one) => one.package)).size === packages.length,
      expects("unique"),
    ),
    Schema.makeFilter((packages: ReadonlyArray<unknown>) => packages.length > 0, {
      expected: "a package",
      problem: { _tag: "TooFew", least: 1 },
    }),
  ),
});
export type PackageImport = typeof PackageImport.Type;
